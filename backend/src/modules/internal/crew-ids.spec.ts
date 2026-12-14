import { MAX_CREW_ORDERS, parseOrderIds } from './crew-ids';

describe('parseOrderIds', () => {
  it('aceita só inteiros positivos, sem repetir', () => {
    expect(parseOrderIds('1, 2,abc,2,-3,0,4.5,7')).toEqual([1, 2, 7]);
  });

  it('vazio vira lista vazia', () => {
    expect(parseOrderIds(undefined)).toEqual([]);
    expect(parseOrderIds('')).toEqual([]);
  });

  it('corta no limite pra ninguém pedir o banco inteiro de uma vez', () => {
    const many = Array.from(
      { length: MAX_CREW_ORDERS + 50 },
      (_, i) => i + 1,
    ).join(',');
    expect(parseOrderIds(many)).toHaveLength(MAX_CREW_ORDERS);
  });
});
