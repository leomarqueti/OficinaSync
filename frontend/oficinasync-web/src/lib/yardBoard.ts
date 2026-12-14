import { API_URL } from "./api";

/** Painel do pátio (TV): tipos, cores e a conversa da TV com a API. Sem login nenhum. */

export type BoardStage = "waiting" | "diagnosis" | "repair" | "final_check" | "ready";

export type BoardFace = { user_id: number; name: string; avatar_url: string | null; lead: boolean };

export type BoardCard = {
  id: number;
  plate: string | null;
  brand: string | null;
  model: string | null;
  color: string | null;
  year: number | null;
  photo_url: string | null;
  stage: BoardStage;
  stage_label: string;
  entered_at: string;
  stage_since: string;
  team: BoardFace[];
};

export type BoardFeed =
  | { paired: false; expires_at: string | null }
  | {
      paired: true;
      workshop: { name: string };
      screen: { name: string };
      generated_at: string;
      refresh_seconds: number;
      cards: BoardCard[];
    };

/**
 * Cor de cada etapa — de longe, a cor diz tudo. Pronto é o verde-limão da marca.
 * `bar` = faixa/borda do cartão; `chip` = etiqueta; `dot` = bolinha da legenda.
 */
export const STAGE_STYLE: Record<BoardStage, { label: string; bar: string; chip: string; dot: string; ring: string }> = {
  waiting: {
    label: "Aguardando",
    bar: "bg-zinc-400",
    chip: "bg-zinc-400 text-zinc-950",
    dot: "bg-zinc-400",
    ring: "ring-zinc-400/40",
  },
  diagnosis: {
    label: "Em diagnóstico",
    bar: "bg-sky-400",
    chip: "bg-sky-400 text-sky-950",
    dot: "bg-sky-400",
    ring: "ring-sky-400/50",
  },
  repair: {
    label: "Em reparo",
    bar: "bg-amber-400",
    chip: "bg-amber-400 text-amber-950",
    dot: "bg-amber-400",
    ring: "ring-amber-400/50",
  },
  final_check: {
    label: "Teste final",
    bar: "bg-violet-400",
    chip: "bg-violet-400 text-violet-950",
    dot: "bg-violet-400",
    ring: "ring-violet-400/50",
  },
  ready: {
    label: "Pronto",
    bar: "bg-lime-400",
    chip: "bg-lime-400 text-lime-950",
    dot: "bg-lime-400",
    ring: "ring-lime-400/60",
  },
};

export const STAGE_ORDER: BoardStage[] = ["waiting", "diagnosis", "repair", "final_check", "ready"];

/** "há 5 min" · "há 2 h" · "há 1 dia" — conta curta pra ler de longe. */
export function elapsedLabel(since: string | Date, now: Date = new Date()): string {
  const ms = Math.max(0, now.getTime() - new Date(since).getTime());
  const min = Math.floor(ms / 60_000);
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? "há 1 dia" : `há ${d} dias`;
}

/** "Volkswagen Gol 2012" sem buracos quando falta dado (OS aberta rápida, só com placa). */
export function carTitle(card: Pick<BoardCard, "brand" | "model" | "year">): string {
  const text = [card.brand, card.model, card.year ?? undefined].filter(Boolean).join(" ");
  return text || "Veículo";
}

/** "Antônio Carlos" → "Antônio" — na TV vai só o primeiro nome. */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** "K7M4QX" → "K7M 4QX": mais fácil de ler e digitar. */
export const formatPairCode = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`;

/** Quantos cartões cabem na tela; o resto vai pra próxima página (troca sozinha). */
export function gridFor(width: number, height: number): { cols: number; rows: number } {
  const cols = width >= 1800 ? 4 : width >= 1250 ? 3 : width >= 760 ? 2 : 1;
  const usable = height - 150; // cabeçalho + legenda
  const rows = Math.max(1, Math.floor(usable / 360));
  return { cols, rows };
}

export function paginate<T>(items: T[], perPage: number): T[][] {
  if (items.length === 0) return [[]];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += perPage) pages.push(items.slice(i, i + perPage));
  return pages;
}

// ------------------------------------------------------------------
// Token da TV: fica só no navegador da TV (localStorage), nunca na URL.
// ------------------------------------------------------------------

const TOKEN_KEY = "oficinasync_board_token";

export const boardToken = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class BoardUnauthorized extends Error {}

export async function fetchFeed(token: string): Promise<BoardFeed> {
  const res = await fetch(`${API_URL}/yard-board/feed`, {
    headers: { "X-Board-Token": token },
    cache: "no-store",
  });
  if (res.status === 401) throw new BoardUnauthorized();
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as BoardFeed;
}

export async function startPairing(): Promise<{ token: string; code: string; expires_at: string }> {
  const res = await fetch(`${API_URL}/yard-board/pairing`, { method: "POST" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
