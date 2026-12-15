/** Regras puras do chat interno (testadas em chat-logic.spec.ts). */

export const GROUP_KEY = 'group';
export const MAX_BODY = 2000;

/** Chave única da conversa particular entre duas pessoas (a ordem não importa). */
export function directKey(a: number, b: number): string {
  const [lo, hi] = a < b ? [a, b] : [b, a];
  return `dm:${lo}:${hi}`;
}

/** Os dois ids de uma chave particular, ou null se não for particular. */
export function membersOfKey(key: string): [number, number] | null {
  const m = /^dm:(\d+):(\d+)$/.exec(key);
  return m ? [Number(m[1]), Number(m[2])] : null;
}

/** Formulário com foto manda tudo como texto: "true"/"1"/"on" contam como sim. */
export function parseFlag(value: unknown): boolean {
  if (value === true) return true;
  if (typeof value !== 'string') return false;
  return ['true', '1', 'on', 'sim'].includes(value.trim().toLowerCase());
}

/** Texto limpo (sem espaço sobrando) ou null se vazio. */
export function cleanBody(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = value.replace(/\r\n/g, '\n').trim();
  return text === '' ? null : text;
}

/** O que aparece no aviso e na lista de conversas. */
export function previewOf(
  body: string | null,
  hasPhoto: boolean,
  max = 120,
): string {
  if (body) {
    const oneLine = body.replace(/\s+/g, ' ');
    return oneLine.length > max ? `${oneLine.slice(0, max - 1)}…` : oneLine;
  }
  return hasPhoto ? '📷 Foto' : '';
}

/** Quantas mensagens buscar de uma vez (padrão 40, entre 1 e 100). */
export function clampLimit(value: string | number | undefined): number {
  const n = Number.parseInt(String(value ?? ''), 10);
  if (!Number.isFinite(n) || n < 1) return 40;
  return Math.min(n, 100);
}

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
  urgent: boolean;
};

/** Conteúdo do aviso que chega no celular com o app fechado. */
export function pushPayloadFor(input: {
  conversationId: number;
  isGroup: boolean;
  senderName: string;
  body: string | null;
  hasPhoto: boolean;
  urgent: boolean;
}): PushPayload {
  const text = previewOf(input.body, input.hasPhoto);
  return {
    title: input.isGroup
      ? `Oficina toda · ${input.senderName}`
      : input.senderName,
    body: input.urgent ? `🚨 CHAMANDO ATENÇÃO${text ? `: ${text}` : ''}` : text,
    url: `/conversas/${input.conversationId}`,
    tag: `chat-${input.conversationId}`,
    urgent: input.urgent,
  };
}
