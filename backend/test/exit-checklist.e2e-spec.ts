import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { createTestApp } from './helpers/test-app';
import { createTenantWithOwner, type Owner } from './helpers/seed';
import {
  PNG_1PX,
  createWorld,
  prepareExitChecklist,
} from './helpers/fixtures';
import {
  EXIT_CHECKLIST_ITEMS,
  EXIT_CHECKLIST_KEYS,
  REQUIRED_EXIT_PHOTOS,
} from '../src/modules/serviceOrder/exit-checklist';

describe('finalizar exige o checklist de saída (fotos por área + conferência)', () => {
  let app: INestApplication;
  let a: Owner;

  const server = () => app.getHttpServer();
  const auth = () => ({ Authorization: `Bearer ${a.token}` });
  const finish = (orderId: number, body: object = {}) =>
    request(server())
      .patch(`/service_orders/${orderId}/finish`)
      .set(auth())
      .send({ conclusion: 'ok', final_verdict: 'resolved', ...body });
  const getOrder = async (orderId: number) =>
    (
      await request(server())
        .get(`/service_orders/${orderId}`)
        .set(auth())
        .expect(200)
    ).body;

  beforeAll(async () => {
    app = await createTestApp();
    a = await createTenantWithOwner(app, 'xc');
  });

  afterAll(async () => {
    await app.close();
  });

  it('sem checklist nenhum → 409 com todas as fotos e todos os itens, e a OS continua aberta', async () => {
    const w = await createWorld(app, a.token);

    const res = await finish(w.orderId).expect(409);

    expect(res.body.missing_exit_checklist.photos).toEqual(REQUIRED_EXIT_PHOTOS);
    expect(res.body.missing_exit_checklist.items).toHaveLength(
      EXIT_CHECKLIST_ITEMS.length,
    );
    const order = await getOrder(w.orderId);
    expect(order.status).toBe('open');
    expect(order.exit_checklist).toBeNull();
  });

  it('itens todos marcados mas sem a foto do motor → 409 só com a foto que falta', async () => {
    const w = await createWorld(app, a.token);
    const ready = await prepareExitChecklist(app, a.token, w.orderId, [
      'Motor na saída',
    ]);

    const res = await finish(w.orderId, {
      exit_checklist: ready.exit_checklist,
    }).expect(409);

    expect(res.body.missing_exit_checklist).toEqual({
      photos: ['Motor na saída'],
      items: [],
    });
  });

  it('foto da área subida na etapa final (que vai pro cliente) não vale', async () => {
    const w = await createWorld(app, a.token);
    const ready = await prepareExitChecklist(app, a.token, w.orderId, [
      'Porta-malas na saída',
    ]);
    await request(server())
      .post('/medias')
      .set(auth())
      .field('section_id', String(ready.finalSectionId))
      .field('type', 'photo')
      .field('label', 'Porta-malas na saída')
      .attach('file', PNG_1PX, {
        filename: 'p.png',
        contentType: 'image/png',
      })
      .expect(201);

    const res = await finish(w.orderId, {
      exit_checklist: ready.exit_checklist,
    }).expect(409);
    expect(res.body.missing_exit_checklist.photos).toEqual([
      'Porta-malas na saída',
    ]);
  });

  it('fotos certas mas "ferramenta esquecida no cofre" sem marcar → 409 com esse item', async () => {
    const w = await createWorld(app, a.token);
    await prepareExitChecklist(app, a.token, w.orderId);

    const res = await finish(w.orderId, {
      exit_checklist: {
        checked: EXIT_CHECKLIST_KEYS.filter((k) => k !== 'engine_clear'),
      },
    }).expect(409);

    expect(res.body.missing_exit_checklist.photos).toEqual([]);
    expect(res.body.missing_exit_checklist.items).toEqual([
      EXIT_CHECKLIST_ITEMS.find((i) => i.key === 'engine_clear')!.label,
    ]);
  });

  it('item inventado no corpo → 400', async () => {
    const w = await createWorld(app, a.token);
    await finish(w.orderId, {
      exit_checklist: { checked: ['qualquer_coisa'] },
    }).expect(400);
  });

  it('checklist completo → finaliza e grava o que foi conferido, quando e por quem', async () => {
    const w = await createWorld(app, a.token);
    const ready = await prepareExitChecklist(app, a.token, w.orderId);

    await finish(w.orderId, { exit_checklist: ready.exit_checklist }).expect(
      200,
    );

    const order = await getOrder(w.orderId);
    expect(order.status).toBe('done');
    expect(order.exit_checklist.checked).toEqual([...EXIT_CHECKLIST_KEYS]);
    expect(order.exit_checklist.completed_by.user_id).toBe(a.user.user_id);
    expect(new Date(order.exit_checklist.completed_at).getTime()).not.toBeNaN();
  });

  describe('checklist é só da equipe (pedido do Leonardo)', () => {
    it('a etapa interna não pode ser publicada', async () => {
      const w = await createWorld(app, a.token);
      const ready = await prepareExitChecklist(app, a.token, w.orderId);
      await request(server())
        .patch(`/sections/${ready.exitSectionId}/publish`)
        .set(auth())
        .expect(400);
    });

    it('página pública mostra as fotos da entrega (final), mas nada do checklist', async () => {
      const w = await createWorld(app, a.token);
      const ready = await prepareExitChecklist(app, a.token, w.orderId);
      await request(server())
        .patch(`/sections/${ready.finalSectionId}/publish`)
        .set(auth())
        .expect(200);
      await finish(w.orderId, { exit_checklist: ready.exit_checklist }).expect(
        200,
      );

      const pub = await request(server())
        .get(`/service_orders/public/${w.publicToken}`)
        .expect(200);
      const text = JSON.stringify(pub.body);

      expect(pub.body.sections.map((s: { type: string }) => s.type)).not.toContain(
        'exit_check',
      );
      expect(text).toContain('Frente na saída');
      expect(text).not.toContain('Motor na saída');
      expect(text).not.toContain('Interior da frente na saída');
      expect(text).not.toContain('exit_checklist');
    });

    it('a equipe vê a etapa interna e o checklist na OS', async () => {
      const w = await createWorld(app, a.token);
      const ready = await prepareExitChecklist(app, a.token, w.orderId);
      await finish(w.orderId, { exit_checklist: ready.exit_checklist }).expect(
        200,
      );

      const order = await getOrder(w.orderId);
      const exit = order.sections.find(
        (s: { type: string }) => s.type === 'exit_check',
      );
      expect(exit.status).toBe('draft');
      expect(exit.medias).toHaveLength(5);
      expect(order.exit_checklist).not.toBeNull();
    });
  });
});
