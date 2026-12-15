/**
 * "Oficina agora" (pedido do Leonardo, 2026-12-15): o início do escritório mostra cada carro
 * com a etapa, quem está mexendo, há quanto tempo e o que falta. Regras puras aqui, testadas.
 */

export type BoardStage = "noted" | "waiting" | "diagnosis" | "repair" | "final_check" | "ready";

export type BoardCard = {
  service_order_id: number;
  status: string;
  stage: BoardStage;
  stage_since: string;
  entered_at: string;
  stale: boolean;
  car: { brand: string | null; model: string | null; year: number | null; plate: string; color: string | null };
  client: { name: string; phone: string | null } | null;
  complaint: string | null;
  responsible: { user_id: number; name: string };
  helpers: string[];
  total: number;
  unpriced_items: number;
  has_items: boolean;
  is_complete: boolean;
  next_step: { who: "office" | "mechanic" | "client"; text: string };
  photo_url: string | null;
};

export type Board = { generated_at: string; cards: BoardCard[] };

/** Nome de cada etapa em palavra de oficina, e a cor (mesmas cores da TV do pátio). */
export const STAGES: Record<BoardStage, { label: string; dot: string; pill: string }> = {
  ready: { label: "Pronto para retirar", dot: "bg-lime-400", pill: "border-lime-400/40 bg-lime-400/10 text-lime-300" },
  final_check: { label: "Teste final", dot: "bg-purple-400", pill: "border-purple-400/40 bg-purple-400/10 text-purple-300" },
  repair: { label: "Em reparo", dot: "bg-amber-400", pill: "border-amber-400/40 bg-amber-400/10 text-amber-300" },
  diagnosis: { label: "Em diagnóstico", dot: "bg-blue-400", pill: "border-blue-400/40 bg-blue-400/10 text-blue-300" },
  waiting: { label: "Aguardando", dot: "bg-neutral-400", pill: "border-white/20 bg-white/5 text-white/70" },
  noted: {
    label: "Anotado, falta o mecânico abrir",
    dot: "bg-cyan-400",
    pill: "border-cyan-400/40 bg-cyan-400/10 text-cyan-300",
  },
};

export const STAGE_ORDER: BoardStage[] = ["ready", "final_check", "repair", "diagnosis", "waiting", "noted"];

/** "há 5 min", "há 3 h", "há 2 dias" — tempo que dá pra ler de relance. */
export function sinceText(from: string | Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - new Date(from).getTime()) / 60000));
  if (minutes < 1) return "agora";
  if (minutes < 60) return `há ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `há ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "há 1 dia" : `há ${days} dias`;
}

/** Quem está mexendo: "Carlos" ou "Carlos + 2 ajudantes". */
export function crewText(card: Pick<BoardCard, "responsible" | "helpers">): string {
  const first = card.responsible.name.trim().split(/\s+/)[0] || card.responsible.name;
  const n = card.helpers.length;
  if (n === 0) return first;
  return `${first} + ${n} ${n === 1 ? "ajudante" : "ajudantes"}`;
}

/** Valor da OS em reais, ou o aviso de que ainda não tem nada lançado. */
export function valueText(card: Pick<BoardCard, "total" | "unpriced_items" | "has_items">): string {
  if (!card.has_items) return "Sem peças nem serviços lançados";
  const money = card.total.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (card.unpriced_items === 0) return money;
  const n = card.unpriced_items;
  return `${money} (${n} ${n === 1 ? "item sem preço" : "itens sem preço"})`;
}

export function matchesSearch(card: BoardCard, term: string): boolean {
  const t = term.trim().toLowerCase();
  if (!t) return true;
  const plateTerm = t.replace(/[^a-z0-9]/g, "");
  const plate = card.car.plate.toLowerCase().replace(/[^a-z0-9]/g, "");
  return (
    (card.client?.name ?? "").toLowerCase().includes(t) ||
    (plateTerm !== "" && plate.includes(plateTerm)) ||
    String(card.service_order_id).includes(t) ||
    card.responsible.name.toLowerCase().includes(t)
  );
}

/** Cartões por etapa, na ordem do painel, sem grupos vazios. */
export function groupByStage(cards: BoardCard[]): { stage: BoardStage; cards: BoardCard[] }[] {
  return STAGE_ORDER.map((stage) => ({ stage, cards: cards.filter((c) => c.stage === stage) })).filter(
    (g) => g.cards.length > 0,
  );
}

/** Os 4 números do topo: na oficina, prontos, esperando o escritório, parados há mais de 1 dia. */
export function boardSummary(cards: BoardCard[]) {
  return {
    in_shop: cards.filter((c) => c.stage !== "ready").length,
    ready: cards.filter((c) => c.stage === "ready").length,
    for_office: cards.filter((c) => c.next_step.who === "office").length,
    stale: cards.filter((c) => c.stale).length,
  };
}
