import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import {
  createStaff,
  createTenantWithOwner,
  type Owner,
  type Staff,
} from './helpers/seed';
import { openOrderAs, pngOfSize } from './helpers/fixtures';
import { Role } from '../src/modules/users/role.enum';
import { MediaService } from '../src/modules/medias/media.service';

describe('foto do funcionário (rosto redondo nas OS)', () => {
  let app: INestApplication;
  let a: Owner;
  let b: Owner;
  let recep: Staff;
  let mech1: Staff; // responsável da OS
  let mech2: Staff; // ajudante
  let orderId: number;
  let otherOrderId: number;

  const server = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const upload = (
    t: string,
    userId: number,
    buffer: Buffer = pngOfSize(2048),
    name = 'rosto.png',
  ) =>
    request(server())
      .post(`/users/${userId}/avatar`)
      .set(as(t))
      .attach('file', buffer, { filename: name, contentType: 'image/png' });
  const remove = (t: string, userId: number) =>
    request(server()).delete(`/users/${userId}/avatar`).set(as(t));
  const crews = (t: string, ids: number[]) =>
    request(server())
      .get(`/crews?order_ids=${ids.join(',')}`)
      .set(as(t));

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'av-a');
    b = await createTenantWithOwner(app, 'av-b');
    recep = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'av-r');
    mech1 = await createStaff(app, a.tenant, Role.MECHANIC, 'av-m1');
    mech2 = await createStaff(app, a.tenant, Role.MECHANIC, 'av-m2');
    orderId = (await openOrderAs(app, mech1.token)).orderId;
    otherOrderId = (await openOrderAs(app, b.token)).orderId;
    await request(server())
      .put(`/service_orders/${orderId}/participants`)
      .set(as(mech1.token))
      .send({
        participants: [
          { user_id: mech2.user.user_id, share_percent: 30, task: 'elétrica' },
        ],
      })
      .expect(200);
  });

  afterAll(async () => {
    await app.close();
  });

  it('sem foto, as telas recebem avatar_url null (mostram as iniciais)', async () => {
    const me = await request(server())
      .get('/users/me')
      .set(as(mech1.token))
      .expect(200);
    expect(me.body.avatar_url).toBeNull();
    const team = await request(server())
      .get('/users/team')
      .set(as(mech1.token))
      .expect(200);
    expect(team.body[0]).toHaveProperty('avatar_url', null);
  });

  it('o funcionário põe a própria foto; aparece no /users/me e entra na cota da oficina', async () => {
    const before = await app.get(MediaService).getTenantUsageBytes(a.tenant.id);
    const res = await upload(
      mech1.token,
      mech1.user.user_id,
      pngOfSize(40 * 1024),
    ).expect(201);
    expect(res.body.avatar_url).toMatch(/^https?:\/\//);

    const me = await request(server())
      .get('/users/me')
      .set(as(mech1.token))
      .expect(200);
    expect(me.body.avatar_url).toMatch(/^https?:\/\//);

    const after = await app.get(MediaService).getTenantUsageBytes(a.tenant.id);
    expect(after - before).toBeGreaterThanOrEqual(40 * 1024);
  });

  it('mecânico não troca a foto de um colega (403)', async () => {
    await upload(mech2.token, mech1.user.user_id).expect(403);
    await remove(mech2.token, mech1.user.user_id).expect(403);
  });

  it('dono e recepção trocam a foto de qualquer funcionário da oficina', async () => {
    await upload(recep.token, mech2.user.user_id).expect(201);
    await upload(a.token, recep.user.user_id).expect(201);
  });

  it('dono de outra oficina não mexe na foto daqui (403)', async () => {
    await upload(b.token, mech2.user.user_id).expect(403);
    await remove(b.token, mech2.user.user_id).expect(403);
  });

  it('só aceita imagem de verdade; sem arquivo → 400; usuário inexistente → 404', async () => {
    await upload(
      mech1.token,
      mech1.user.user_id,
      Buffer.from('isto não é uma foto'),
      'x.txt',
    ).expect(400);
    await request(server())
      .post(`/users/${mech1.user.user_id}/avatar`)
      .set(as(mech1.token))
      .expect(400);
    await upload(a.token, 999999).expect(404);
  });

  it('a OS mostra o rosto do responsável e dos ajudantes', async () => {
    const res = await request(server())
      .get(`/service_orders/${orderId}/internal`)
      .set(as(a.token))
      .expect(200);
    expect(res.body.responsible.avatar_url).toMatch(/^https?:\/\//);
    expect(res.body.participants[0].avatar_url).toMatch(/^https?:\/\//);
  });

  it('o painel do escritório recebe só nome e foto de cada OS — nada de porcentagem', async () => {
    const res = await crews(recep.token, [orderId, otherOrderId]).expect(200);
    // OS de outra oficina é ignorada em silêncio
    expect(res.body).toHaveLength(1);
    const crew = res.body[0];
    expect(crew.service_order_id).toBe(orderId);
    expect(crew.responsible.user_id).toBe(mech1.user.user_id);
    expect(crew.helpers.map((h: { user_id: number }) => h.user_id)).toEqual([
      mech2.user.user_id,
    ]);
    expect(JSON.stringify(res.body)).not.toMatch(/share_percent|elétrica/);
  });

  it('mecânico não usa o painel de equipes de todas as OS (403)', async () => {
    await crews(mech1.token, [orderId]).expect(403);
  });

  it('tirar a foto volta para as iniciais', async () => {
    const res = await remove(mech1.token, mech1.user.user_id).expect(200);
    expect(res.body.avatar_url).toBeNull();
    const me = await request(server())
      .get('/users/me')
      .set(as(mech1.token))
      .expect(200);
    expect(me.body.avatar_url).toBeNull();
  });
});
