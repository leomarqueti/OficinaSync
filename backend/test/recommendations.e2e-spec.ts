import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { PNG_1PX, openOrderAs } from './helpers/fixtures';
import { Role } from '../src/modules/users/role.enum';

/**
 * Recomendações extras ("relatório de cuidado do veículo"):
 * mecânico anota → escritório põe preço e libera → cliente aprova/recusa item por item.
 */
describe('recomendações extras da OS', () => {
  let app: INestApplication;
  let a: Owner;
  let b: Owner;
  let mech: Staff;
  let desk: Staff;
  let order: { orderId: number; carId: number; publicToken: string };

  const server = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const base = (id = order.orderId) => `/service_orders/${id}/recommendations`;
  const add = (t: string, body: object, id = order.orderId) =>
    request(server()).post(base(id)).set(as(t)).send(body);
  const priceAndText = (
    t: string,
    recId: number,
    price = 45,
    text = 'Uma lâmpada de freio está queimada; quem vem atrás não vê quando o senhor freia.',
  ) =>
    request(server())
      .patch(`${base()}/${recId}`)
      .set(as(t))
      .send({ price, client_text: text });
  const offer = (t: string, recId: number) =>
    request(server()).post(`${base()}/${recId}/offer`).set(as(t));
  const care = (token = order.publicToken) =>
    request(server()).get(`/service_orders/public/${token}/care`);
  const answer = (recId: number, decision: string, token = order.publicToken) =>
    request(server())
      .post(`/service_orders/public/${token}/care/${recId}/answer`)
      .send({ decision });
  const internal = (t: string) =>
    request(server())
      .get(`/service_orders/${order.orderId}/internal`)
      .set(as(t));

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'ra');
    b = await createTenantWithOwner(app, 'rb');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'r1');
    desk = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'r2');
    order = await openOrderAs(app, mech.token);
  });

  afterAll(async () => {
    await app.close();
  });

  it('o mecânico anota um item com foto; fica como rascunho e o cliente não vê nada', async () => {
    const rec = (
      await add(mech.token, {
        title: 'Lâmpada de freio queimada',
        mechanic_note: 'lado esquerdo, testei com o pedal',
        urgency: 'now',
      }).expect(201)
    ).body;
    expect(rec).toMatchObject({
      status: 'draft',
      urgency: 'now',
      price: null,
      photo_url: null,
    });
    expect(rec.created_by_name).toContain('r1');

    const photo = await request(server())
      .post(`${base()}/${rec.recommendation_id}/photo`)
      .set(as(mech.token))
      .attach('file', PNG_1PX, 'f.png')
      .expect(201);
    expect(photo.body.photo_url).toBeTruthy();

    const pub = await care().expect(200);
    expect(pub.body.items).toEqual([]);
  });

  it('valida a urgência e o título', async () => {
    await add(mech.token, { title: 'X', urgency: 'urgentissimo' }).expect(400);
    await add(mech.token, { title: '', urgency: 'soon' }).expect(400);
  });

  it('mecânico não põe preço nem libera; o escritório (dono ou recepção) sim', async () => {
    const rec = (
      await add(mech.token, {
        title: 'Higienização do ar-condicionado',
        urgency: 'soon',
      }).expect(201)
    ).body;
    await priceAndText(mech.token, rec.recommendation_id).expect(403);
    await offer(mech.token, rec.recommendation_id).expect(403);

    // sem preço/texto não libera
    await offer(desk.token, rec.recommendation_id).expect(400);
    await priceAndText(
      desk.token,
      rec.recommendation_id,
      120,
      'O filtro está escuro e com cheiro de mofo.',
    ).expect(200);
    const offered = await offer(desk.token, rec.recommendation_id).expect(200);
    expect(offered.body.status).toBe('offered');

    // depois de liberado, o mecânico não muda mais
    await request(server())
      .patch(`${base()}/${rec.recommendation_id}`)
      .set(as(mech.token))
      .send({ urgency: 'now' })
      .expect(403);
  });

  it('o cliente vê só o que foi liberado, sem nota interna, e aprova: vira serviço na ficha', async () => {
    const list = (
      await request(server()).get(base()).set(as(a.token)).expect(200)
    ).body;
    const lamp = list.items.find((i: { title: string }) =>
      i.title.startsWith('Lâmpada'),
    );
    await priceAndText(a.token, lamp.recommendation_id).expect(200);
    await offer(a.token, lamp.recommendation_id).expect(200);

    const pub = await care().expect(200);
    const body = JSON.stringify(pub.body);
    expect(body).not.toContain('testei com o pedal'); // nota do mecânico é interna
    expect(body).not.toContain('mechanic_note');
    expect(pub.body.items.map((i: { title: string }) => i.title)).toEqual([
      'Lâmpada de freio queimada', // "agora" vem antes de "em breve"
      'Higienização do ar-condicionado',
    ]);
    expect(pub.body.items[0]).toMatchObject({
      price: 45,
      status: 'offered',
      checked_by: expect.any(String),
    });
    expect(pub.body.items[0].checked_by).not.toContain(' ');
    expect(pub.body.can_answer).toBe(true);

    const ok = await answer(lamp.recommendation_id, 'approve').expect(200);
    expect(ok.body.status).toBe('approved');

    const services = (await internal(a.token).expect(200)).body.services;
    expect(services).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          description: 'Lâmpada de freio queimada',
          price: 45,
        }),
      ]),
    );

    const totals = (await care().expect(200)).body.totals;
    expect(totals).toEqual({ approved_total: 45, pending_total: 120 });
  });

  it('o cliente pode mudar de ideia: recusar tira o serviço da ficha', async () => {
    const list = (
      await request(server()).get(base()).set(as(a.token)).expect(200)
    ).body;
    const lamp = list.items.find((i: { title: string }) =>
      i.title.startsWith('Lâmpada'),
    );
    await answer(lamp.recommendation_id, 'decline').expect(200);
    const services = (await internal(a.token).expect(200)).body.services;
    expect(
      services.find(
        (s: { description: string }) =>
          s.description === 'Lâmpada de freio queimada',
      ),
    ).toBeUndefined();

    // e aprovar de novo não duplica a linha
    await answer(lamp.recommendation_id, 'approve').expect(200);
    await answer(lamp.recommendation_id, 'approve').expect(200);
    const again = (await internal(a.token).expect(200)).body.services;
    expect(
      again.filter(
        (s: { description: string }) =>
          s.description === 'Lâmpada de freio queimada',
      ),
    ).toHaveLength(1);
  });

  it('decisão inválida, rascunho, token errado ou item de outra OS: não responde', async () => {
    const draft = (
      await add(mech.token, {
        title: 'Palheta do limpador',
        urgency: 'can_wait',
      }).expect(201)
    ).body;
    await answer(draft.recommendation_id, 'decline').expect(404);
    await answer(draft.recommendation_id, 'talvez').expect(400);
    await answer(draft.recommendation_id, 'approve', 'a'.repeat(64)).expect(
      404,
    );
    await request(server())
      .get(`/service_orders/public/nao-e-token/care`)
      .expect(404);

    const other = await openOrderAs(app, a.token);
    await answer(draft.recommendation_id, 'approve', other.publicToken).expect(
      404,
    );
  });

  it('outra oficina não lê nem mexe', async () => {
    await request(server()).get(base()).set(as(b.token)).expect(403);
    await add(b.token, { title: 'Invasão', urgency: 'now' }).expect(403);
  });

  it('o escritório marca a resposta dada por telefone e pode tirar da oferta', async () => {
    const rec = (
      await add(mech.token, {
        title: 'Pneu traseiro gasto',
        urgency: 'soon',
      }).expect(201)
    ).body;
    await priceAndText(
      desk.token,
      rec.recommendation_id,
      380,
      'O pneu está perto do limite de desgaste.',
    ).expect(200);
    await offer(desk.token, rec.recommendation_id).expect(200);

    await request(server())
      .post(`${base()}/${rec.recommendation_id}/answer`)
      .set(as(mech.token))
      .send({ decision: 'approve' })
      .expect(403);
    const byPhone = await request(server())
      .post(`${base()}/${rec.recommendation_id}/answer`)
      .set(as(desk.token))
      .send({ decision: 'approve' })
      .expect(200);
    expect(byPhone.body).toMatchObject({
      status: 'approved',
      response_channel: 'office',
    });

    const out = await request(server())
      .post(`${base()}/${rec.recommendation_id}/withdraw`)
      .set(as(desk.token))
      .expect(200);
    expect(out.body.status).toBe('withdrawn');
    const services = (await internal(a.token).expect(200)).body.services;
    expect(
      services.find(
        (s: { description: string }) => s.description === 'Pneu traseiro gasto',
      ),
    ).toBeUndefined();
    expect(
      (await care().expect(200)).body.items.map(
        (i: { title: string }) => i.title,
      ),
    ).not.toContain('Pneu traseiro gasto');
  });

  it('não apaga o que já está com o cliente; rascunho apaga', async () => {
    const list = (
      await request(server()).get(base()).set(as(a.token)).expect(200)
    ).body;
    const offered = list.items.find(
      (i: { status: string }) => i.status === 'offered',
    );
    await request(server())
      .delete(`${base()}/${offered.recommendation_id}`)
      .set(as(a.token))
      .expect(400);
    const draft = (
      await add(mech.token, { title: 'Apagar', urgency: 'can_wait' }).expect(
        201,
      )
    ).body;
    await request(server())
      .delete(`${base()}/${draft.recommendation_id}`)
      .set(as(mech.token))
      .expect(200);
  });

  it('o que o cliente recusou aparece na próxima visita do mesmo carro e pode ser oferecido de novo', async () => {
    // a higienização foi recusada nesta visita
    const list = (
      await request(server()).get(base()).set(as(a.token)).expect(200)
    ).body;
    const ac = list.items.find((i: { title: string }) =>
      i.title.startsWith('Higienização'),
    );
    await answer(ac.recommendation_id, 'decline').expect(200);

    // finaliza: o cliente não responde mais e o escritório não libera mais nada
    await request(server())
      .patch(`/service_orders/${order.orderId}/finish`)
      .set(as(a.token))
      .send({ conclusion: 'ok', final_verdict: 'resolved' })
      .expect(200);
    await answer(ac.recommendation_id, 'approve').expect(400);
    expect((await care().expect(200)).body.can_answer).toBe(false);

    // nova visita do mesmo carro
    const next = await request(server())
      .post('/service_orders')
      .set(as(mech.token))
      .send({ car_id: order.carId, client_complaint: 'Revisão' })
      .expect(201);
    const nextId = next.body.service_order_id as number;
    const nextList = (
      await request(server()).get(base(nextId)).set(as(mech.token)).expect(200)
    ).body;
    expect(
      nextList.previous_declined.map((p: { title: string }) => p.title),
    ).toContain('Higienização do ar-condicionado');

    const again = await request(server())
      .post(`${base(nextId)}/reoffer/${ac.recommendation_id}`)
      .set(as(mech.token))
      .expect(201);
    expect(again.body).toMatchObject({
      status: 'draft',
      price: null,
      from_previous_visit: true,
    });
    await request(server())
      .post(`${base(nextId)}/reoffer/${ac.recommendation_id}`)
      .set(as(mech.token))
      .expect(400);

    const after = (
      await request(server()).get(base(nextId)).set(as(mech.token)).expect(200)
    ).body;
    expect(
      after.previous_declined.map((p: { title: string }) => p.title),
    ).not.toContain('Higienização do ar-condicionado');

    // outro carro não enxerga o histórico deste
    const otherCar = await openOrderAs(app, a.token);
    const otherList = (
      await request(server())
        .get(base(otherCar.orderId))
        .set(as(a.token))
        .expect(200)
    ).body;
    expect(otherList.previous_declined).toEqual([]);
    await request(server())
      .post(`${base(otherCar.orderId)}/reoffer/${ac.recommendation_id}`)
      .set(as(a.token))
      .expect(404);
  });

  it('a página pública da OS e o laudo não ganham nada das recomendações', async () => {
    const pub = await request(server())
      .get(`/service_orders/public/${order.publicToken}`)
      .expect(200);
    expect(JSON.stringify(pub.body)).not.toContain('Higienização');
  });
});
