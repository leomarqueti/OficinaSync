// Recomendações extras da OS ("relatório de cuidado do veículo").
// Mecânico anota o que conferiu → escritório põe preço e explica → cliente aprova item por item.

export type Urgency = "now" | "soon" | "can_wait";
export type RecStatus = "draft" | "offered" | "approved" | "declined" | "withdrawn";

export type Recommendation = {
  recommendation_id: number;
  service_order_id: number;
  title: string;
  mechanic_note: string | null;
  client_text: string | null;
  urgency: Urgency;
  status: RecStatus;
  price: number | null;
  photo_url: string | null;
  created_by_name: string | null;
  offered_at: string | null;
  responded_at: string | null;
  response_channel: "client_page" | "office" | null;
  from_previous_visit: boolean;
};

export type RecommendationList = {
  items: Recommendation[];
  previous_declined: (Recommendation & { declined_at: string | null })[];
  totals: { approved_total: number; pending_total: number };
  can: { create: boolean; edit_draft: boolean; price_and_offer: boolean };
};

export type CareItem = {
  recommendation_id: number;
  title: string;
  text: string;
  urgency: Urgency;
  status: "offered" | "approved" | "declined";
  price: number;
  photo_url: string | null;
  checked_by: string | null;
};

export type CareReport = {
  items: CareItem[];
  totals: { approved_total: number; pending_total: number };
  can_answer: boolean;
};

export const URGENCIES: Urgency[] = ["now", "soon", "can_wait"];

/** Rótulo da equipe (curto) e o do cliente (sem alarme: informa, não assusta). */
export const urgencyInfo: Record<Urgency, { label: string; clientLabel: string; hint: string; className: string; dot: string }> = {
  now: {
    label: "Precisa agora",
    clientLabel: "Recomendamos fazer agora",
    hint: "Segurança ou pode estragar outra peça",
    className: "border-red-400/40 bg-red-400/10 text-red-300",
    dot: "bg-red-400",
  },
  soon: {
    label: "Em breve",
    clientLabel: "Vale fazer em breve",
    hint: "Nas próximas semanas ou na próxima revisão",
    className: "border-amber-400/40 bg-amber-400/10 text-amber-300",
    dot: "bg-amber-400",
  },
  can_wait: {
    label: "Pode esperar",
    clientLabel: "Pode esperar, só para você saber",
    hint: "Não tem pressa, mas é bom acompanhar",
    className: "border-emerald-400/40 bg-emerald-400/10 text-emerald-300",
    dot: "bg-emerald-400",
  },
};

export const statusInfo: Record<RecStatus, { label: string; tone: "ok" | "alert" | "neutral" | "danger" }> = {
  draft: { label: "Esperando o escritório", tone: "neutral" },
  offered: { label: "Com o cliente", tone: "alert" },
  approved: { label: "Cliente aprovou", tone: "ok" },
  declined: { label: "Ficou pra depois", tone: "neutral" },
  withdrawn: { label: "Tirado da oferta", tone: "neutral" },
};

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** O que falta para o escritório liberar (espelha o backend). null = pode liberar. */
export function offerMissing(price: number | null, clientText: string): string | null {
  if (price === null) return "Falta o preço";
  if (!clientText.trim()) return "Falta explicar em palavras simples";
  return null;
}

/**
 * Texto inicial do escritório para o cliente: parte da nota do mecânico, que costuma ser técnica.
 * O escritório revisa antes de liberar.
 */
export function suggestClientText(rec: Pick<Recommendation, "title" | "mechanic_note" | "client_text">): string {
  if (rec.client_text?.trim()) return rec.client_text;
  const note = rec.mechanic_note?.trim();
  return note ? `${rec.title}: ${note}` : rec.title;
}

/** Contadores para a equipe ver o que está parado em quem. */
export function teamSummary(items: Pick<Recommendation, "status">[]) {
  const count = (s: RecStatus) => items.filter((i) => i.status === s).length;
  return {
    waitingOffice: count("draft"),
    withClient: count("offered"),
    approved: count("approved"),
    declined: count("declined"),
  };
}

function firstName(name?: string | null): string {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
}

/**
 * Mensagem do WhatsApp para o cliente ver o relatório de cuidado. Tom de cuidado, sem pressão:
 * conta o que foi conferido e deixa claro que ele escolhe.
 */
export function whatsappCareUrl({
  phone,
  clientName,
  carName,
  link,
  count,
}: {
  phone: string | null | undefined;
  clientName: string | null | undefined;
  carName: string;
  link: string;
  count: number;
}): string {
  const name = firstName(clientName);
  const car = carName && !/sem modelo/i.test(carName) ? `seu ${carName}` : "seu veículo";
  const items = count === 1 ? "1 ponto" : `${count} pontos`;
  const text =
    `${name ? `Olá, ${name}!` : "Olá!"} Enquanto cuidávamos do ${car}, nosso mecânico conferiu e anotou ${items} que vale a pena você conhecer, com foto e preço. ` +
    `Você escolhe com calma o que quer fazer agora e o que fica pra depois: ${link}`;
  const digits = (phone ?? "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
