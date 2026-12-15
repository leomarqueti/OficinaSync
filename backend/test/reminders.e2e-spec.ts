import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { Role } from '../src/modules/users/role.enum';

type Item = {
  key: string;
  rule: { rule_id: number; name: string };
  car: { car_id: number; plate: string };
  client: { name: string; phone: string | null } | null;
  last_service: {
    service_order_id: number;
    km: number | null;
    description: string;
  };
  due: {
    due_by: 'time' | 'km';
    due_km: number | null;
    km_source: string | null;
  };
  urgency: string;
  days_left: number;
  in_shop_order_id: number | null;
  state: {
    status: string;
    snoozed_until: string | null;
    updated_by_name: string | null;
  } | null;
  view: string;
};

const pad = (n: number) => String(n).padStart(2, '0');
const isoDay = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 3600 * 1000);

describe('lembretes de serviço (prazo por tempo/KM, lista do escritório)', () => {
  let app: INestApplication;
  let db: DataSource;
  let a: Owner;
  let b: Owner;
  let mech: Staff;
  let recep: Staff;
  let oilRuleId: number;

  const server = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  let plateSeq = 0;

  async function newCar(
    token: string,
    clientName: string,
    phone: string | null,
  ) {
    const client = await request(server())
      .post('/clients')
      .set(as(token))
      .send({ name: clientName, ...(phone ? { phone } : {}) })
      .expect(201);
    plateSeq += 1;
    const plate =
      `LMB${pad(plateSeq % 10)}${String.fromCharCode(65 + (plateSeq % 26))}${pad(plateSeq % 100)}`.slice(
        0,
        7,
      );
    const car = await request(server())
      .post('/cars')
      .set(as(token))
      .send({ plate, client_id: client.body.client_id })
      .expect(201);
    return {
      carId: car.body.car_id as number,
      plate,
      clientId: client.body.client_id as number,
    };
  }

  /** Visita finalizada há `ago` dias, com os serviços informados. */
  async function visit(
    token: string,
    carId: number,
    km: number | null,
    ago: number,
    services: string[],
    status = 'done',
  ) {
    const order = await request(server())
      .post('/service_orders')
      .set(as(token))
      .send({
        car_id: carId,
        client_complaint: 'Revisão',
        ...(km !== null ? { mileage_in: km } : {}),
      })
      .expect(201);
    const id = order.body.service_order_id as number;
    for (const description of services) {
      await request(server())
        .post(`/service_orders/${id}/services`)
        .set(as(token))
        .send({ description })
        .expect(201);
    }
    const at = daysAgo(ago);
    await db.query(
      `UPDATE service_orders SET status = @0, created_at = @1, finished_at = @2 WHERE service_order_id = @3`,
      [status, at, status === 'done' ? at : null, id],
    );
    return id;
  }

  const list = async (token: string) =>
    (await request(server()).get('/reminders').set(as(token)).expect(200))
      .body as { today: string; rules_count: number; items: Item[] };
  const itemFor = async (carId: number) =>
    (await list(a.token)).items.find((i) => i.car.car_id === carId);

  beforeAll(async () => {
    app = await createTestApp();
    db = app.get(DataSource);
    a = await createTenantWithOwner(app, 'lembra');
    b = await createTenantWithOwner(app, 'lembrb');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'lmec');
    recep = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'lrec');
  });

  afterAll(async () => {
    await app.close();
  });

  it('sem prazo configurado a lista vem vazia e avisa que falta configurar', async () => {
    const res = await list(a.token);
    expect(res.rules_count).toBe(0);
    expect(res.items).toEqual([]);
  });

  it('mecânico não vê nem configura lembretes (são telefones de clientes)', async () => {
    await request(server()).get('/reminders').set(as(mech.token)).expect(403);
    await request(server())
      .get('/reminder-rules')
      .set(as(mech.token))
      .expect(403);
    await request(server())
      .post('/reminder-rules')
      .set(as(mech.token))
      .send({ name: 'X', terms: ['x'], interval_months: 6 })
      .expect(403);
  });

  it('valida o prazo: precisa de meses ou KM e de pelo menos uma palavra', async () => {
    await request(server())
      .post('/reminder-rules')
      .set(as(a.token))
      .send({ name: 'Sem prazo', terms: ['oleo'] })
      .expect(400);
    await request(server())
      .post('/reminder-rules')
      .set(as(a.token))
      .send({ name: 'Sem palavra', terms: ['  de '], interval_months: 6 })
      .expect(400);
    await request(server())
      .post('/reminder-rules')
      .set(as(a.token))
      .send({ name: 'Sem palavra', terms: [], interval_months: 6 })
      .expect(400);
    await request(server())
      .post('/reminder-rules')
      .set(as(a.token))
      .send({ name: 'Zero', terms: ['oleo'], interval_months: 0 })
      .expect(400);
  });

  it('recepção cria o prazo da troca de óleo (6 meses ou 10.000 km)', async () => {
    const res = await request(server())
      .post('/reminder-rules')
      .set(as(recep.token))
      .send({
        name: 'Troca de óleo',
        terms: ['troca oleo', 'oleo motor', 'filtro oleo', 'troca oleo'],
        interval_months: 6,
        interval_km: 10000,
      })
      .expect(201);
    expect(res.body).toMatchObject({
      name: 'Troca de óleo',
      terms: ['troca oleo', 'oleo motor', 'filtro oleo'],
      interval_months: 6,
      interval_km: 10000,
      is_active: true,
      message_template: null,
    });
    oilRuleId = res.body.rule_id;

    const rules = await request(server())
      .get('/reminder-rules')
      .set(as(a.token))
      .expect(200);
    expect(rules.body.map((r: { rule_id: number }) => r.rule_id)).toContain(
      oilRuleId,
    );
  });

  it('outra oficina não enxerga nem mexe no prazo', async () => {
    const rules = await request(server())
      .get('/reminder-rules')
      .set(as(b.token))
      .expect(200);
    expect(rules.body).toEqual([]);
    await request(server())
      .patch(`/reminder-rules/${oilRuleId}`)
      .set(as(b.token))
      .send({ interval_months: 3 })
      .expect(404);
    await request(server())
      .delete(`/reminder-rules/${oilRuleId}`)
      .set(as(b.token))
      .expect(404);
  });

  let overdueCar: { carId: number; plate: string };
  let overdueOrder: number;

  it('troca de óleo há 7 meses aparece para lembrar, com o telefone do cliente', async () => {
    overdueCar = await newCar(a.token, 'Maria Lembrete', '+5514997001122');
    overdueOrder = await visit(a.token, overdueCar.carId, 60000, 215, [
      'Troca de óleo e filtro',
    ]);

    const item = await itemFor(overdueCar.carId);
    expect(item).toBeDefined();
    expect(item).toMatchObject({
      rule: { rule_id: oilRuleId, name: 'Troca de óleo' },
      client: { name: 'Maria Lembrete', phone: '+5514997001122' },
      last_service: {
        service_order_id: overdueOrder,
        km: 60000,
        description: 'Troca de óleo e filtro',
      },
      urgency: 'overdue',
      view: 'to_remind',
      state: null,
      in_shop_order_id: null,
    });
    expect(item!.days_left).toBeLessThan(0);
  });

  it('serviço recente, serviço que não é de óleo e OS ainda aberta não aparecem', async () => {
    const recent = await newCar(a.token, 'Recente', '+5514997001133');
    await visit(a.token, recent.carId, 30000, 30, ['Troca de óleo']);
    const other = await newCar(a.token, 'Outro serviço', '+5514997001144');
    await visit(a.token, other.carId, 30000, 400, ['Troca de velas']);
    const open = await newCar(a.token, 'Ainda aberta', '+5514997001155');
    await visit(
      a.token,
      open.carId,
      30000,
      400,
      ['Troca de óleo'],
      'in_progress',
    );

    const ids = (await list(a.token)).items.map((i) => i.car.car_id);
    expect(ids).not.toContain(recent.carId);
    expect(ids).not.toContain(other.carId);
    expect(ids).not.toContain(open.carId);
  });

  it('vale a troca mais recente: quem trocou de novo há 1 mês sai da lista', async () => {
    const car = await newCar(a.token, 'Trocou de novo', '+5514997001166');
    await visit(a.token, car.carId, 40000, 260, ['Troca de óleo']);
    await visit(a.token, car.carId, 44000, 30, ['Óleo do motor 5W30']);
    expect(await itemFor(car.carId)).toBeUndefined();
  });

  it('carro que roda muito vence pelo KM antes dos 6 meses (média das visitas)', async () => {
    const car = await newCar(a.token, 'Roda Muito', '+5514997001177');
    // 150 km por dia: os 10.000 km chegam uns 67 dias depois da troca, bem antes dos 6 meses.
    await visit(a.token, car.carId, 70000, 120, ['Alinhamento']);
    await visit(a.token, car.carId, 79000, 60, ['Troca de óleo']);
    const item = await itemFor(car.carId);
    expect(item).toMatchObject({
      due: { due_by: 'km', due_km: 89000, km_source: 'history' },
      urgency: 'soon',
      view: 'to_remind',
    });
  });

  it('carro na oficina agora: o lembrete mostra a OS aberta', async () => {
    const car = await newCar(a.token, 'Está Aqui', '+5514997001188');
    await visit(a.token, car.carId, 20000, 300, ['Troca de óleo']);
    const openId = await visit(
      a.token,
      car.carId,
      31000,
      0,
      ['Diagnóstico'],
      'open',
    );
    const item = await itemFor(car.carId);
    expect(item?.in_shop_order_id).toBe(openId);
  });

  it('peça usada também conta (filtro de óleo lançado como peça)', async () => {
    const car = await newCar(a.token, 'Pela Peça', null);
    const id = await visit(a.token, car.carId, 15000, 200, []);
    await db.query(
      `UPDATE service_orders SET status = 'open' WHERE service_order_id = @0`,
      [id],
    );
    await request(server())
      .post(`/service_orders/${id}/parts`)
      .set(as(a.token))
      .send({ description: 'Filtro de óleo', taken_quantity: 1 })
      .expect(201);
    await db.query(
      `UPDATE service_orders SET status = 'done' WHERE service_order_id = @0`,
      [id],
    );
    const item = await itemFor(car.carId);
    expect(item).toMatchObject({
      last_service: { description: 'Filtro de óleo' },
      client: { name: 'Pela Peça', phone: null },
    });
  });

  const setState = (token: string, body: object) =>
    request(server()).put('/reminders/state').set(as(token)).send(body);

  it('adiar, marcar como lembrado, desfazer e "não precisa"', async () => {
    const base = { rule_id: oilRuleId, service_order_id: overdueOrder };

    await setState(a.token, { ...base, status: 'snoozed' }).expect(400);
    await setState(a.token, {
      ...base,
      status: 'snoozed',
      snoozed_until: isoDay(daysAgo(1)),
    }).expect(400);
    await setState(a.token, {
      ...base,
      status: 'snoozed',
      snoozed_until: isoDay(daysAgo(-20)),
    }).expect(200);
    expect(await itemFor(overdueCar.carId)).toMatchObject({
      view: 'snoozed',
      state: { status: 'snoozed' },
    });

    await setState(recep.token, {
      ...base,
      status: 'reminded',
      note: 'Vai passar sábado',
    }).expect(200);
    const reminded = await itemFor(overdueCar.carId);
    expect(reminded).toMatchObject({
      view: 'reminded',
      state: { status: 'reminded', snoozed_until: null },
    });
    expect(reminded!.state!.updated_by_name).toContain('lrec');

    await setState(a.token, { ...base, status: 'open' }).expect(200);
    expect(await itemFor(overdueCar.carId)).toMatchObject({
      view: 'to_remind',
      state: null,
    });

    await setState(a.token, { ...base, status: 'done' }).expect(200);
    expect(await itemFor(overdueCar.carId)).toMatchObject({ view: 'done' });
  });

  it('marcação: mecânico 403, outra oficina 404, status inválido 400', async () => {
    const base = { rule_id: oilRuleId, service_order_id: overdueOrder };
    await setState(mech.token, { ...base, status: 'reminded' }).expect(403);
    await setState(b.token, { ...base, status: 'reminded' }).expect(404);
    await setState(a.token, { ...base, status: 'enviado' }).expect(400);
  });

  it('a outra oficina não vê os carros desta', async () => {
    await request(server())
      .post('/reminder-rules')
      .set(as(b.token))
      .send({ name: 'Óleo B', terms: ['oleo'], interval_months: 1 })
      .expect(201);
    const ids = (await list(b.token)).items.map((i) => i.car.car_id);
    expect(ids).not.toContain(overdueCar.carId);
  });

  it('desligar o prazo tira os lembretes; apagar remove as marcações junto', async () => {
    await request(server())
      .patch(`/reminder-rules/${oilRuleId}`)
      .set(as(a.token))
      .send({ is_active: false })
      .expect(200);
    expect((await list(a.token)).items).toEqual([]);

    await request(server())
      .patch(`/reminder-rules/${oilRuleId}`)
      .set(as(a.token))
      .send({ is_active: true, interval_months: null, interval_km: null })
      .expect(400);
    await request(server())
      .delete(`/reminder-rules/${oilRuleId}`)
      .set(as(a.token))
      .expect(200);
    const left = await db.query(
      `SELECT COUNT(*) AS n FROM service_reminder_states WHERE rule_id = @0`,
      [oilRuleId],
    );
    expect(Number(left[0].n)).toBe(0);
  });
});
