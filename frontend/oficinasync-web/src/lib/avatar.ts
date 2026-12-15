/** "Antônio Carlos da Silva" → "AS" · "joão" → "J" · "" → "?" */
export function initials(name: string | null | undefined): string {
  const words = (name ?? "")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(da|de|do|das|dos|e)$/i.test(w));
  if (words.length === 0) return "?";
  const first = words[0][0];
  const last = words.length > 1 ? words[words.length - 1][0] : "";
  return (first + last).toUpperCase();
}

/** Cores das iniciais — cada pessoa cai sempre na mesma, pra o escritório reconhecer de longe. */
export const AVATAR_TONES = [
  "bg-lime-400/20 text-lime-300",
  "bg-sky-400/20 text-sky-300",
  "bg-amber-400/20 text-amber-300",
  "bg-rose-400/20 text-rose-300",
  "bg-violet-400/20 text-violet-300",
  "bg-teal-400/20 text-teal-300",
] as const;

export function avatarTone(seed: string | number): (typeof AVATAR_TONES)[number] {
  const text = String(seed);
  let hash = 0;
  for (let i = 0; i < text.length; i++) hash = (hash * 31 + text.charCodeAt(i)) >>> 0;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

/** Quantos rostos cabem antes de virar "+N". */
export function splitFaces<T>(faces: T[], max: number): { shown: T[]; hidden: number } {
  if (faces.length <= max) return { shown: faces, hidden: 0 };
  return { shown: faces.slice(0, max - 1), hidden: faces.length - (max - 1) };
}

/** Lado máximo da foto do rosto: aparece pequena, então não precisa de mais. */
export const AVATAR_MAX_SIDE = 512;
