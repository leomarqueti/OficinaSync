/**
 * Regras puras das recomendações extras (o "relatório de cuidado do veículo").
 *
 * Fluxo: o mecânico anota o que conferiu no carro (rascunho) → o escritório põe preço e
 * explica em palavras simples (oferecido) → o cliente aprova ou recusa item por item.
 * O que for recusado volta a aparecer na próxima visita do mesmo carro.
 */

export const URGENCIES = ['now', 'soon', 'can_wait'] as const;
export type Urgency = (typeof URGENCIES)[number];

export const STATUSES = [
  'draft',
  'offered',
  'approved',
  'declined',
  'withdrawn',
] as const;
export type RecommendationStatus = (typeof STATUSES)[number];

export const DECISIONS = ['approve', 'decline'] as const;
export type Decision = (typeof DECISIONS)[number];

/** Só estes chegam ao cliente. Rascunho e retirado nunca saem da oficina. */
export const CLIENT_VISIBLE: readonly RecommendationStatus[] = [
  'offered',
  'approved',
  'declined',
];

export const isClientVisible = (status: RecommendationStatus): boolean =>
  CLIENT_VISIBLE.includes(status);

/** O que falta para o escritório liberar o item ao cliente (null = pode liberar). */
export function offerBlocker(item: {
  status: RecommendationStatus;
  price: number | null;
  client_text: string | null;
}): string | null {
  if (item.status !== 'draft' && item.status !== 'withdrawn') {
    return 'Esse item já foi liberado para o cliente.';
  }
  if (item.price === null || item.price === undefined) {
    return 'Coloque o preço antes de liberar para o cliente.';
  }
  if (!item.client_text || !item.client_text.trim()) {
    return 'Explique o item em palavras simples antes de liberar para o cliente.';
  }
  return null;
}

/** O cliente (ou o escritório por ele) pode responder e também mudar de ideia enquanto a OS está aberta. */
export function answerBlocker(
  status: RecommendationStatus,
  orderDone: boolean,
): string | null {
  if (orderDone) {
    return 'Este serviço já foi finalizado. Fale com a oficina para combinar.';
  }
  if (!isClientVisible(status)) {
    return 'Esse item não está disponível para resposta.';
  }
  return null;
}

export const statusAfter = (decision: Decision): RecommendationStatus =>
  decision === 'approve' ? 'approved' : 'declined';

/** Ordem de exibição: o mais urgente primeiro, e dentro da mesma urgência o mais antigo primeiro. */
const URGENCY_RANK: Record<Urgency, number> = { now: 0, soon: 1, can_wait: 2 };

export function byUrgency<
  T extends { urgency: Urgency; recommendation_id: number },
>(a: T, b: T): number {
  return (
    URGENCY_RANK[a.urgency] - URGENCY_RANK[b.urgency] ||
    a.recommendation_id - b.recommendation_id
  );
}

/** Somatório que o cliente vê: quanto já aprovou e quanto ainda está para decidir. */
export function careTotals(
  items: { status: RecommendationStatus; price: number | null }[],
) {
  const sum = (s: RecommendationStatus) =>
    Math.round(
      items
        .filter((i) => i.status === s)
        .reduce((acc, i) => acc + (i.price ?? 0), 0) * 100,
    ) / 100;
  return { approved_total: sum('approved'), pending_total: sum('offered') };
}

/** Primeiro nome de quem conferiu ("Conferido por João"), nunca o nome completo. */
export function firstName(name: string | null | undefined): string | null {
  const first = name?.trim().split(/\s+/)[0];
  return first ? first : null;
}
