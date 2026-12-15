import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { createWorld, type World } from './helpers/fixtures';
import { Role } from '../src/modules/users/role.enum';

/** "Oficina agora" + cancelar/reabrir OS: só o escritório, e cada oficina vê só os seus carros. */
describe('Oficina agora e cancelar/reabrir OS', () => {
  let app: INestApplication;
  let a: Owner;
  let b: Owner;
  let rec: Staff;
  let mech: Staff;
  let world: World;

  const server = () => app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const board = (token: string) =>
    request(server()).get('/office/board').set(as(token));
  const cardOf = (body: { cards: { service_order_id: number }[] }) =>
    body.cards.find((c) => c.service_order_id === world.orderId) as
      | Record<string, unknown>
      | undefined;
  const cancel = (token: string, reason: string) =>
    request(server())
      .patch(`/service_orders/${world.orderId}/cancel`)
      .set(as(token))
      .send({ reason });
  const reopen = (token: string) =>
    request(server())
      .patch(`/service_orders/${world.orderId}/reopen`)
      .set(as(token));

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'oba');
    b = await createTenantWithOwner(app, 'obb');
    rec = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'obrec');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'obmec');
    world = await createWorld(app, a.token);
  });

  afterAll(async () => {
    await app.close();
  });

  it('mecânico não vê o painel nem cancela ou reabre', async () => {
    await board(mech.token).expect(403);
    await cancel(mech.token, 'aberta por engano').expect(403);
    await reopen(mech.token).expect(403);
  });

  it('escritório vê o carro com etapa, quem está, valor e o que falta', async () => {
    await request(server())
      .post(`/service_orders/${world.orderId}/services`)
      .set(as(a.token))
      .send({ description: 'Diagnóstico elétrico', price: 150 })
      .expect(201);

    let res = await board(rec.token).expect(200);
    let card = cardOf(res.body);
    expect(card).toMatchObject({
      stage: 'waiting',
      status: 'open',
      total: 150,
      unpriced_items: 0,
      has_items: true,
      is_complete: true,
      responsible: { user_id: a.user.user_id },
      car: { plate: world.plate },
      next_step: { who: 'mechanic' },
    });

    await request(server())
      .post('/sections')
      .set(as(mech.token))
      .send({ service_order_id: world.orderId, type: 'repair' })
      .expect(201);
    res = await board(a.token).expect(200);
    card = cardOf(res.body);
    expect(card?.stage).toBe('repair');
  });

  it('outra oficina não vê o carro', async () => {
    const res = await board(b.token).expect(200);
    expect(cardOf(res.body)).toBeUndefined();
    await cancel(b.token, 'tentando mexer').expect(403);
  });

  it('cancela com motivo, some do painel e o cliente vê só "cancelada"', async () => {
    await cancel(rec.token, ' x ').expect(400);
    const done = await cancel(rec.token, 'Cliente desistiu').expect(200);
    expect(done.body).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'Cliente desistiu',
    });

    const res = await board(a.token).expect(200);
    expect(cardOf(res.body)).toBeUndefined();

    const detail = await request(server())
      .get(`/service_orders/${world.orderId}`)
      .set(as(a.token))
      .expect(200);
    expect(detail.body.status).toBe('cancelled');
    expect(detail.body.cancelled).toMatchObject({
      reason: 'Cliente desistiu',
      by: { user_id: rec.user.user_id },
    });

    const list = await request(server())
      .get('/service_orders/orders?status=cancelled')
      .set(as(a.token))
      .expect(200);
    expect(
      list.body.find(
        (o: { service_order_id: number }) =>
          o.service_order_id === world.orderId,
      ),
    ).toMatchObject({ cancel_reason: 'Cliente desistiu' });

    const pub = await request(server())
      .get(`/service_orders/public/${world.publicToken}`)
      .expect(200);
    expect(pub.body.status).toBe('cancelled');
    expect(JSON.stringify(pub.body)).not.toContain('Cliente desistiu');

    await request(server())
      .patch(`/service_orders/${world.orderId}/finish`)
      .set(as(a.token))
      .send({})
      .expect(409);
    await cancel(a.token, 'de novo').expect(409);
  });

  it('reabre a cancelada e ela volta em andamento', async () => {
    const res = await reopen(a.token).expect(200);
    expect(res.body.status).toBe('in_progress');
    await reopen(a.token).expect(409);

    const detail = await request(server())
      .get(`/service_orders/${world.orderId}`)
      .set(as(a.token))
      .expect(200);
    expect(detail.body.cancelled).toBeNull();
    expect(cardOf((await board(a.token).expect(200)).body)).toBeDefined();
  });

  it('finalizada aparece como pronta hoje e pode ser reaberta', async () => {
    await request(server())
      .patch(`/service_orders/${world.orderId}/finish`)
      .set(as(a.token))
      .send({ final_verdict: 'resolved' })
      .expect(200);
    const card = cardOf((await board(rec.token).expect(200)).body);
    expect(card).toMatchObject({ stage: 'ready', status: 'done' });

    await reopen(rec.token).expect(200);
    const detail = await request(server())
      .get(`/service_orders/${world.orderId}`)
      .set(as(a.token))
      .expect(200);
    expect(detail.body.status).toBe('in_progress');
    expect(detail.body.finished_at).toBeNull();
  });
});
