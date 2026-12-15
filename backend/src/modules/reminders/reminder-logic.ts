/**
 * Lógica pura dos lembretes de serviço (sem banco): quais serviços batem com um prazo,
 * quando o prazo vence (por tempo ou por KM estimado) e em que situação o lembrete está.
 * Datas sempre como 'YYYY-MM-DD' (dia do calendário de Brasília).
 */

/** Palavras que não contam num termo ("troca DE óleo" = "troca óleo"). */
const STOPWORDS = new Set([
  'de',
  'do',
  'da',
  'dos',
  'das',
  'e',
  'o',
  'a',
  'os',
  'as',
  'com',
  'no',
  'na',
  'em',
  'p',
  'pra',
  'para',
]);

/** Minúsculas, sem acento, só letras e números separados por espaço. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function words(value: string): string[] {
  const norm = normalizeText(value);
  return norm ? norm.split(' ') : [];
}

/** Palavras que contam de um termo (sem "de", "do", ...). Termo só de palavras vazias não vale. */
export function termWords(term: string): string[] {
  return words(term).filter((w) => !STOPWORDS.has(w));
}

/**
 * O serviço bate com o prazo quando a descrição tem TODAS as palavras de pelo menos um termo,
 * em qualquer ordem. Cada palavra do termo vale como começo de palavra da descrição:
 * "troca oleo" pega "Troca de óleo", "Óleo trocado" e "TROCA ÓLEO + FILTRO".
 */
export function matchesTerms(description: string, terms: string[]): boolean {
  const desc = words(description);
  if (desc.length === 0) return false;
  return terms.some((term) => {
    const needed = termWords(term);
    return (
      needed.length > 0 &&
      needed.every((w) => desc.some((d) => d.startsWith(w)))
    );
  });
}

/** Limpa a lista de termos: tira vazios e repetidos, corta espaços. */
export function cleanTerms(terms: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of terms) {
    const term = raw.trim().replace(/\s+/g, ' ');
    const key = normalizeText(term);
    if (!term || termWords(term).length === 0 || seen.has(key)) continue;
    seen.add(key);
    out.push(term);
  }
  return out;
}

const DAY_MS = 24 * 3600 * 1000;

function toUtcMidnight(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function fromUtc(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** Dias de `from` até `to` (negativo se `to` vem antes). */
export function daysBetween(from: string, to: string): number {
  return Math.round((toUtcMidnight(to) - toUtcMidnight(from)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return fromUtc(toUtcMidnight(date) + days * DAY_MS);
}

/** Soma meses mantendo o dia (31/01 + 1 mês = 28 ou 29/02). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return fromUtc(target.getTime());
}

export type KmReading = { date: string; km: number };

/** Média usada quando o carro só tem uma visita com KM: 1.000 km por mês. */
export const DEFAULT_KM_PER_DAY = 1000 / 30;
/** Acima disso é erro de digitação no KM, não uso real. */
const MAX_KM_PER_DAY = 600;
/** Visitas muito próximas dão uma média que não diz nada. */
const MIN_SPAN_DAYS = 20;

/**
 * Média de KM por dia do carro, da primeira à última visita com KM anotado.
 * null quando não dá pra calcular (uma visita só, KM que voltou, visitas no mesmo mês).
 */
export function kmPerDayFromHistory(readings: KmReading[]): number | null {
  const valid = readings.filter((r) => Number.isFinite(r.km) && r.km >= 0);
  if (valid.length < 2) return null;
  const sorted = [...valid].sort((a, b) => daysBetween(b.date, a.date));
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const span = daysBetween(first.date, last.date);
  const delta = last.km - first.km;
  if (span < MIN_SPAN_DAYS || delta <= 0) return null;
  const perDay = delta / span;
  return perDay > MAX_KM_PER_DAY ? null : perDay;
}

export type DueInput = {
  /** Dia em que o serviço foi feito (fim da OS). */
  serviceDate: string;
  /** KM do carro naquela visita (null se não anotado). */
  serviceKm: number | null;
  intervalMonths: number | null;
  intervalKm: number | null;
  /** Visitas do carro com KM, pra estimar o uso. */
  readings: KmReading[];
  today: string;
};

export type DueResult = {
  /** Dia em que o prazo vence (o que vier primeiro: tempo ou KM estimado). null = não dá pra saber. */
  due_date: string | null;
  due_by: 'time' | 'km' | null;
  /** Data pelo tempo (serviço + meses). */
  time_due_date: string | null;
  /** KM em que o serviço vence (KM do serviço + intervalo). */
  due_km: number | null;
  /** Data estimada em que o carro chega no `due_km`. */
  km_due_date: string | null;
  /** KM estimado hoje. */
  estimated_km_today: number | null;
  km_per_day: number | null;
  /** De onde veio a média: histórico do carro ou a média padrão. */
  km_source: 'history' | 'default' | null;
};

/** Quando vence o lembrete de um serviço feito em `serviceDate`. */
export function computeDue(input: DueInput): DueResult {
  const time_due_date = input.intervalMonths
    ? addMonths(input.serviceDate, input.intervalMonths)
    : null;

  let due_km: number | null = null;
  let km_due_date: string | null = null;
  let estimated_km_today: number | null = null;
  let km_per_day: number | null = null;
  let km_source: DueResult['km_source'] = null;

  if (input.serviceKm !== null && input.serviceKm >= 0) {
    const history = kmPerDayFromHistory(input.readings);
    km_per_day = history ?? DEFAULT_KM_PER_DAY;
    km_source = history !== null ? 'history' : 'default';

    // KM de hoje parte da leitura mais recente que se tem (pode ser uma visita depois do serviço).
    const latest = [
      ...input.readings,
      { date: input.serviceDate, km: input.serviceKm },
    ]
      .filter((r) => Number.isFinite(r.km))
      .sort((a, b) => daysBetween(a.date, b.date))[0];
    const sinceLatest = Math.max(0, daysBetween(latest.date, input.today));
    estimated_km_today = Math.round(latest.km + km_per_day * sinceLatest);

    if (input.intervalKm) {
      due_km = input.serviceKm + input.intervalKm;
      const missing = due_km - latest.km;
      km_due_date = addDays(
        latest.date,
        Math.max(0, Math.ceil(missing / km_per_day)),
      );
    }
  }

  const candidates: { date: string; by: 'time' | 'km' }[] = [];
  if (time_due_date) candidates.push({ date: time_due_date, by: 'time' });
  if (km_due_date) candidates.push({ date: km_due_date, by: 'km' });
  candidates.sort((a, b) => daysBetween(b.date, a.date));
  const first = candidates[0] ?? null;

  return {
    due_date: first?.date ?? null,
    due_by: first?.by ?? null,
    time_due_date,
    due_km,
    km_due_date,
    estimated_km_today,
    km_per_day: km_per_day === null ? null : Math.round(km_per_day * 10) / 10,
    km_source,
  };
}

/** Quantos dias antes de vencer o cliente já aparece pro escritório. */
export const NOTICE_DAYS = 30;

export type Urgency = 'overdue' | 'soon' | 'later';

export function urgencyOf(dueDate: string, today: string): Urgency {
  const days = daysBetween(today, dueDate);
  if (days <= 0) return 'overdue';
  return days <= NOTICE_DAYS ? 'soon' : 'later';
}
