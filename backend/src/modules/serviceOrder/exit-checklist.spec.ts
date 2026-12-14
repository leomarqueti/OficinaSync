import {
  EXIT_AREAS,
  EXIT_CHECKLIST_ITEMS,
  EXIT_CHECKLIST_KEYS,
  REQUIRED_AREA_PHOTOS,
  REQUIRED_EXIT_PHOTOS,
  REQUIRED_FINAL_PHOTOS,
  isExitChecklistDone,
  missingExitChecklist,
} from './exit-checklist';

const photo = (label: string | null) => ({ type: 'photo', label });
const section = (type: string, labels: (string | null)[]) => ({
  type,
  medias: labels.map(photo),
});
const complete = () => [
  section('final', [...REQUIRED_FINAL_PHOTOS, 'Lado esquerdo na saída']),
  section('exit_check', REQUIRED_AREA_PHOTOS),
];

describe('missingExitChecklist', () => {
  it('cada área tem orientação própria e chaves únicas', () => {
    expect(new Set(EXIT_CHECKLIST_KEYS).size).toBe(EXIT_CHECKLIST_KEYS.length);
    expect(new Set(EXIT_AREAS.map((a) => a.key)).size).toBe(EXIT_AREAS.length);
    expect(EXIT_AREAS.every((a) => a.items.length > 0)).toBe(true);
  });

  it('sem etapa nenhuma e sem itens → falta tudo', () => {
    const m = missingExitChecklist([], []);
    expect(m.photos).toEqual(REQUIRED_EXIT_PHOTOS);
    expect(m.items).toHaveLength(EXIT_CHECKLIST_ITEMS.length);
    expect(isExitChecklistDone(m)).toBe(false);
  });

  it('frente/traseira na final + áreas na exit_check + todos os itens → nada falta', () => {
    const m = missingExitChecklist(complete(), EXIT_CHECKLIST_KEYS);
    expect(m).toEqual({ photos: [], items: [] });
    expect(isExitChecklistDone(m)).toBe(true);
  });

  it('foto de área na etapa final (que o cliente vê) não conta', () => {
    const m = missingExitChecklist(
      [section('final', REQUIRED_EXIT_PHOTOS)],
      EXIT_CHECKLIST_KEYS,
    );
    expect(m.photos).toEqual(REQUIRED_AREA_PHOTOS);
  });

  it('vídeo com o nome da foto não conta como foto', () => {
    const sections = complete();
    sections[1].medias = sections[1].medias.map((m) =>
      m.label === 'Motor na saída' ? { ...m, type: 'video' } : m,
    );
    expect(missingExitChecklist(sections, EXIT_CHECKLIST_KEYS).photos).toEqual([
      'Motor na saída',
    ]);
  });

  it('item não marcado aparece pelo texto que o mecânico vê; chave desconhecida é ignorada', () => {
    const m = missingExitChecklist(complete(), [
      ...EXIT_CHECKLIST_KEYS.filter((k) => k !== 'trunk_clear'),
      'inventado',
    ]);
    expect(m.photos).toEqual([]);
    expect(m.items).toEqual([
      'Nenhuma ferramenta ou peça esquecida no porta-malas',
    ]);
  });
});
