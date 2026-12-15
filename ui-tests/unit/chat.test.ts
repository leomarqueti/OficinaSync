import { describe, expect, it } from 'vitest';
import {
  alertFor,
  base64UrlToBytes,
  dayLabel,
  formatChatTime,
  initials,
  mergeMessages,
  messagePreview,
  parseSse,
  reconnectDelay,
  titleWithUnread,
  unreadLabel,
  type ChatMessage,
} from '../../frontend/oficinasync-web/src/lib/chat';
import { patternFor, vibrationFor } from '../../frontend/oficinasync-web/src/lib/alertSound';

const msg = (id: number, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  message_id: id,
  conversation_id: 1,
  sender: { user_id: 2, name: 'João Pedro' },
  body: 'oi',
  urgent: false,
  photo_url: null,
  created_at: '2026-12-15T12:00:00.000Z',
  ...extra,
});

describe('chat interno: fluxo ao vivo', () => {
  it('lê eventos inteiros e guarda o pedaço que chegou pela metade', () => {
    const first = parseSse('', 'retry: 3000\n\n: ping\n\nevent: message\ndata: {"a":1}\n\nevent: read\ndata: {"b"');
    expect(first.events).toEqual([{ event: 'message', data: '{"a":1}' }]);
    const second = parseSse(first.rest, ':2}\n\n');
    expect(second.events).toEqual([{ event: 'read', data: '{"b":2}' }]);
    expect(second.rest).toBe('');
  });

  it('aceita quebra de linha do Windows e várias linhas de data', () => {
    const r = parseSse('', 'data: linha 1\r\ndata: linha 2\r\n\r\n');
    expect(r.events).toEqual([{ event: 'message', data: 'linha 1\nlinha 2' }]);
  });

  it('reconecta cada vez mais devagar, até 30 segundos', () => {
    expect([0, 1, 2, 3, 4, 5, 20].map(reconnectDelay)).toEqual([1000, 2000, 5000, 10000, 20000, 30000, 30000]);
  });
});

describe('chat interno: quanto barulho fazer', () => {
  const base = { meId: 9, openConversationId: null, pageVisible: true };

  it('mensagem minha (de outro aparelho) não toca nada', () => {
    expect(alertFor({ ...base, message: msg(1, { sender: { user_id: 9, name: 'Eu' } }) })).toBe('none');
  });

  it('"chamar atenção" toca o alarme mesmo com a conversa aberta', () => {
    expect(alertFor({ ...base, openConversationId: 1, message: msg(1, { urgent: true }) })).toBe('urgent');
  });

  it('conversa aberta na tela toca só um toque curto; fora dela, o aviso alto', () => {
    expect(alertFor({ ...base, openConversationId: 1, message: msg(1) })).toBe('soft');
    expect(alertFor({ ...base, openConversationId: 2, message: msg(1) })).toBe('message');
    expect(alertFor({ ...base, openConversationId: 1, pageVisible: false, message: msg(1) })).toBe('message');
  });

  it('o alarme é mais longo e mais forte que o aviso comum', () => {
    const last = (k: 'message' | 'urgent') => {
      const p = patternFor(k);
      return Math.max(...p.map((n) => n.at + n.dur));
    };
    expect(patternFor('none')).toEqual([]);
    expect(patternFor('soft')).toHaveLength(1);
    expect(last('urgent')).toBeGreaterThan(last('message'));
    expect(last('urgent')).toBeGreaterThanOrEqual(3);
    expect(vibrationFor('urgent').reduce((a, b) => a + b, 0)).toBeGreaterThan(
      vibrationFor('message').reduce((a, b) => a + b, 0),
    );
  });
});

describe('chat interno: textos da tela', () => {
  it('selinho de não lidas', () => {
    expect(unreadLabel(0)).toBe('');
    expect(unreadLabel(7)).toBe('7');
    expect(unreadLabel(150)).toBe('99+');
    expect(titleWithUnread('OficinaSync', 3)).toBe('(3) OficinaSync');
    expect(titleWithUnread('(3) OficinaSync', 0)).toBe('OficinaSync');
    expect(titleWithUnread('(99+) OficinaSync', 120)).toBe('(99+) OficinaSync');
  });

  it('hora e dia das mensagens', () => {
    const now = new Date(2026, 11, 15, 15, 0);
    expect(formatChatTime(new Date(2026, 11, 15, 14, 59, 40).toISOString(), now)).toBe('agora');
    expect(formatChatTime(new Date(2026, 11, 15, 9, 5).toISOString(), now)).toBe('09:05');
    expect(formatChatTime(new Date(2026, 11, 14, 9, 5).toISOString(), now)).toBe('ontem');
    expect(formatChatTime(new Date(2026, 10, 3, 9, 5).toISOString(), now)).toBe('03/11');
    expect(dayLabel(new Date(2026, 11, 15, 8).toISOString(), now)).toBe('Hoje');
    expect(dayLabel(new Date(2026, 11, 14, 8).toISOString(), now)).toBe('Ontem');
    expect(dayLabel(new Date(2026, 9, 1, 8).toISOString(), now)).toBe('01/10/2026');
  });

  it('iniciais e resumo da mensagem', () => {
    expect(initials('João Pedro Silva')).toBe('JS');
    expect(initials('Rafa')).toBe('RA');
    expect(initials('  ')).toBe('?');
    expect(messagePreview({ body: null, photo_url: 'x', urgent: false })).toBe('📷 Foto');
    expect(messagePreview({ body: null, photo_url: null, urgent: true })).toBe('🚨 Chamando atenção');
    expect(messagePreview({ body: 'a'.repeat(200), photo_url: null, urgent: false })).toHaveLength(120);
  });

  it('não repete mensagem que chegou ao vivo e pela resposta do envio', () => {
    const merged = mergeMessages([msg(1), msg(3)], [msg(3, { body: 'novo' }), msg(2)]);
    expect(merged.map((m) => m.message_id)).toEqual([1, 2, 3]);
    expect(merged[2].body).toBe('novo');
  });

  it('chave do servidor vira bytes para o aviso com o app fechado', () => {
    expect(Array.from(base64UrlToBytes('AQID_-8'))).toEqual([1, 2, 3, 255, 239]);
  });
});
