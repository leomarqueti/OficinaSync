import { describe, expect, it } from 'vitest';
import {
  STAGE_ORDER,
  STAGE_STYLE,
  carTitle,
  elapsedLabel,
  firstName,
  formatPairCode,
  gridFor,
  paginate,
} from '../../frontend/oficinasync-web/src/lib/yardBoard';

describe('TV do pátio — textos curtos pra ler de longe', () => {
  const now = new Date('2026-12-14T15:00:00Z');

  it.each([
    ['2026-12-14T14:59:40Z', 'agora'],
    ['2026-12-14T14:55:00Z', 'há 5 min'],
    ['2026-12-14T13:00:00Z', 'há 2 h'],
    ['2026-12-13T14:00:00Z', 'há 1 dia'],
    ['2026-12-11T15:00:00Z', 'há 3 dias'],
    ['2026-12-14T16:00:00Z', 'agora'], // relógio da TV atrasado: nunca "há -1 h"
  ])('%s → %s', (since, expected) => expect(elapsedLabel(since, now)).toBe(expected));

  it('carro aberto só com placa não vira "null null"', () => {
    expect(carTitle({ brand: null, model: null, year: null })).toBe('Veículo');
    expect(carTitle({ brand: 'VW', model: 'Gol', year: 2012 })).toBe('VW Gol 2012');
    expect(carTitle({ brand: 'Fiat', model: null, year: null })).toBe('Fiat');
  });

  it('só o primeiro nome do mecânico e código em dois blocos', () => {
    expect(firstName('Antônio Carlos da Silva')).toBe('Antônio');
    expect(formatPairCode('K7M4QX')).toBe('K7M 4QX');
  });
});

describe('TV do pátio — cartões por tela', () => {
  it('TV Full HD: 4 colunas x 2 linhas', () => {
    expect(gridFor(1920, 1080)).toEqual({ cols: 4, rows: 2 });
  });

  it('tela pequena ainda mostra pelo menos um cartão', () => {
    const g = gridFor(500, 400);
    expect(g.cols).toBeGreaterThanOrEqual(1);
    expect(g.rows).toBeGreaterThanOrEqual(1);
  });

  it('divide em páginas sem perder carro', () => {
    const pages = paginate([1, 2, 3, 4, 5, 6, 7, 8, 9], 4);
    expect(pages).toEqual([[1, 2, 3, 4], [5, 6, 7, 8], [9]]);
    expect(paginate([], 8)).toEqual([[]]);
  });

  it('toda etapa tem cor e nome; cores diferentes entre si', () => {
    const bars = STAGE_ORDER.map((s) => STAGE_STYLE[s].bar);
    expect(new Set(bars).size).toBe(STAGE_ORDER.length);
    expect(STAGE_STYLE.ready.label).toBe('Pronto');
  });
});
