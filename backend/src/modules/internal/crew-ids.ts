/** No máximo quantas OS o painel pede de uma vez. */
export const MAX_CREW_ORDERS = 200;

/** "1,2,abc,2" → [1, 2]: só inteiros positivos, sem repetir, até o limite. */
export function parseOrderIds(raw: string | undefined): number[] {
  if (!raw) return [];
  const ids = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n > 0);
  return [...new Set(ids)].slice(0, MAX_CREW_ORDERS);
}
