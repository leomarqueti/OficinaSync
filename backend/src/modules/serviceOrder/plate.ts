/** Placa só com letras e números, maiúscula (ABC-1234 → ABC1234; abc1d23 → ABC1D23). */
export const normalizePlate = (raw: string): string =>
  (raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/** Padrão antigo (ABC1234) ou Mercosul (ABC1D23), já normalizada. Mesma regra do front (validators.ts). */
export const isValidPlate = (normalized: string): boolean =>
  /^[A-Z]{3}\d{4}$/.test(normalized) || /^[A-Z]{3}\d[A-Z]\d{2}$/.test(normalized);
