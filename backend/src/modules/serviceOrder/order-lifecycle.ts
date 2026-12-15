import { Status } from './status.enum';

/**
 * Cancelar e reabrir OS (pedido do Leonardo, 2026-12-15): só o escritório (dono e recepção).
 * Regras puras aqui pra ficarem testadas sem banco.
 */

export const CANCEL_REASON_MIN = 3;
export const CANCEL_REASON_MAX = 300;

/** Só OS que ainda está na oficina pode ser cancelada. Finalizada tem que ser reaberta antes. */
export function canCancel(status: Status): boolean {
  return status === Status.OPEN || status === Status.IN_PROGRESS;
}

/** Reabre a OS finalizada (algo faltou) ou a cancelada (cancelou por engano). */
export function canReopen(status: Status): boolean {
  return status === Status.DONE || status === Status.CANCELLED;
}

/** Status que a OS volta a ter ao ser reaberta: com etapa já feita, "em andamento"; sem nada, "em aberto". */
export function statusAfterReopen(hasWork: boolean): Status {
  return hasWork ? Status.IN_PROGRESS : Status.OPEN;
}

/** Motivo limpo: sem espaço sobrando; null se ficou curto demais. */
export function cleanReason(raw: string | null | undefined): string | null {
  const reason = (raw ?? '').replace(/\s+/g, ' ').trim();
  if (reason.length < CANCEL_REASON_MIN) return null;
  return reason.slice(0, CANCEL_REASON_MAX);
}
