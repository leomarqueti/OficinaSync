import { SectionType } from '../sections/typeSection.enum';
import { Status } from '../serviceOrder/status.enum';

/**
 * "Oficina agora" (pedido do Leonardo, 2026-12-15): o escritório vê num lugar só em que pé
 * está cada carro, com quem está, há quanto tempo e o que falta. A etapa sai das seções que
 * o mecânico já abriu — mesma regra da TV do pátio, ninguém marca nada a mais.
 */
export type BoardStage =
  | 'noted'
  | 'waiting'
  | 'diagnosis'
  | 'repair'
  | 'final_check'
  | 'ready';

/** Ordem do painel: o que está pronto primeiro (cliente vem buscar), depois do mais adiantado pro que nem começou. */
export const STAGE_ORDER: Record<BoardStage, number> = {
  ready: 0,
  final_check: 1,
  repair: 2,
  diagnosis: 3,
  waiting: 4,
  noted: 5,
};

const STAGE_OF_SECTION: Partial<Record<SectionType, BoardStage>> = {
  [SectionType.OBD_SCAN]: 'diagnosis',
  [SectionType.DIAGNOSIS]: 'diagnosis',
  [SectionType.REPAIR]: 'repair',
  [SectionType.PREVENTIVE]: 'repair',
  [SectionType.FINAL]: 'final_check',
};

type SectionLike = { type: string; created_at: Date };

/**
 * Etapa mais adiantada que a OS já tem, e desde quando ela está nessa etapa.
 * Relato e check-in não contam (o carro só chegou). Pré-OS = só anotado pelo escritório.
 */
export function stageOf(order: {
  status: Status;
  pre_open: boolean;
  created_at: Date;
  finished_at: Date | null;
  sections: readonly SectionLike[];
}): { stage: BoardStage; since: Date } {
  if (order.status === Status.DONE) {
    return { stage: 'ready', since: order.finished_at ?? order.created_at };
  }
  if (order.pre_open) return { stage: 'noted', since: order.created_at };

  let stage: BoardStage = 'waiting';
  let since = new Date(order.created_at);
  for (const section of order.sections) {
    const s = STAGE_OF_SECTION[section.type as SectionType];
    if (!s) continue;
    const at = new Date(section.created_at);
    if (STAGE_ORDER[s] < STAGE_ORDER[stage]) {
      stage = s;
      since = at;
    } else if (s === stage && stage !== 'waiting' && at < since) {
      since = at; // primeira seção daquela etapa = quando a etapa começou
    }
  }
  return { stage, since };
}

export type NextStep = { who: 'office' | 'mechanic' | 'client'; text: string };

/** Uma frase do que falta e de quem é a vez — o escritório não precisa abrir a OS pra saber. */
export function nextStepOf(card: {
  stage: BoardStage;
  is_complete: boolean;
  unpriced_items: number;
  has_items: boolean;
}): NextStep {
  if (card.stage === 'noted') {
    return {
      who: 'mechanic',
      text: 'Esperando o mecânico abrir a OS (KM e fotos de entrada).',
    };
  }
  if (!card.is_complete) {
    return {
      who: 'office',
      text: 'Falta dado do cliente ou do carro. Abra a OS e complete.',
    };
  }
  if (card.stage === 'ready') {
    return { who: 'client', text: 'Pronto. Avise o cliente para retirar.' };
  }
  if (
    card.stage === 'final_check' &&
    (card.unpriced_items > 0 || !card.has_items)
  ) {
    return {
      who: 'office',
      text: 'No teste final. Confira peças e valores antes de entregar.',
    };
  }
  if (card.unpriced_items > 0) {
    return {
      who: 'office',
      text: 'Tem peça ou serviço sem preço. Abra peças e valores.',
    };
  }
  const mechanicText: Record<Exclude<BoardStage, 'noted' | 'ready'>, string> = {
    waiting: 'Ninguém começou ainda.',
    diagnosis: 'O mecânico está descobrindo o defeito.',
    repair: 'O mecânico está consertando.',
    final_check: 'O mecânico está fazendo o teste final.',
  };
  return { who: 'mechanic', text: mechanicText[card.stage] };
}

/** Parado demais na mesma etapa (mais de um dia): o painel destaca pra alguém cobrar. */
export const STALE_AFTER_MS = 24 * 3600 * 1000;

export function isStale(stage: BoardStage, since: Date, now: Date): boolean {
  if (stage === 'ready') return false;
  return now.getTime() - new Date(since).getTime() > STALE_AFTER_MS;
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
