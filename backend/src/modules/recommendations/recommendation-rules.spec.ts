import {
  answerBlocker,
  byUrgency,
  careTotals,
  firstName,
  isClientVisible,
  offerBlocker,
  statusAfter,
} from './recommendation-rules';

describe('regras das recomendações extras', () => {
  it('rascunho e retirado nunca aparecem para o cliente', () => {
    expect(isClientVisible('draft')).toBe(false);
    expect(isClientVisible('withdrawn')).toBe(false);
    expect(isClientVisible('offered')).toBe(true);
    expect(isClientVisible('approved')).toBe(true);
    expect(isClientVisible('declined')).toBe(true);
  });

  it('liberar exige preço e explicação simples', () => {
    expect(
      offerBlocker({
        status: 'draft',
        price: null,
        client_text: 'Troca da lâmpada',
      }),
    ).toMatch(/preço/);
    expect(
      offerBlocker({ status: 'draft', price: 30, client_text: '  ' }),
    ).toMatch(/palavras simples/);
    expect(
      offerBlocker({
        status: 'draft',
        price: 0,
        client_text: 'Conferência grátis',
      }),
    ).toBeNull();
    expect(
      offerBlocker({ status: 'withdrawn', price: 30, client_text: 'ok' }),
    ).toBeNull();
    expect(
      offerBlocker({ status: 'offered', price: 30, client_text: 'ok' }),
    ).toMatch(/já foi liberado/);
  });

  it('resposta: só itens liberados e com a OS aberta; dá para mudar de ideia', () => {
    expect(answerBlocker('offered', false)).toBeNull();
    expect(answerBlocker('approved', false)).toBeNull();
    expect(answerBlocker('declined', false)).toBeNull();
    expect(answerBlocker('draft', false)).not.toBeNull();
    expect(answerBlocker('withdrawn', false)).not.toBeNull();
    expect(answerBlocker('offered', true)).toMatch(/finalizado/);
    expect(statusAfter('approve')).toBe('approved');
    expect(statusAfter('decline')).toBe('declined');
  });

  it('ordena do mais urgente para o que pode esperar', () => {
    const items = [
      { recommendation_id: 3, urgency: 'can_wait' as const },
      { recommendation_id: 2, urgency: 'now' as const },
      { recommendation_id: 4, urgency: 'soon' as const },
      { recommendation_id: 1, urgency: 'now' as const },
    ];
    expect([...items].sort(byUrgency).map((i) => i.recommendation_id)).toEqual([
      1, 2, 4, 3,
    ]);
  });

  it('totais separam aprovado de pendente, sem erro de centavo', () => {
    expect(
      careTotals([
        { status: 'approved', price: 0.1 },
        { status: 'approved', price: 0.2 },
        { status: 'offered', price: 50 },
        { status: 'declined', price: 999 },
        { status: 'draft', price: 10 },
      ]),
    ).toEqual({ approved_total: 0.3, pending_total: 50 });
  });

  it('mostra só o primeiro nome de quem conferiu', () => {
    expect(firstName('João da Silva')).toBe('João');
    expect(firstName('  ')).toBeNull();
    expect(firstName(null)).toBeNull();
  });
});
