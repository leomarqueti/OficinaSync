// Finalização da OS no mesmo padrão da abertura guiada: uma pergunta por tela, texto guardado
// como rascunho (não se perde se o app fechar) e envio em fila que continua de onde parou.
import { PHOTO_LABELS, PHOTO_SIDES, type PhotoSide } from "./guidedOpen";
import { EXIT_AREAS, EXIT_AREAS_WITH_PHOTO, EXIT_CHECK_SECTION, EXIT_CHECKLIST_KEYS, type ExitArea } from "./exitChecklist";

export type FinishVerdict = "resolved" | "partial" | "not_resolved";
/** `area:<chave>` = uma tela do checklist de saída (uma área do carro por tela). */
export type AreaStep = `area:${string}`;
export type FinishStep = "verdict" | "cause" | "conclusion" | AreaStep | "photos" | "review";
export const AREA_STEPS: AreaStep[] = EXIT_AREAS.map((a) => `area:${a.key}` as AreaStep);
export const FINISH_STEPS: FinishStep[] = ["verdict", "cause", "conclusion", ...AREA_STEPS, "photos", "review"];

export const isAreaStep = (step: FinishStep): step is AreaStep => step.startsWith("area:");
export const areaOfStep = (step: FinishStep): ExitArea | null =>
  isAreaStep(step) ? (EXIT_AREAS.find((a) => `area:${a.key}` === step) ?? null) : null;

export type FinishState = {
  verdict: FinishVerdict | null;
  rootCause: string;
  conclusion: string;
  photos: Record<PhotoSide, boolean>;
  extraPhotos: number;
  /** Checklist de saída (só da equipe): foto tirada por área e itens conferidos. */
  areaPhotos: Record<string, boolean>;
  checked: string[];
};

export const emptyFinishState = (): FinishState => ({
  verdict: null,
  rootCause: "",
  conclusion: "",
  photos: { front: false, rear: false, left: false, right: false },
  extraPhotos: 0,
  areaPhotos: {},
  checked: [],
});

export const VERDICT_LABELS: Record<FinishVerdict, string> = {
  resolved: "Resolvido",
  partial: "Resolvido em parte",
  not_resolved: "Não resolvido",
};

/** O que falta pra seguir desta tela (vira o aviso embaixo do botão). */
export function finishMissing(step: FinishStep, state: FinishState): string[] {
  if (step === "verdict") return state.verdict ? [] : ["como terminou"];
  if (step === "photos") return PHOTO_SIDES.filter((s) => !state.photos[s]).map((s) => `foto ${PHOTO_LABELS[s]}`);
  const area = areaOfStep(step);
  if (area) {
    return [
      ...(area.photo && !state.areaPhotos[area.key] ? [area.photoName] : []),
      ...area.items.filter((i) => !state.checked.includes(i.key)).map((i) => i.short),
    ];
  }
  return [];
}

/** Resumo pra tela de revisão: quantas áreas e itens estão completos. */
export function exitChecklistSummary(state: FinishState) {
  const areasDone = EXIT_AREAS.filter((a) => finishMissing(`area:${a.key}`, state).length === 0).length;
  const itemsDone = EXIT_CHECKLIST_KEYS.filter((k) => state.checked.includes(k)).length;
  return { areasDone, areasTotal: EXIT_AREAS.length, itemsDone, itemsTotal: EXIT_CHECKLIST_KEYS.length };
}

/* ------------------------- rascunho ------------------------- */

const DRAFT_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const draftKey = (orderId: number) => `oficinasync_finish_draft_${orderId}`;

export type FinishDraft = { state: FinishState; step: FinishStep };

export function saveFinishDraft(storage: Storage, orderId: number, draft: FinishDraft, now = Date.now()) {
  try {
    storage.setItem(draftKey(orderId), JSON.stringify({ ...draft, savedAt: now }));
  } catch {
    // sem espaço / bloqueado: segue sem rascunho
  }
}

