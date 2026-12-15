/** Chat interno da oficina: tipos e regras puras (testadas em ui-tests/unit/chat.test.ts). */

export type ChatRole = "owner" | "mechanic" | "receptionist";

export type ChatPerson = { user_id: number; name: string; role: ChatRole };

export type ConversationSummary = {
  /** null = conversa particular que ainda não teve mensagem. */
  conversation_id: number | null;
  kind: "group" | "direct";
  title: string;
  other_user: ChatPerson | null;
  members_count: number | null;
  last_message: {
    preview: string;
    at: string;
    sender_id: number;
    sender_name: string;
    urgent: boolean;
  } | null;
  unread: number;
  urgent_unread: boolean;
};

export type ChatMessage = {
  message_id: number;
  conversation_id: number;
  sender: { user_id: number; name: string };
  body: string | null;
  urgent: boolean;
  photo_url: string | null;
  created_at: string;
};

export type ConversationHeader = {
  conversation_id: number;
  kind: "group" | "direct";
  title: string;
  other_user: ChatPerson | null;
  other_active: boolean;
  members: ChatPerson[] | null;
};

export type HistoryPage = { messages: ChatMessage[]; has_more: boolean; last_read_message_id: number };

export type UnreadSummary = {
  total: number;
  urgent: boolean;
  conversations: { conversation_id: number; unread: number; urgent: boolean }[];
};

export type SseEvent = { event: string; data: string };

/**
 * Lê um pedaço do fluxo ao vivo (Server-Sent Events). Devolve os eventos completos e o que
 * sobrou pela metade, para juntar com o próximo pedaço. Comentários (": ping") são ignorados.
 */
export function parseSse(buffer: string, chunk: string): { events: SseEvent[]; rest: string } {
  const text = (buffer + chunk).replace(/\r\n/g, "\n");
  const parts = text.split("\n\n");
  const rest = parts.pop() ?? "";
  const events: SseEvent[] = [];
  for (const part of parts) {
    let event = "message";
    const data: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith(":") || line === "") continue;
      const sep = line.indexOf(":");
      const field = sep === -1 ? line : line.slice(0, sep);
      const value = sep === -1 ? "" : line.slice(sep + 1).replace(/^ /, "");
      if (field === "event") event = value;
      else if (field === "data") data.push(value);
    }
    if (data.length > 0) events.push({ event, data: data.join("\n") });
  }
  return { events, rest };
}

/** Número do selinho: nada, 1..99 ou "99+". */
export function unreadLabel(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  return n > 99 ? "99+" : String(Math.floor(n));
}

const pad = (n: number) => String(n).padStart(2, "0");

function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Hora na lista e no balão: "agora", "14:05", "ontem" ou "12/03". */
export function formatChatTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const diff = now.getTime() - d.getTime();
  if (diff >= 0 && diff < 60_000) return "agora";
  if (sameDay(d, now)) return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "ontem";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`;
}

/** Hora exata dentro do balão. */
export function clockOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Separador de dia na conversa: "Hoje", "Ontem" ou "12/03/2026". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (sameDay(d, now)) return "Hoje";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Ontem";
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** Iniciais para a bolinha de quem fala ("João Pedro" → "JP"). */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const first = words[0][0] ?? "";
  const last = words.length > 1 ? (words[words.length - 1][0] ?? "") : (words[0][1] ?? "");
  return (first + last).toUpperCase();
}

/** Junta mensagens novas às que já estão na tela, sem repetir, em ordem de envio. */
export function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]): ChatMessage[] {
  const byId = new Map<number, ChatMessage>();
  for (const m of current) byId.set(m.message_id, m);
  for (const m of incoming) byId.set(m.message_id, m);
  return [...byId.values()].sort((a, b) => a.message_id - b.message_id);
}

export type AlertKind = "none" | "soft" | "message" | "urgent";

/**
 * Quanto barulho fazer quando chega mensagem:
 * - minha (de outro aparelho): nada;
 * - "chamar atenção": sempre o alarme forte;
 * - estou com essa conversa aberta na tela: um toque curto;
 * - qualquer outra: o aviso alto.
 */
export function alertFor(input: {
  message: Pick<ChatMessage, "conversation_id" | "urgent" | "sender">;
  meId: number | null;
  openConversationId: number | null;
  pageVisible: boolean;
}): AlertKind {
  if (input.meId !== null && input.message.sender.user_id === input.meId) return "none";
  if (input.message.urgent) return "urgent";
  if (input.pageVisible && input.openConversationId === input.message.conversation_id) return "soft";
  return "message";
}

/** Título da aba com o número de não lidas: "(3) OficinaSync". */
export function titleWithUnread(base: string, unread: number): string {
  const clean = base.replace(/^\(\d+\+?\)\s*/, "");
  const label = unreadLabel(unread);
  return label ? `(${label}) ${clean}` : clean;
}

/** Resumo da mensagem para o aviso. */
export function messagePreview(m: Pick<ChatMessage, "body" | "photo_url" | "urgent">): string {
  if (m.body) return m.body.length > 120 ? `${m.body.slice(0, 119)}…` : m.body;
  if (m.photo_url) return "📷 Foto";
  return m.urgent ? "🚨 Chamando atenção" : "";
}

/** Chave pública do servidor (base64url) no formato que o `pushManager.subscribe` pede. */
export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) out[i] = raw.charCodeAt(i);
  return out;
}

/** Espera antes de reconectar o ao vivo: 1s, 2s, 5s, 10s, 20s, depois 30s. */
export function reconnectDelay(attempt: number): number {
  const steps = [1000, 2000, 5000, 10_000, 20_000];
  return steps[attempt] ?? 30_000;
}

export const roleNames: Record<ChatRole, string> = {
  owner: "Dono",
  receptionist: "Escritório",
  mechanic: "Mecânico",
};
