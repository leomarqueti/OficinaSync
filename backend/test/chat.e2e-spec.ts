import * as http from 'http';
import type { AddressInfo } from 'net';
import request from 'supertest';
import type { INestApplication } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createTestApp } from './helpers/test-app';
import { PNG_1PX } from './helpers/fixtures';
import { createStaff, createTenantWithOwner, type Owner, type Staff } from './helpers/seed';
import { Role } from '../src/modules/users/role.enum';

type Conversation = {
  conversation_id: number | null;
  kind: 'group' | 'direct';
  title: string;
  other_user: { user_id: number; name: string } | null;
  unread: number;
  urgent_unread: boolean;
  last_message: { preview: string } | null;
};

type Message = {
  message_id: number;
  conversation_id: number;
  sender: { user_id: number; name: string };
  body: string | null;
  urgent: boolean;
  photo_url: string | null;
};

/** Abre o fluxo ao vivo e junta o que chegar (eventos SSE). */
function openStream(baseUrl: string, token: string) {
  const events: { event: string; data: any }[] = [];
  let buffer = '';
  let status = 0;
  const req = http.get(`${baseUrl}/chat/stream`, { headers: { Authorization: `Bearer ${token}` } }, (res) => {
    status = res.statusCode ?? 0;
    res.setEncoding('utf8');
    res.on('data', (chunk: string) => {
      buffer += chunk;
      let idx: number;
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const frame = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        const event = /^event: (.+)$/m.exec(frame)?.[1];
        const data = /^data: (.+)$/m.exec(frame)?.[1];
        if (event && data) events.push({ event, data: JSON.parse(data) });
      }
    });
  });
  req.on('error', () => undefined);
  return { events, status: () => status, close: () => req.destroy() };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function until(check: () => boolean, ms = 3000) {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > ms) throw new Error('não chegou a tempo');
    await wait(25);
  }
}