export function loadFinishDraft(storage: Storage, orderId: number, now = Date.now()): FinishDraft | null {
  try {
    const raw = storage.getItem(draftKey(orderId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as FinishDraft & { savedAt?: number };
    if (!parsed.savedAt || now - parsed.savedAt > DRAFT_MAX_AGE_MS) return null;
    if (!FINISH_STEPS.includes(parsed.step)) return null;
    return { state: { ...emptyFinishState(), ...parsed.state }, step: parsed.step };
  } catch {
    return null;
  }
}

export function clearFinishDraft(storage: Storage, orderId: number) {
  try {
    storage.removeItem(draftKey(orderId));
  } catch {
    // nada
  }
}

/* ------------------------- envio ------------------------- */

export const EXIT_PHOTO_LABELS: Record<PhotoSide, string> = {
  front: "Frente na saída",
  rear: "Traseira na saída",
  left: "Lado esquerdo na saída",
  right: "Lado direito na saída",
};

export type FinishFiles = {
  photos: Record<PhotoSide, File | null>;
  extraPhotos: File[];
  /** Foto de cada área do checklist de saída, pela chave da área. */
  areaPhotos: Record<string, File | null>;
};
export type FinishProgress = {
  finalSectionId?: number;
  published?: boolean;
  /** Etapa interna do checklist de saída — nunca é publicada. */
  exitSectionId?: number;
  uploaded: string[];
};
export type FinishDeps = {
  json: (method: "POST" | "PATCH", path: string, body?: unknown) => Promise<Record<string, unknown>>;
  upload: (file: File, label: string, sectionId: number) => Promise<void>;
};

/**
 * Etapa final (usa a que existe ou cria) → fotos de saída UMA POR VEZ (o servidor aceita 4 envios
 * simultâneos no total) → publica → etapa interna do checklist (usa a que existe ou cria) → fotos das
 * áreas, SEM publicar (é só da equipe) → finaliza. `progress` lembra o que já foi feito: se cair no
 * meio, chamar de novo continua dali sem repetir nada.
 */
export async function submitFinish(
  orderId: number,
  finalSection: { section_id: number; status: string } | null,
  exitSection: { section_id: number } | null,
  state: FinishState,
  files: FinishFiles,
  progress: FinishProgress,
  deps: FinishDeps,
): Promise<void> {
  const conclusion = state.conclusion.trim();
  const rootCause = state.rootCause.trim();

  if (!progress.finalSectionId) {
    if (finalSection) {
      progress.finalSectionId = finalSection.section_id;
      progress.published = finalSection.status === "published";
    } else {
      const created = await deps.json("POST", "/sections", {
        service_order_id: orderId,
        type: "final",
        notes: conclusion || "Registro final da entrega do veículo.",
      });
      progress.finalSectionId = created.section_id as number;
    }
  }
  const sectionId = progress.finalSectionId;

  const uploadOnce = async (file: File | null, label: string) => {
    if (!file || progress.uploaded.includes(label)) return;
    await deps.upload(file, label, sectionId);
    progress.uploaded.push(label);
  };
  for (const side of PHOTO_SIDES) await uploadOnce(files.photos[side], EXIT_PHOTO_LABELS[side]);
  for (const [i, file] of files.extraPhotos.entries()) await uploadOnce(file, `Detalhe na saída ${i + 1}`);

  if (!progress.published) {
    await deps.json("PATCH", `/sections/${sectionId}/publish`);
    progress.published = true;
  }

  // checklist de saída: etapa interna, nunca publicada (não vai pro cliente nem pro laudo)
  if (!progress.exitSectionId) {
    if (exitSection) {
      progress.exitSectionId = exitSection.section_id;
    } else {
      const created = await deps.json("POST", "/sections", {
        service_order_id: orderId,
        type: EXIT_CHECK_SECTION,
        notes: "Checklist de saída (interno da oficina).",
      });
      progress.exitSectionId = created.section_id as number;
    }
  }
  const exitSectionId = progress.exitSectionId;
  for (const area of EXIT_AREAS_WITH_PHOTO) {
    const file = files.areaPhotos[area.key];
    const label = area.photo as string;
    if (!file || progress.uploaded.includes(label)) continue;
    await deps.upload(file, label, exitSectionId);
    progress.uploaded.push(label);
  }

  await deps.json("PATCH", `/service_orders/${orderId}/finish`, {
    ...(rootCause ? { root_cause: rootCause } : {}),
    ...(conclusion ? { conclusion } : {}),
    ...(state.verdict ? { final_verdict: state.verdict } : {}),
    // o servidor confere de novo: sem as fotos e todos os itens, devolve 409
    exit_checklist: { checked: EXIT_CHECKLIST_KEYS.filter((k) => state.checked.includes(k)) },
  });
}
