import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { createPartialOrder, randomPlate } from './helpers/fixtures';
import { Role } from '../src/modules/users/role.enum';

/** Pré-OS: o escritório anota pela placa e o mecânico completa (e o inverso). */
describe('pré-OS do escritório', () => {
  let app: INestApplication;
  let a: Owner;
  let b: Owner;
  let rec: Staff;
  let mech: Staff;
  let mech2: Staff;

  const server = () => app.getHttpServer();
  const as = (token: string) => ({ Authorization: `Bearer ${token}` });
  const preOpen = (token: string, body: object) =>
    request(server()).post('/service_orders/pre-open').set(as(token)).send(body);
  const openByPlate = (token: string, plate: string) =>
    request(server())
      .get(`/service_orders/open-by-plate/${plate}`)
      .set(as(token));
  const completeOpening = (token: string, id: number, body: object) =>
    request(server())
      .patch(`/service_orders/${id}/complete-opening`)
      .set(as(token))
      .send(body);

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'pa');
    b = await createTenantWithOwner(app, 'pb');
    rec = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'prec');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'pmec');
    mech2 = await createStaff(app, a.tenant, Role.MECHANIC, 'pmec2');
  });

  afterAll(async () => {
    await app.close();
  });

  it('escritório anota, mecânico acha pela placa (minúscula, com traço) e completa', async () => {
    const plate = randomPlate();
    const created = await preOpen(rec.token, {
      plate,
      model: 'Fiesta',
      client_name: 'Seu João',
      client_phone: '+5514997951011',
      client_request: 'Trocar o sensor de nível',
    }).expect(201);
    expect(created.body.pre_open).toBe(true);
    const id = created.body.service_order_id as number;

    const dashed = `${plate.slice(0, 3)}-${plate.slice(3)}`.toLowerCase();
    const found = await openByPlate(mech.token, dashed).expect(200);
    expect(found.body).toHaveLength(1);
    expect(found.body[0]).toMatchObject({
      service_order_id: id,
      pre_open: true,
      client_complaint: 'Trocar o sensor de nível',
      has_checkin: false,
      client: { name: 'Seu João', phone: '+5514997951011' },
      car: { plate, model: 'Fiesta' },
      opened_by: { user_id: rec.user.user_id, role: 'receptionist' },
    });

    // abrir outra OS do mesmo carro é recusado: continua pela pré-OS
    const dup = await request(server())
      .post('/service_orders')
      .set(as(mech.token))
      .send({ car_id: found.body[0].car.car_id, client_complaint: 'outra' })
      .expect(409);
    expect(dup.body.pre_order_id).toBe(id);

    // enquanto é pré-OS, não finaliza
    const early = await request(server())
      .patch(`/service_orders/${id}/finish`)
      .set(as(a.token))
      .send({ conclusion: 'ok', final_verdict: 'resolved' })
      .expect(409);
    expect(early.body.pre_open).toBe(true);

    await completeOpening(mech.token, id, {
      client_complaint: 'Trocar o sensor de nível. Boia travada.',
      mileage_in: 88000,
    }).expect(200);

    const order = await request(server())
      .get(`/service_orders/${id}`)
      .set(as(mech.token))
      .expect(200);
    expect(order.body.pre_open).toBe(false);
    expect(order.body.client_complaint).toBe('Trocar o sensor de nível. Boia travada.');
    expect(order.body.mileage_in).toBe(88000);
    expect(order.body.client.name).toBe('Seu João');
    expect(order.body.opened_by.user_id).toBe(rec.user.user_id);
    expect(order.body.completed_by.user_id).toBe(mech.user.user_id);

    // repetir (internet caiu na resposta) não quebra; outro mecânico depois recebe 409
    await completeOpening(mech.token, id, {
      client_complaint: 'x',
      mileage_in: 1,
    }).expect(200);
    await completeOpening(mech2.token, id, {
      client_complaint: 'x',
      mileage_in: 1,
    }).expect(409);

    // depois de completa, a OS aparece como aberta normal pela placa
    const after = await openByPlate(rec.token, plate).expect(200);
    expect(after.body[0].pre_open).toBe(false);
  });

  it('só a placa basta', async () => {
    const plate = randomPlate();
    const res = await preOpen(rec.token, { plate }).expect(201);
    const found = await openByPlate(rec.token, plate).expect(200);
    expect(found.body[0].service_order_id).toBe(res.body.service_order_id);
    expect(found.body[0].client).toBeNull();
    expect(found.body[0].client_complaint).toBeNull();
  });

  it('carro já cadastrado com dono: sem cliente na anotação, vale o dono', async () => {
    const client = await request(server())
      .post('/clients')
      .set(as(a.token))
      .send({ name: 'Dona Cida' })
      .expect(201);
    const plate = randomPlate();
    await request(server())
      .post('/cars')
      .set(as(a.token))
      .send({ plate, model: 'Gol', client_id: client.body.client_id })
      .expect(201);

    await preOpen(rec.token, { plate, model: 'Fiesta' }).expect(201);
    const found = await openByPlate(mech.token, plate).expect(200);
    expect(found.body[0].client.name).toBe('Dona Cida');
    // modelo do cadastro não é trocado pelo do balcão
    expect(found.body[0].car.model).toBe('Gol');
  });

  it('inverso: mecânico abriu primeiro, escritório recebe 409 com a OS e junta o cliente nela', async () => {
    const o = await createPartialOrder(app, mech.token);

    const clash = await preOpen(rec.token, {
      plate: o.plate,
      client_name: 'Marcos',
    }).expect(409);
    expect(clash.body.open_order).toEqual({
      service_order_id: o.orderId,
      pre_open: false,
    });

    await request(server())
      .patch(`/service_orders/${o.orderId}/complete-data`)
      .set(as(rec.token))
      .send({
        client: { name: 'Marcos', phone: '+5514997951011' },
        client_request: 'Ver também o farol',
      })
      .expect(200);

    const order = await request(server())
      .get(`/service_orders/${o.orderId}`)
      .set(as(rec.token))
      .expect(200);
    expect(order.body.client.name).toBe('Marcos');
    expect(order.body.client_complaint).toBe(
      'Não pega de manhã\n\nPedido no escritório: Ver também o farol',
    );
    expect(order.body.opened_by.user_id).toBe(mech.user.user_id);
    expect(order.body.completed_by.user_id).toBe(rec.user.user_id);
  });

  it('anotar duas vezes a mesma placa → 409 apontando a pré-OS', async () => {
    const plate = randomPlate();
    const first = await preOpen(rec.token, { plate }).expect(201);
    const again = await preOpen(a.token, { plate }).expect(409);
    expect(again.body.open_order).toEqual({
      service_order_id: first.body.service_order_id,
      pre_open: true,
    });
  });

  it('mecânico não anota pré-OS; placa inválida → 400', async () => {
    await preOpen(mech.token, { plate: randomPlate() }).expect(403);
    await preOpen(rec.token, { plate: 'ABCD123' }).expect(400);
    await openByPlate(rec.token, 'xx').expect(200).expect([]);
  });

  it('outra oficina não vê nem completa a pré-OS', async () => {
    const plate = randomPlate();
    const res = await preOpen(rec.token, { plate }).expect(201);
    await openByPlate(b.token, plate).expect(200).expect([]);
    await completeOpening(b.token, res.body.service_order_id, {
      client_complaint: 'x',
      mileage_in: 1,
    }).expect(403);
  });
});
