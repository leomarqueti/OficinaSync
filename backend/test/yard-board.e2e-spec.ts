import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { createWorld, openOrderAs } from './helpers/fixtures';
import { Role } from '../src/modules/users/role.enum';

describe('painel do pátio (TV)', () => {
  let app: INestApplication;
  let a: Owner;
  let b: Owner;
  let recep: Staff;
  let mech: Staff;
  let helper: Staff;

  const server = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const feed = (token?: string) => {
    const req = request(server()).get('/yard-board/feed');
    return token === undefined ? req : req.set('X-Board-Token', token);
  };
  // cada chamada vem de um "IP" diferente: o limite por minuto dessas rotas é baixo de propósito
  let ip = 0;
  const nextIp = () => `10.77.0.${++ip}`;
  const pairing = async () =>
    (
      await request(server())
        .post('/yard-board/pairing')
        .set('X-Forwarded-For', nextIp())
        .expect(201)
    ).body as {
      token: string;
      code: string;
    };
  const claim = (t: string, code: string, name?: string) =>
    request(server())
      .post('/yard-board/screens')
      .set(as(t))
      .set('X-Forwarded-For', nextIp())
      .send({ code, ...(name ? { name } : {}) });

  /** Liga uma TV nova na oficina do `t` e devolve o token que ficou na TV. */
  const pairedScreen = async (t: string, name?: string) => {
    const tv = await pairing();
    const res = await claim(t, tv.code, name).expect(201);
    return { token: tv.token, screenId: res.body.screen_id as number };
  };

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'yb-a');
    b = await createTenantWithOwner(app, 'yb-b');
    recep = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'yb-r');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'yb-m');
    helper = await createStaff(app, a.tenant, Role.MECHANIC, 'yb-h');
  });

  afterAll(async () => {
    await app.close();
  });

  it('TV nova ganha código e fica esperando; não vê nada de oficina nenhuma', async () => {
    const tv = await pairing();
    expect(tv.code).toMatch(/^[A-Z2-9]{6}$/);
    expect(tv.token).toMatch(/^[0-9a-f]{64}$/);
    const res = await feed(tv.token).expect(200);
    expect(res.body.paired).toBe(false);
    expect(res.body).not.toHaveProperty('cards');
    expect(res.body).not.toHaveProperty('workshop');
  });

  it('só o escritório liga a TV; mecânico recebe 403', async () => {
    const tv = await pairing();
    await claim(mech.token, tv.code).expect(403);
    const res = await claim(
      recep.token,
      tv.code.toLowerCase().replace(/(...)/, '$1 '),
      'TV da recepção',
    ).expect(201);
    expect(res.body.name).toBe('TV da recepção');
    expect((await feed(tv.token).expect(200)).body.paired).toBe(true);
  });

  it('código já usado ou inventado não liga nada', async () => {
    const tv = await pairing();
    await claim(a.token, tv.code).expect(201);
    await claim(b.token, tv.code).expect(404); // outra oficina não "rouba" a TV
    await claim(a.token, 'ZZZZZZ').expect(404);
    await claim(a.token, "' OR 1=1 --").expect(404);
  });

  it('sem token ou com token inventado: 401', async () => {
    await feed().expect(401);
    await feed('a'.repeat(64)).expect(401);
    await feed("' OR 1=1 --").expect(401);
  });

  it('a TV vê os carros da própria oficina com etapa, foto e equipe — e nada do cliente', async () => {
    const w = await createWorld(app, a.token); // tem check-in com foto e nome/CPF/telefone de cliente
    const { orderId, plate } = await openOrderAs(app, mech.token);
    await request(server())
      .put(`/service_orders/${orderId}/participants`)
      .set(as(mech.token))
      .send({
        participants: [
          {
            user_id: helper.user.user_id,
            share_percent: 30,
            task: 'sentinela-tarefa',
          },
        ],
      })
      .expect(200);
    await request(server())
      .post('/sections')
      .set(as(mech.token))
      .send({
        service_order_id: orderId,
        type: 'repair',
        notes: 'sentinela-nota',
      })
      .expect(201);
    const other = await openOrderAs(app, b.token);

    const { token } = await pairedScreen(a.token);
    const res = await feed(token).expect(200);
    expect(res.body.paired).toBe(true);

    const ids = res.body.cards.map((c: { id: number }) => c.id);
    expect(ids).toEqual(expect.arrayContaining([orderId, w.orderId]));
    expect(ids).not.toContain(other.orderId);

    const card = res.body.cards.find((c: { id: number }) => c.id === orderId);
    expect(card.plate).toBe(plate);
    expect(card.stage).toBe('repair');
    expect(card.stage_label).toBe('Em reparo');
    expect(card.team.map((f: { user_id: number }) => f.user_id)).toEqual([
      mech.user.user_id,
      helper.user.user_id,
    ]);
    expect(card.team[0].lead).toBe(true);
    expect(card.team[0]).toHaveProperty('avatar_url');

    const withPhoto = res.body.cards.find(
      (c: { id: number }) => c.id === w.orderId,
    );
    expect(withPhoto.stage).toBe('waiting');

    const body = JSON.stringify(res.body);
    expect(body).not.toContain(w.clientName);
    expect(body).not.toContain(w.cpf);
    expect(body).not.toContain(w.publicToken);
    expect(body).not.toContain('5514997951011');
    expect(body).not.toContain('Barulho no motor');
    expect(body).not.toContain('sentinela-tarefa');
    expect(body).not.toContain('sentinela-nota');
    expect(body).not.toMatch(
      /"(client|client_complaint|share_percent|task|internal_notes|public_url|email|phone|cpf)"/,
    );
  });

  it('desligar a TV corta na hora; outra oficina não desliga a TV de ninguém', async () => {
    const { token, screenId } = await pairedScreen(a.token, 'TV do pátio');
    await feed(token).expect(200);

    const list = await request(server())
      .get('/yard-board/screens')
      .set(as(a.token))
      .expect(200);
    expect(
      list.body.find((s: { screen_id: number }) => s.screen_id === screenId),
    ).toBeTruthy();
    expect(JSON.stringify(list.body)).not.toContain(token);
    await request(server())
      .get('/yard-board/screens')
      .set(as(mech.token))
      .expect(403);

    await request(server())
      .delete(`/yard-board/screens/${screenId}`)
      .set(as(b.token))
      .expect(404);
    await request(server())
      .delete(`/yard-board/screens/${screenId}`)
      .set(as(a.token))
      .expect(200);
    await feed(token).expect(401);
  });
});
