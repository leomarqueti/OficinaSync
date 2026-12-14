import { describe, expect, it } from 'vitest';
import {
  AREA_STEPS,
  emptyFinishState,
  exitChecklistSummary,
  FINISH_STEPS,
  finishMissing,
  loadFinishDraft,
  saveFinishDraft,
  submitFinish,
  type FinishProgress,
  type FinishState,
} from '../../frontend/oficinasync-web/src/lib/finishFlow';

const allPhotos = { front: true, rear: true, left: true, right: true };
// espelho do backend (exit-checklist.ts): ordem das áreas e dos itens
const AREAS = ['interior_front', 'interior_rear', 'engine', 'trunk', 'dashboard', 'closing'];
const AREAS_WITH_PHOTO = AREAS.filter((a) => a !== 'closing');
const allAreaPhotos = Object.fromEntries(AREAS_WITH_PHOTO.map((a) => [a, true]));
const ALL_ITEMS = [
  'interior_front_clear', 'covers_removed',
  'interior_rear_clear',
  'engine_clear', 'connectors', 'caps', 'fender_cover_removed',
  'trunk_clear', 'trunk_kit',
  'engine_running',
  'closed',
];

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => void data.delete(k),
    setItem: (k, v) => void data.set(k, String(v)),
  };
}

describe('o que falta em cada tela da finalização', () => {
  it('veredito é obrigatório (um toque)', () => {
    expect(finishMissing('verdict', emptyFinishState())).toEqual(['como terminou']);
    expect(finishMissing('verdict', { ...emptyFinishState(), verdict: 'resolved' })).toEqual([]);
  });

  it('causa e "como saiu" podem ficar em branco', () => {
    expect(finishMissing('cause', emptyFinishState())).toEqual([]);
    expect(finishMissing('conclusion', emptyFinishState())).toEqual([]);
  });

  it('as 4 fotos de saída são obrigatórias e diz qual falta', () => {
    const s = { ...emptyFinishState(), photos: { ...allPhotos, left: false } };
    expect(finishMissing('photos', s)).toEqual(['foto do lado esquerdo']);
    expect(finishMissing('photos', { ...emptyFinishState(), photos: allPhotos })).toEqual([]);
  });
});

describe('checklist de saída: uma área por tela (obrigatório)', () => {
  it('as áreas vêm depois do texto e antes das fotos de fora, na ordem do carro', () => {
    expect(AREA_STEPS).toEqual(AREAS.map((a) => `area:${a}`));
    expect(FINISH_STEPS).toEqual(['verdict', 'cause', 'conclusion', ...AREA_STEPS, 'photos', 'review']);
  });

  it('cada área pede só a própria foto e os próprios itens', () => {
    expect(finishMissing('area:interior_front', emptyFinishState())).toEqual([
      'foto do interior da frente',
      'nada esquecido na frente',
      'capas retiradas',
    ]);
    expect(finishMissing('area:engine', emptyFinishState())).toEqual([
      'foto do motor',
      'nada solto no cofre',
      'conectores',
      'tampas',
      'protetor de paralama',
    ]);
  });

  it('a última área (tudo fechado) não tem foto, só o item', () => {
    expect(finishMissing('area:closing', emptyFinishState())).toEqual(['capô e portas fechados']);
  });

  it('foto tirada e itens marcados: libera a área, e um item sem marcar trava dizendo qual', () => {
    const s = { ...emptyFinishState(), areaPhotos: allAreaPhotos, checked: ALL_ITEMS };
    for (const step of AREA_STEPS) expect(finishMissing(step, s)).toEqual([]);
    expect(finishMissing('area:engine', { ...s, checked: ALL_ITEMS.filter((k) => k !== 'caps') })).toEqual(['tampas']);
    expect(finishMissing('area:trunk', { ...s, areaPhotos: { ...allAreaPhotos, trunk: false } })).toEqual(['foto do porta-malas']);
  });

  it('resumo da revisão conta áreas completas e itens', () => {
    expect(exitChecklistSummary(emptyFinishState())).toEqual({ areasDone: 0, areasTotal: 6, itemsDone: 0, itemsTotal: 11 });
    const s = { ...emptyFinishState(), areaPhotos: allAreaPhotos, checked: ALL_ITEMS.filter((k) => k !== 'closed') };
    expect(exitChecklistSummary(s)).toEqual({ areasDone: 5, areasTotal: 6, itemsDone: 10, itemsTotal: 11 });
  });

  it('itens marcados voltam do rascunho; rascunho antigo (sem checklist) não quebra', () => {
    const storage = memoryStorage();
    saveFinishDraft(storage, 7, { state: { ...emptyFinishState(), checked: ['engine_clear'] }, step: 'area:engine' });
    const draft = loadFinishDraft(storage, 7);
    expect(draft?.state.checked).toEqual(['engine_clear']);
    expect(draft?.step).toBe('area:engine');
    storage.setItem('oficinasync_finish_draft_8', JSON.stringify({ state: { verdict: 'resolved' }, step: 'photos', savedAt: Date.now() }));
    expect(loadFinishDraft(storage, 8)?.state.checked).toEqual([]);
    // rascunho da versão anterior parado numa tela que não existe mais: recomeça
    storage.setItem('oficinasync_finish_draft_9', JSON.stringify({ state: {}, step: 'checklist', savedAt: Date.now() }));
    expect(loadFinishDraft(storage, 9)).toBeNull();
  });
});

