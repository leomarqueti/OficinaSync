import { createHash, randomBytes, randomInt } from 'crypto';
import { SectionType } from '../sections/typeSection.enum';
import { Status } from '../serviceOrder/status.enum';

/**
 * Painel do pátio (TV): em que pé está cada carro. A etapa sai das seções que o mecânico
 * já abriu na OS — ninguém precisa marcar nada a mais pra TV mudar de cor.
 */
export type BoardStage =
  | 'waiting'
  | 'diagnosis'
  | 'repair'
  | 'final_check'
  | 'ready';

export const STAGE_LABELS: Record<BoardStage, string> = {
  waiting: 'Aguardando',
  diagnosis: 'Em diagnóstico',
  repair: 'Em reparo',
  final_check: 'Teste final',
  ready: 'Pronto',
};

/** Ordem na TV: o que está pronto primeiro (o cliente vem buscar), depois do mais adiantado pro que nem começou. */
const STAGE_ORDER: Record<BoardStage, number> = {
  ready: 0,
  final_check: 1,
  repair: 2,
  diagnosis: 3,
  waiting: 4,
};

const STAGE_OF_SECTION: Partial<Record<SectionType, BoardStage>> = {
  [SectionType.OBD_SCAN]: 'diagnosis',
  [SectionType.DIAGNOSIS]: 'diagnosis',
  [SectionType.REPAIR]: 'repair',
  [SectionType.PREVENTIVE]: 'repair',
  [SectionType.FINAL]: 'final_check',
};

/**
 * A etapa mais adiantada que a OS já tem. Relato e check-in não contam: o carro só chegou.
 * OS finalizada = pronto pra retirar.
 */
export function stageOf(
  status: Status,
  sectionTypes: readonly string[],
): BoardStage {
  if (status === Status.DONE) return 'ready';
  let best: BoardStage = 'waiting';
  for (const type of sectionTypes) {
    const stage = STAGE_OF_SECTION[type as SectionType];
    if (stage && STAGE_ORDER[stage] < STAGE_ORDER[best]) best = stage;
  }
  return best;
}

export function compareCards(
  a: { stage: BoardStage; entered_at: Date },
  b: { stage: BoardStage; entered_at: Date },
): number {
  const byStage = STAGE_ORDER[a.stage] - STAGE_ORDER[b.stage];
  if (byStage !== 0) return byStage;
  // mesma etapa: quem chegou antes aparece antes (é quem está esperando mais)
  return new Date(a.entered_at).getTime() - new Date(b.entered_at).getTime();
}

/** Token do link da TV: 64 caracteres hex. Mostrado uma vez só; no banco fica só o hash. */
export function newBoardToken(): string {
  return randomBytes(32).toString('hex');
}

export function hashBoardToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Formato de um token válido — corta lixo antes de ir ao banco. */
export const BOARD_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

/** Não grava "última vez visto" a cada atualização da TV: uma vez por minuto basta. */
export function shouldTouch(
  lastSeenAt: Date | null,
  now: Date,
  everyMs = 60_000,
): boolean {
  return (
    !lastSeenAt || now.getTime() - new Date(lastSeenAt).getTime() >= everyMs
  );
}

/**
 * Código que a TV mostra pra ser ligada: o escritório digita no sistema. Sem letras que
 * confundem de longe (I, L, O, 0, 1). 6 caracteres de 31 = ~887 milhões de combinações,
 * vale 10 minutos e a rota que aceita o código exige login e tem limite por minuto.
 */
export const PAIR_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const PAIR_CODE_LENGTH = 6;
export const PAIR_TTL_MS = 10 * 60 * 1000;

export function newPairCode(): string {
  let code = '';
  for (let i = 0; i < PAIR_CODE_LENGTH; i++)
    code += PAIR_ALPHABET[randomInt(PAIR_ALPHABET.length)];
  return code;
}

/** "k7m-4qx " → "K7M4QX"; null se não tem cara de código. */
export function normalizePairCode(
  input: string | null | undefined,
): string | null {
  const code = (input ?? '').toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== PAIR_CODE_LENGTH) return null;
  for (const ch of code) if (!PAIR_ALPHABET.includes(ch)) return null;
  return code;
}
