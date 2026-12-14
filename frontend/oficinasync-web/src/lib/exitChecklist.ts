// Checklist de saída — obrigatório pra finalizar a OS (pedido do Leonardo, 2026-12-14): evitar
// ferramenta esquecida, peça solta ou tampa fora do lugar no carro do cliente.
// Feito por ÁREA, uma por tela: a orientação ("verifique o interior da frente…"), a foto da área e
// os itens a confirmar. É SÓ da equipe: as fotos vão pra etapa interna `exit_check`, que nunca é
// publicada — não aparece na página do cliente nem no laudo.
// Espelho de backend/src/modules/serviceOrder/exit-checklist.ts — o servidor recusa o finalizar
// (409) sem as fotos e os itens abaixo. Mudou lá, muda aqui (chaves e textos das fotos).

export type ExitArea = {
  key: string;
  title: string;
  /** O que o mecânico tem que fazer nessa tela, em uma frase. */
  instruction: string;
  /** Texto da foto no upload (o servidor reconhece por ele) — null = área sem foto. */
  photo: string | null;
  /** Como a foto aparece na tela e no "Falta: …". */
  photoName: string;
  photoHint: string;
  items: { key: string; label: string; short: string }[];
};

export const EXIT_AREAS: ExitArea[] = [
  {
    key: "interior_front",
    title: "Interior da frente",
    instruction: "Verifique o painel, os bancos da frente, o assoalho e os pedais. Procure ferramenta, peça ou serviço inacabado.",
    photo: "Interior da frente na saída",
    photoName: "foto do interior da frente",
    photoHint: "Painel, bancos da frente e assoalho",
    items: [
      { key: "interior_front_clear", label: "Nenhuma ferramenta, peça ou item esquecido na frente", short: "nada esquecido na frente" },
      { key: "covers_removed", label: "Capas de banco e volante e tapete de proteção retirados", short: "capas retiradas" },
    ],
  },
  {
    key: "interior_rear",
    title: "Interior de trás",
    instruction: "Verifique os bancos de trás e o assoalho. Muita ferramenta cai e fica aqui.",
    photo: "Interior de trás na saída",
    photoName: "foto do interior de trás",
    photoHint: "Bancos de trás e assoalho",
    items: [{ key: "interior_rear_clear", label: "Nenhuma ferramenta, peça ou item esquecido atrás", short: "nada esquecido atrás" }],
  },
  {
    key: "engine",
    title: "Motor",
    instruction: "Abra o capô e confira o cofre inteiro: ferramenta, pano, parafuso, conector e tampas.",
    photo: "Motor na saída",
    photoName: "foto do motor",
    photoHint: "Cofre aberto, de cima",
    items: [
      { key: "engine_clear", label: "Nenhuma ferramenta, pano, parafuso ou abraçadeira solta no cofre", short: "nada solto no cofre" },
      { key: "connectors", label: "Conectores e chicotes encaixados e presos", short: "conectores" },
      { key: "caps", label: "Tampas no lugar (óleo, radiador, freio, bateria)", short: "tampas" },
      { key: "fender_cover_removed", label: "Protetor de paralama retirado", short: "protetor de paralama" },
    ],
  },
  {
    key: "trunk",
    title: "Porta-malas",
    instruction: "Abra o porta-malas e confira se não ficou nada da oficina e se o kit do estepe está completo.",
    photo: "Porta-malas na saída",
    photoName: "foto do porta-malas",
    photoHint: "Porta-malas aberto",
    items: [
      { key: "trunk_clear", label: "Nenhuma ferramenta ou peça esquecida no porta-malas", short: "nada no porta-malas" },
      { key: "trunk_kit", label: "Estepe, macaco e chave de roda no lugar", short: "estepe e macaco" },
    ],
  },
  {
    key: "dashboard",
    title: "Painel ligado",
    instruction: "Ligue o motor e confira o painel: funcionando e sem luz de alerta que não foi explicada ao cliente.",
    photo: "Painel ligado na saída",
    photoName: "foto do painel ligado",
    photoHint: "Painel com o motor funcionando",
    items: [{ key: "engine_running", label: "Motor ligado, funcionando, e painel conferido", short: "motor e painel" }],
  },
  {
    key: "closing",
    title: "Tudo fechado",
    instruction: "Feche capô, portas e porta-malas e confira se travaram. Depois vêm as 4 fotos de fora.",
    photo: null,
    photoName: "",
    photoHint: "",
    items: [{ key: "closed", label: "Capô, portas e porta-malas bem fechados", short: "capô e portas fechados" }],
  },
];

export const EXIT_CHECKLIST_KEYS = EXIT_AREAS.flatMap((a) => a.items.map((i) => i.key));
export const EXIT_AREAS_WITH_PHOTO = EXIT_AREAS.filter((a) => a.photo);

/** Tipo da etapa interna onde ficam as fotos das áreas. */
export const EXIT_CHECK_SECTION = "exit_check";

/** Chave da foto da área no photoStore (guardada no aparelho). */
export const areaPhotoKey = (areaKey: string) => `area-${areaKey}`;