describe('rascunho da finalização (texto não se perde)', () => {
  it('guarda e devolve o que foi escrito e a tela, por OS', () => {
    const storage = memoryStorage();
    const state: FinishState = { ...emptyFinishState(), verdict: 'partial', rootCause: 'bico sujo', conclusion: 'motor ok', photos: { ...allPhotos, rear: false } };
    saveFinishDraft(storage, 42, { state, step: 'conclusion' });
    const draft = loadFinishDraft(storage, 42);
    expect(draft?.step).toBe('conclusion');
    expect(draft?.state).toMatchObject({ verdict: 'partial', rootCause: 'bico sujo', conclusion: 'motor ok' });
    expect(loadFinishDraft(storage, 43)).toBeNull();
  });

  it('rascunho velho (mais de 7 dias) é ignorado', () => {
    const storage = memoryStorage();
    const old = Date.now() - 8 * 24 * 3600 * 1000;
    saveFinishDraft(storage, 42, { state: emptyFinishState(), step: 'cause' }, old);
    expect(loadFinishDraft(storage, 42)).toBeNull();
  });

  it('rascunho corrompido não quebra a tela', () => {
    const storage = memoryStorage();
    storage.setItem('oficinasync_finish_draft_42', '{quebrado');
    expect(loadFinishDraft(storage, 42)).toBeNull();
  });
});