describe('chat interno (oficina toda + particular, ao vivo)', () => {
  let app: INestApplication;
  let db: DataSource;
  let baseUrl: string;
  let a: Owner;
  let b: Owner;
  let mech: Staff;
  let recep: Staff;
  let groupId: number;

  const server = () => app.getHttpServer();
  const as = (t: string) => ({ Authorization: `Bearer ${t}` });
  const list = async (t: string) => (await request(server()).get('/chat/conversations').set(as(t)).expect(200)).body as Conversation[];
  const send = (t: string, id: number, body: Record<string, unknown>) =>
    request(server()).post(`/chat/conversations/${id}/messages`).set(as(t)).send(body);

  beforeAll(async () => {
    app = await createTestApp();
    await new Promise<void>((resolve) => (server() as http.Server).listen(0, '127.0.0.1', resolve));
    baseUrl = `http://127.0.0.1:${((server() as http.Server).address() as AddressInfo).port}`;
    db = app.get(DataSource);
    a = await createTenantWithOwner(app, 'chat-a');
    b = await createTenantWithOwner(app, 'chat-b');
    mech = await createStaff(app, a.tenant, Role.MECHANIC, 'chat-mec');
    recep = await createStaff(app, a.tenant, Role.RECEPTIONIST, 'chat-rec');
  });

  afterAll(async () => {
    await app.close();
  });

  it('todo mundo da oficina vê "Oficina toda" primeiro e os colegas; outra oficina não aparece', async () => {
    const mine = await list(mech.token);
    expect(mine[0]).toMatchObject({ kind: 'group', title: 'Oficina toda' });
    groupId = mine[0].conversation_id!;
    const names = mine.slice(1).map((c) => c.other_user?.user_id);
    expect(names.sort()).toEqual([a.user.user_id, recep.user.user_id].sort());

    const other = await list(b.token);
    expect(other[0].conversation_id).not.toBe(groupId);
    expect(other).toHaveLength(1); // só o grupo dele, ninguém da oficina A
  });

  it('mensagem no grupo: chega pra todos, conta como não lida e zera ao ler', async () => {
    const sent = await send(mech.token, groupId, { body: '  Alguém viu a chave 10?  ' }).expect(201);
    const msg = sent.body as Message;
    expect(msg).toMatchObject({ body: 'Alguém viu a chave 10?', urgent: false, photo_url: null });
    expect(msg.sender.user_id).toBe(mech.user.user_id);

    const ownerView = await list(a.token);
    expect(ownerView[0]).toMatchObject({ unread: 1, last_message: { preview: 'Alguém viu a chave 10?' } });
    expect((await list(mech.token))[0].unread).toBe(0); // quem mandou já leu

    const unread = await request(server()).get('/chat/unread').set(as(a.token)).expect(200);
    expect(unread.body.total).toBe(1);

    const hist = await request(server()).get(`/chat/conversations/${groupId}/messages`).set(as(a.token)).expect(200);
    expect(hist.body.messages.map((m: Message) => m.body)).toContain('Alguém viu a chave 10?');

    await request(server()).post(`/chat/conversations/${groupId}/read`).set(as(a.token)).send({ message_id: msg.message_id }).expect(200);
    expect((await list(a.token))[0].unread).toBe(0);
  });

  it('outra oficina não lê nem manda no grupo da oficina A', async () => {
    await request(server()).get(`/chat/conversations/${groupId}/messages`).set(as(b.token)).expect(404);
    await send(b.token, groupId, { body: 'invasão' }).expect(404);
    await request(server()).get(`/chat/conversations/${groupId}`).set(as(b.token)).expect(404);
  });

  it('particular: só as duas pessoas leem; colega de outra oficina não pode ser chamado', async () => {
    const opened = await request(server()).post(`/chat/direct/${recep.user.user_id}`).set(as(mech.token)).expect(201);
    const dmId = opened.body.conversation_id as number;
    // abrir de novo (dos dois lados) dá a mesma conversa
    const again = await request(server()).post(`/chat/direct/${mech.user.user_id}`).set(as(recep.token)).expect(201);
    expect(again.body.conversation_id).toBe(dmId);

    await send(mech.token, dmId, { body: 'O cliente do Gol chegou?' }).expect(201);
    const recepList = await list(recep.token);
    const dm = recepList.find((c) => c.conversation_id === dmId)!;
    expect(dm).toMatchObject({ kind: 'direct', title: mech.user.name, unread: 1 });

    await request(server()).get(`/chat/conversations/${dmId}/messages`).set(as(a.token)).expect(404); // nem o dono lê
    await send(a.token, dmId, { body: 'oi' }).expect(404);
    await request(server()).post(`/chat/direct/${b.user.user_id}`).set(as(mech.token)).expect(404);
    await request(server()).post(`/chat/direct/${mech.user.user_id}`).set(as(mech.token)).expect(400);
  });

  it('mensagem vazia é recusada; "chamar atenção" sozinho vale; texto gigante não', async () => {
    await send(mech.token, groupId, { body: '   ' }).expect(400);
    await send(mech.token, groupId, { body: 'x'.repeat(2001) }).expect(400);
    const urgent = await send(recep.token, groupId, { urgent: true }).expect(201);
    expect(urgent.body).toMatchObject({ urgent: true, body: null });

    const ownerGroup = (await list(a.token))[0];
    expect(ownerGroup).toMatchObject({ urgent_unread: true, last_message: { preview: '🚨 Chamando atenção' } });
  });

  it('foto pelo formulário (com "urgente" em texto); arquivo que não é foto é recusado', async () => {
    const res = await request(server())
      .post(`/chat/conversations/${groupId}/messages`)
      .set(as(mech.token))
      .field('body', 'Olha esse chicote')
      .field('urgent', 'false')
      .attach('photo', PNG_1PX, 'foto.png')
      .expect(201);
    expect(res.body.photo_url).toEqual(expect.any(String));
    expect(res.body.urgent).toBe(false);

    await request(server())
      .post(`/chat/conversations/${groupId}/messages`)
      .set(as(mech.token))
      .attach('photo', Buffer.from('não sou foto'), 'nota.txt')
      .expect(400);
  });

  it('ao vivo: quem está com o app aberto recebe na hora; outra oficina não recebe nada', async () => {
    const ownerStream = openStream(baseUrl, a.token);
    const otherShop = openStream(baseUrl, b.token);
    await until(() => ownerStream.status() === 200 && otherShop.status() === 200);
    await wait(100);

    const sent = (await send(mech.token, groupId, { body: 'Elevador 2 liberado' }).expect(201)).body as Message;
    await until(() => ownerStream.events.some((e) => e.event === 'message' && e.data.message_id === sent.message_id));

    await request(server()).post(`/chat/conversations/${groupId}/read`).set(as(a.token)).send({ message_id: sent.message_id }).expect(200);
    await until(() => ownerStream.events.some((e) => e.event === 'read'));

    await wait(200);
    expect(otherShop.events).toHaveLength(0);
    ownerStream.close();
    otherShop.close();
  });

  it('sem login, o fluxo ao vivo e a lista recusam', async () => {
    await request(server()).get('/chat/stream').expect(401);
    await request(server()).get('/chat/conversations').expect(401);
  });

  it('funcionário desativado perde o chat na hora e some da lista dos colegas', async () => {
    const dmId = (await request(server()).post(`/chat/direct/${recep.user.user_id}`).set(as(mech.token)).expect(201)).body
      .conversation_id as number;
    await db.query('UPDATE users SET is_active = 0 WHERE user_id = @0', [recep.user.user_id]);

    await request(server()).get('/chat/conversations').set(as(recep.token)).expect(401);
    await send(recep.token, groupId, { body: 'ainda estou aqui?' }).expect(401);

    const mine = await list(mech.token);
    expect(mine.some((c) => c.other_user?.user_id === recep.user.user_id)).toBe(false);
    await send(mech.token, dmId, { body: 'oi' }).expect(400);
    await request(server()).post(`/chat/direct/${recep.user.user_id}`).set(as(mech.token)).expect(404);

    await db.query('UPDATE users SET is_active = 1 WHERE user_id = @0', [recep.user.user_id]);
  });

  it('quem entra depois não ganha "não lidas" de tudo que o grupo falou antes', async () => {
    await wait(50);
    const newbie = await createStaff(app, a.tenant, Role.MECHANIC, 'chat-novo');
    expect((await list(newbie.token))[0].unread).toBe(0);
    await send(mech.token, groupId, { body: 'Bem-vindo!' }).expect(201);
    expect((await list(newbie.token))[0].unread).toBe(1);
  });

  it('aviso com app fechado: chave pública, só aceita serviço de push conhecido', async () => {
    const key = await request(server()).get('/chat/push/key').set(as(mech.token)).expect(200);
    expect(Buffer.from(key.body.public_key, 'base64url')).toHaveLength(65);
    const again = await request(server()).get('/chat/push/key').set(as(a.token)).expect(200);
    expect(again.body.public_key).toBe(key.body.public_key); // a chave não muda

    const keys = { p256dh: key.body.public_key, auth: 'MDEyMzQ1Njc4OWFiY2RlZg' };
    await request(server())
      .post('/chat/push/subscribe')
      .set(as(mech.token))
      .send({ endpoint: 'https://minio:9000/qualquer', keys })
      .expect(400);

    const endpoint = `https://fcm.googleapis.com/fcm/send/teste-${Date.now()}`;
    await request(server()).post('/chat/push/subscribe').set(as(mech.token)).send({ endpoint, keys }).expect(200);
    const rows = await db.query('SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = @0', [endpoint]);
    expect(Number(rows[0].n)).toBe(1);

    await request(server()).post('/chat/push/unsubscribe').set(as(mech.token)).send({ endpoint }).expect(200);
    const after = await db.query('SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint = @0', [endpoint]);
    expect(Number(after[0].n)).toBe(0);
  });
});
