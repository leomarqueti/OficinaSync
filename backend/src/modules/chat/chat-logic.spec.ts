import {
  clampLimit,
  cleanBody,
  directKey,
  membersOfKey,
  parseFlag,
  previewOf,
  pushPayloadFor,
} from './chat-logic';

describe('chat-logic', () => {
  it('a conversa particular tem a mesma chave nos dois sentidos', () => {
    expect(directKey(7, 3)).toBe('dm:3:7');
    expect(directKey(3, 7)).toBe('dm:3:7');
    expect(membersOfKey('dm:3:7')).toEqual([3, 7]);
    expect(membersOfKey('group')).toBeNull();
  });

  it('entende o "urgente" que vem do formulário com foto', () => {
    expect(parseFlag('true')).toBe(true);
    expect(parseFlag(true)).toBe(true);
    expect(parseFlag('false')).toBe(false);
    expect(parseFlag(undefined)).toBe(false);
    expect(parseFlag('qualquer')).toBe(false);
  });

  it('limpa o texto e trata vazio como sem texto', () => {
    expect(cleanBody('  oi  ')).toBe('oi');
    expect(cleanBody('   \n ')).toBeNull();
    expect(cleanBody(42)).toBeNull();
  });

  it('resumo: texto numa linha só, cortado; foto sem texto vira "Foto"', () => {
    expect(previewOf('sobe o\n\ngol', false)).toBe('sobe o gol');
    expect(previewOf(null, true)).toBe('📷 Foto');
    expect(previewOf('a'.repeat(200), false, 10)).toBe(`${'a'.repeat(9)}…`);
  });

  it('limite de mensagens por página', () => {
    expect(clampLimit(undefined)).toBe(40);
    expect(clampLimit('0')).toBe(40);
    expect(clampLimit('500')).toBe(100);
    expect(clampLimit('20')).toBe(20);
  });

  it('aviso do grupo leva o nome de quem mandou; urgente chama atenção', () => {
    const p = pushPayloadFor({
      conversationId: 5,
      isGroup: true,
      senderName: 'João',
      body: 'Cadê a chave 10?',
      hasPhoto: false,
      urgent: true,
    });
    expect(p.title).toBe('Oficina toda · João');
    expect(p.body).toBe('🚨 CHAMANDO ATENÇÃO: Cadê a chave 10?');
    expect(p.url).toBe('/conversas/5');
    expect(p.tag).toBe('chat-5');

    const d = pushPayloadFor({
      conversationId: 9,
      isGroup: false,
      senderName: 'Rafa',
      body: null,
      hasPhoto: true,
      urgent: false,
    });
    expect(d.title).toBe('Rafa');
    expect(d.body).toBe('📷 Foto');
  });
});