describe('envio da finalização', () => {
  const photo = (n: string) => new File(['x'], `${n}.jpg`, { type: 'image/jpeg' });
  const files = {
    photos: { front: photo('f'), rear: photo('r'), left: photo('l'), right: photo('d') },
    extraPhotos: [photo('e')],
    areaPhotos: Object.fromEntries(AREAS_WITH_PHOTO.map((a) => [a, photo(a)])),
  };
  const state: FinishState = {
    verdict: 'resolved',
    rootCause: ' vela gasta ',
    conclusion: ' motor redondo ',
    photos: allPhotos,
    extraPhotos: 1,
    areaPhotos: allAreaPhotos,
    // fora de ordem de propósito: vai pro servidor na ordem da lista
    checked: [...ALL_ITEMS].reverse(),
  };
  const CHECKLIST_JSON = `"exit_checklist":{"checked":${JSON.stringify(ALL_ITEMS)}}`;

  function fakeDeps(failOn?: string) {
    const calls: string[] = [];
    let failed = false;
    return {
      calls,
      deps: {
        json: async (method: string, path: string, body?: unknown) => {
          calls.push(`${method} ${path} ${body ? JSON.stringify(body) : ''}`.trim());
          // etapa final = 9, etapa interna do checklist = 11
          if (path === '/sections') return { section_id: (body as { type: string }).type === 'exit_check' ? 11 : 9 };
          return {};
        },
        upload: async (_file: File, label: string, sectionId: number) => {
          if (label === failOn && !failed) {
            failed = true;
            throw new Error('caiu a internet');
          }
          calls.push(`UPLOAD ${sectionId} ${label}`);
        },
      },
    };
  }

  it('sem etapa final: cria com o texto de como saiu, sobe as fotos em fila, publica e finaliza', async () => {
    const { calls, deps } = fakeDeps();
    const progress: FinishProgress = { uploaded: [] };
    await submitFinish(42, null, null, state, files, progress, deps);
    expect(calls).toEqual([
      'POST /sections {"service_order_id":42,"type":"final","notes":"motor redondo"}',
      'UPLOAD 9 Frente na saída',
      'UPLOAD 9 Traseira na saída',
      'UPLOAD 9 Lado esquerdo na saída',
      'UPLOAD 9 Lado direito na saída',
      'UPLOAD 9 Detalhe na saída 1',
      'PATCH /sections/9/publish',
      // checklist: etapa interna, fotos das áreas nela, e NUNCA publicada
      'POST /sections {"service_order_id":42,"type":"exit_check","notes":"Checklist de saída (interno da oficina)."}',
      'UPLOAD 11 Interior da frente na saída',
      'UPLOAD 11 Interior de trás na saída',
      'UPLOAD 11 Motor na saída',
      'UPLOAD 11 Porta-malas na saída',
      'UPLOAD 11 Painel ligado na saída',
      `PATCH /service_orders/42/finish {"root_cause":"vela gasta","conclusion":"motor redondo","final_verdict":"resolved",${CHECKLIST_JSON}}`,
    ]);
  });

  it('etapas já existentes: só sobe as fotos nelas e finaliza, sem publicar o checklist', async () => {
    const { calls, deps } = fakeDeps();
    await submitFinish(42, { section_id: 5, status: 'published' }, { section_id: 6 }, state, files, { uploaded: [] }, deps);
    expect(calls.filter((c) => c.startsWith('POST') || c.includes('publish'))).toEqual([]);
    expect(calls[0]).toBe('UPLOAD 5 Frente na saída');
    expect(calls).toContain('UPLOAD 6 Motor na saída');
    expect(calls.filter((c) => c.startsWith('UPLOAD 5'))).toHaveLength(5);
    expect(calls.at(-1)).toMatch(/^PATCH \/service_orders\/42\/finish/);
  });

  it('caiu no meio: tocar de novo continua de onde parou, sem foto repetida', async () => {
    const { calls, deps } = fakeDeps('Lado esquerdo na saída');
    const progress: FinishProgress = { uploaded: [] };
    await expect(submitFinish(42, null, null, state, files, progress, deps)).rejects.toThrow('caiu a internet');
    await submitFinish(42, null, null, state, files, progress, deps);
    expect(calls.filter((c) => c.startsWith('POST /sections'))).toHaveLength(2); // final + checklist, uma vez cada
    expect(calls.filter((c) => c === 'UPLOAD 9 Frente na saída')).toHaveLength(1);
    expect(calls.filter((c) => c === 'UPLOAD 9 Lado esquerdo na saída')).toHaveLength(1);
    expect(calls.filter((c) => c.includes('/finish'))).toHaveLength(1);
  });

  it('textos em branco não vão (o backend guarda null, não string vazia)', async () => {
    const { calls, deps } = fakeDeps();
    await submitFinish(42, { section_id: 5, status: 'published' }, { section_id: 6 }, { ...state, rootCause: '  ', conclusion: '' }, files, { uploaded: [] }, deps);
    expect(calls.at(-1)).toBe(`PATCH /service_orders/42/finish {"final_verdict":"resolved",${CHECKLIST_JSON}}`);
  });

  it('caiu durante as fotos do checklist: não cria outra etapa interna nem repete foto', async () => {
    const { calls, deps } = fakeDeps('Motor na saída');
    const progress: FinishProgress = { uploaded: [] };
    await expect(submitFinish(42, null, null, state, files, progress, deps)).rejects.toThrow('caiu a internet');
    await submitFinish(42, null, null, state, files, progress, deps);
    expect(calls.filter((c) => c.includes('"type":"exit_check"'))).toHaveLength(1);
    expect(calls.filter((c) => c === 'UPLOAD 11 Interior da frente na saída')).toHaveLength(1);
    expect(calls.filter((c) => c === 'UPLOAD 11 Motor na saída')).toHaveLength(1);
    expect(calls.filter((c) => c.includes('/sections/11/publish'))).toHaveLength(0);
  });
});
