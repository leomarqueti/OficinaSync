import { isValidPlate, normalizePlate } from './plate';

describe('placa', () => {
  it('normaliza: maiúscula, sem traço nem espaço', () => {
    expect(normalizePlate('abc-1234')).toBe('ABC1234');
    expect(normalizePlate(' abc 1d23 ')).toBe('ABC1D23');
  });

  it('aceita o padrão antigo e o Mercosul', () => {
    expect(isValidPlate('ABC1234')).toBe(true);
    expect(isValidPlate('ABC1D23')).toBe(true);
  });

  it('recusa o que não é placa', () => {
    expect(isValidPlate('AB12345')).toBe(false);
    expect(isValidPlate('ABC12')).toBe(false);
    expect(isValidPlate('ABCD123')).toBe(false);
    expect(isValidPlate('')).toBe(false);
  });
});
