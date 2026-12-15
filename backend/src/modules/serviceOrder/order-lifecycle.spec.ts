import {
  canCancel,
  canReopen,
  cleanReason,
  statusAfterReopen,
} from './order-lifecycle';
import { Status } from './status.enum';

describe('cancelar e reabrir OS', () => {
  it('cancela só OS que ainda está na oficina', () => {
    expect(canCancel(Status.OPEN)).toBe(true);
    expect(canCancel(Status.IN_PROGRESS)).toBe(true);
    expect(canCancel(Status.DONE)).toBe(false);
    expect(canCancel(Status.CANCELLED)).toBe(false);
  });

  it('reabre finalizada e cancelada, nunca a que já está aberta', () => {
    expect(canReopen(Status.DONE)).toBe(true);
    expect(canReopen(Status.CANCELLED)).toBe(true);
    expect(canReopen(Status.OPEN)).toBe(false);
    expect(canReopen(Status.IN_PROGRESS)).toBe(false);
  });

  it('volta em andamento quando já tem etapa feita', () => {
    expect(statusAfterReopen(true)).toBe(Status.IN_PROGRESS);
    expect(statusAfterReopen(false)).toBe(Status.OPEN);
  });

  it('motivo precisa de pelo menos 3 letras e é cortado em 300', () => {
    expect(cleanReason('  ')).toBeNull();
    expect(cleanReason('ok')).toBeNull();
    expect(cleanReason(undefined)).toBeNull();
    expect(cleanReason('  cliente   desistiu ')).toBe('cliente desistiu');
    expect(cleanReason('x'.repeat(400))).toHaveLength(300);
  });
});
