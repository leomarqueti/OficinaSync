import { SectionType } from '../sections/typeSection.enum';

/**
 * Checklist de saída — obrigatório pra finalizar a OS (pedido do Leonardo, 2026-12-14):
 * evitar ferramenta esquecida, peça solta ou tampa fora do lugar no carro do cliente.
 *
 * Feito por ÁREA, uma por tela no celular ("verifique o interior da frente… tire a foto… próxima"):
 * cada área tem a orientação, os itens a confirmar e (quase sempre) uma foto obrigatória.
 *
 * Espelho no frontend: `frontend/oficinasync-web/src/lib/exitChecklist.ts`. Mudou aqui, muda lá.
 */
export const EXIT_AREAS = [
  {
    key: 'interior_front',
    photo: 'Interior da frente na saída',
    items: [
      { key: 'interior_front_clear', label: 'Nenhuma ferramenta, peça ou item esquecido na frente (painel, bancos, assoalho, pedais)' },
      { key: 'covers_removed', label: 'Capas de banco e volante e tapete de proteção retirados' },
    ],
  },
  {
    key: 'interior_rear',
    photo: 'Interior de trás na saída',
    items: [
      { key: 'interior_rear_clear', label: 'Nenhuma ferramenta, peça ou item esquecido atrás (bancos e assoalho)' },
    ],
  },
  {
    key: 'engine',
    photo: 'Motor na saída',
    items: [
      { key: 'engine_clear', label: 'Nenhuma ferramenta, pano, parafuso ou abraçadeira solta no cofre' },
      { key: 'connectors', label: 'Conectores e chicotes encaixados e presos' },
      { key: 'caps', label: 'Tampas no lugar (óleo, radiador, freio, bateria)' },
      { key: 'fender_cover_removed', label: 'Protetor de paralama retirado' },
    ],
  },
  {
    key: 'trunk',
    photo: 'Porta-malas na saída',
    items: [
      { key: 'trunk_clear', label: 'Nenhuma ferramenta ou peça esquecida no porta-malas' },
      { key: 'trunk_kit', label: 'Estepe, macaco e chave de roda no lugar' },
    ],
  },
  {
    key: 'dashboard',
    photo: 'Painel ligado na saída',
    items: [
      { key: 'engine_running', label: 'Motor ligado, funcionando, e painel conferido (luzes de alerta)' },
    ],
  },
  {
    key: 'closing',
    photo: null,
    items: [
      { key: 'closed', label: 'Capô, portas e porta-malas bem fechados' },
    ],
  },
] as const;

export type ExitAreaKey = (typeof EXIT_AREAS)[number]['key'];
export type ExitChecklistKey =
  (typeof EXIT_AREAS)[number]['items'][number]['key'];

export const EXIT_CHECKLIST_ITEMS: { key: ExitChecklistKey; label: string }[] =
  EXIT_AREAS.flatMap((a) => a.items.map((i) => ({ key: i.key, label: i.label })));

export const EXIT_CHECKLIST_KEYS: ExitChecklistKey[] = EXIT_CHECKLIST_ITEMS.map(
  (i) => i.key,
);

/**
 * Fotos obrigatórias, reconhecidas pelo `label` da mídia (o mesmo texto do upload no frontend):
 * - frente e traseira por fora ficam na etapa `final` (vão pro cliente, como sempre foi;
 *   os lados continuam pedidos na tela, mas não travam o servidor);
 * - a foto de cada área do checklist fica na etapa `exit_check`, que é SÓ da equipe
 *   (pedido do Leonardo: "não precisa ir para o cliente, fica só de segurança interna").
 */
export const REQUIRED_FINAL_PHOTOS: string[] = [
  'Frente na saída',
  'Traseira na saída',
];
export const REQUIRED_AREA_PHOTOS: string[] = EXIT_AREAS.flatMap((a) =>
  a.photo ? [a.photo] : [],
);
export const REQUIRED_EXIT_PHOTOS: string[] = [
  ...REQUIRED_FINAL_PHOTOS,
  ...REQUIRED_AREA_PHOTOS,
];

/** O que fica gravado na OS quando ela é finalizada. */
export type ExitChecklistRecord = {
  checked: ExitChecklistKey[];
  completed_at: string;
  completed_by: { user_id: number; name: string | null };
};

type SectionLike = {
  type: string;
  medias?: { type: string; label: string | null }[] | null;
};

export type ExitChecklistMissing = { photos: string[]; items: string[] };

/** Lista o que falta (fotos e itens, pelo texto que o mecânico vê). Vazio nos dois = pode finalizar. */
export function missingExitChecklist(
  sections: SectionLike[] | null | undefined,
  checked: string[] | null | undefined,
): ExitChecklistMissing {
  const photoLabels = (type: SectionType) =>
    new Set(
      (sections ?? [])
        .filter((s) => s.type === (type as string))
        .flatMap((s) => s.medias ?? [])
        .filter((m) => m.type === 'photo' && m.label)
        .map((m) => (m.label as string).trim()),
    );
  const inFinal = photoLabels(SectionType.FINAL);
  const inExitCheck = photoLabels(SectionType.EXIT_CHECK);
  const done = new Set(checked ?? []);

  return {
    photos: [
      ...REQUIRED_FINAL_PHOTOS.filter((l) => !inFinal.has(l)),
      ...REQUIRED_AREA_PHOTOS.filter((l) => !inExitCheck.has(l)),
    ],
    items: EXIT_CHECKLIST_ITEMS.filter((i) => !done.has(i.key)).map(
      (i) => i.label,
    ),
  };
}

export const isExitChecklistDone = (m: ExitChecklistMissing) =>
  m.photos.length === 0 && m.items.length === 0;
