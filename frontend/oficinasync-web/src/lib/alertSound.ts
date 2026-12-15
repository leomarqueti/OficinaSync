import type { AlertKind } from "./chat";

/**
 * Som do chat, gerado na hora (sem arquivo de áudio): bipes fortes de onda quadrada,
 * no volume máximo, pensados para furar o barulho da oficina. O navegador só deixa tocar
 * depois do primeiro toque na tela, por isso `unlockAudio` roda no primeiro toque.
 */

const SOUND_KEY = "oficinasync_chat_sound";

type Ctx = AudioContext;
let ctx: Ctx | null = null;

function getCtx(): Ctx | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  return ctx;
}

/** Libera o som (precisa de um toque da pessoa). Pode chamar quantas vezes quiser. */
export function unlockAudio(): void {
  const c = getCtx();
  if (c && c.state === "suspended") void c.resume().catch(() => undefined);
}

export function soundEnabled(): boolean {
  try {
    return localStorage.getItem(SOUND_KEY) !== "off";
  } catch {
    return true;
  }
}

export function setSoundEnabled(on: boolean): void {
  try {
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
  } catch {
    // sem storage: vale até recarregar
  }
}

/** Tom de onda quadrada com ataque e queda rápidos (soa como bipe de alarme). */
function tone(c: Ctx, out: AudioNode, start: number, freq: number, dur: number, endFreq?: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "square";
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.linearRampToValueAtTime(endFreq, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(1, start + 0.01);
  gain.gain.setValueAtTime(1, start + dur - 0.03);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** Sequência de notas (em segundos a partir de agora) para cada tipo de aviso. */
export function patternFor(kind: AlertKind): { at: number; freq: number; dur: number; endFreq?: number }[] {
  if (kind === "soft") return [{ at: 0, freq: 1320, dur: 0.09 }];
  if (kind === "message") {
    // "ti-ti-tiii" duas vezes: dá pra ouvir de longe
    const once = (t: number) => [
      { at: t, freq: 1568, dur: 0.12 },
      { at: t + 0.16, freq: 1568, dur: 0.12 },
      { at: t + 0.32, freq: 2093, dur: 0.3 },
    ];
    return [...once(0), ...once(0.8)];
  }
  if (kind === "urgent") {
    // sirene sobe e desce por uns 4 segundos
    const notes = [];
    for (let i = 0; i < 6; i += 1) {
      notes.push({ at: i * 0.7, freq: 700, dur: 0.35, endFreq: 1700 });
      notes.push({ at: i * 0.7 + 0.35, freq: 1700, dur: 0.35, endFreq: 700 });
    }
    return notes;
  }
  return [];
}

export function vibrationFor(kind: AlertKind): number[] {
  if (kind === "urgent") return [600, 200, 600, 200, 600, 200, 900];
  if (kind === "message") return [300, 120, 300, 120, 500];
  if (kind === "soft") return [40];
  return [];
}

/** Toca o aviso e vibra (onde der). Nunca lança erro. */
export function playAlert(kind: AlertKind): void {
  if (kind === "none") return;
  try {
    navigator.vibrate?.(vibrationFor(kind));
  } catch {
    // alguns navegadores recusam vibrar sem toque recente
  }
  if (!soundEnabled()) return;
  const c = getCtx();
  if (!c) return;
  try {
    if (c.state === "suspended") void c.resume();
    // compressor no fim: deixa o bipe "cheio" sem estourar a caixinha do celular
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 12;
    comp.connect(c.destination);
    const now = c.currentTime + 0.02;
    for (const n of patternFor(kind)) tone(c, comp, now + n.at, n.freq, n.dur, n.endFreq);
  } catch {
    // sem áudio neste aparelho
  }
}
