// Lembretes de serviço (troca de óleo a cada 6 meses ou 10.000 km...).
// O sistema só monta a lista e a mensagem: quem manda pro cliente é o escritório, pelo WhatsApp.

export type ReminderRule = {
  rule_id: number;
  name: string;
  terms: string[];
  interval_months: number | null;
  interval_km: number | null;
  message_template: string | null;
  is_active: boolean;
};

export type RuleDraft = Omit<ReminderRule, "rule_id" | "is_active" | "message_template"> & {
  message_template?: string | null;
};

export type ReminderView = "to_remind" | "snoozed" | "reminded" | "done";
export type ReminderStatus = "reminded" | "snoozed" | "done";

export type ReminderItem = {
  key: string;
  rule: { rule_id: number; name: string; interval_months: number | null; interval_km: number | null; message_template: string | null };
  car: { car_id: number; plate: string; brand: string | null; model: string | null; year: number | null };
  client: { client_id: number; name: string; phone: string | null } | null;
  last_service: { service_order_id: number; date: string; km: number | null; description: string };
  due: {
    due_date: string | null;
    due_by: "time" | "km" | null;
    time_due_date: string | null;
    due_km: number | null;
    km_due_date: string | null;
    estimated_km_today: number | null;
    km_per_day: number | null;
    km_source: "history" | "default" | null;
  };
  urgency: "overdue" | "soon" | "later";
  days_left: number;
  in_shop_order_id: number | null;
  state: { status: ReminderStatus; snoozed_until: string | null; note: string | null; updated_at: string; updated_by_name: string | null } | null;
  view: ReminderView;
};

export type RemindersResponse = { today: string; rules_count: number; items: ReminderItem[] };

/** Modelos prontos: ponto de partida, o escritório ajusta prazos e palavras como quiser. */
export const RULE_TEMPLATES: RuleDraft[] = [
  { name: "Troca de óleo", terms: ["troca oleo", "oleo motor", "filtro oleo"], interval_months: 6, interval_km: 10000 },
  { name: "Limpeza de bicos", terms: ["limpeza bico", "limpeza injetor"], interval_months: 12, interval_km: 20000 },
  { name: "Velas de ignição", terms: ["vela"], interval_months: 24, interval_km: 30000 },
  { name: "Fluido de freio", terms: ["fluido freio"], interval_months: 24, interval_km: null },
  { name: "Higienização do ar-condicionado", terms: ["higienizacao", "filtro cabine", "filtro ar condicionado"], interval_months: 12, interval_km: null },
  { name: "Teste de bateria", terms: ["bateria"], interval_months: 12, interval_km: null },
];

export const DEFAULT_MESSAGE =
  "Olá, {cliente}! Aqui é da {oficina}. A última vez que o {carro} fez {servico} com a gente foi em {data}. Já está chegando a hora de fazer de novo. Quer agendar um horário?";

export const MESSAGE_FIELDS: { tag: string; label: string }[] = [
  { tag: "{cliente}", label: "primeiro nome do cliente" },
  { tag: "{carro}", label: "\"seu Fiat Uno\"" },
  { tag: "{placa}", label: "placa" },
  { tag: "{servico}", label: "nome do serviço" },
  { tag: "{data}", label: "dia da última vez" },
  { tag: "{km}", label: "KM da última vez" },
  { tag: "{oficina}", label: "nome da oficina" },
];

const normalize = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Nomes de modelos prontos que a oficina ainda não tem. */
export function missingTemplates(rules: { name: string }[]): RuleDraft[] {
  const have = new Set(rules.map((r) => normalize(r.name)));
  return RULE_TEMPLATES.filter((t) => !have.has(normalize(t.name)));
}

/** "troca oleo, oleo motor" ou um por linha → lista. */
export function parseTerms(text: string): string[] {
  return text
    .split(/[\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);
}

export function formatDateBR(date: string | null | undefined): string {
  if (!date) return "";
  const [y, m, d] = date.slice(0, 10).split("-");
  return `${d}/${m}/${y}`;
}

export const formatKm = (km: number) => `${Math.round(km).toLocaleString("pt-BR")} km`;

/** "a cada 6 meses ou 10.000 km" */
export function intervalText(rule: { interval_months: number | null; interval_km: number | null }): string {
  const parts: string[] = [];
  if (rule.interval_months) parts.push(rule.interval_months === 1 ? "1 mês" : `${rule.interval_months} meses`);
  if (rule.interval_km) parts.push(formatKm(rule.interval_km));
  return parts.length ? `a cada ${parts.join(" ou ")}` : "sem prazo";
}

function firstName(name?: string | null): string {
  const first = name?.trim().split(/\s+/)[0] ?? "";
  return first ? first.charAt(0).toUpperCase() + first.slice(1).toLowerCase() : "";
}

function lowerFirst(s: string): string {
  return s ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

export function carName(car: { brand: string | null; model: string | null }): string {
  return [car.brand, car.model].filter(Boolean).join(" ");
}

/** Mensagem pronta pro cliente, a partir do modelo do serviço (ou o padrão). */
export function buildMessage(item: ReminderItem, workshop: string | null | undefined): string {
  const template = item.rule.message_template?.trim() || DEFAULT_MESSAGE;
  const car = carName(item.car);
  const values: Record<string, string> = {
    "{cliente}": firstName(item.client?.name),
    "{carro}": car ? `seu ${car}` : "seu veículo",
    "{placa}": item.car.plate,
    "{servico}": lowerFirst(item.rule.name),
    "{data}": formatDateBR(item.last_service.date),
    "{km}": item.last_service.km != null ? formatKm(item.last_service.km) : "",
    "{oficina}": workshop?.trim() || "oficina",
  };
  let text = template;
  for (const [tag, value] of Object.entries(values)) text = text.split(tag).join(value);
  // "Olá, !" quando o cliente não tem nome
  return text.replace(/,\s*([!.?])/g, "$1").replace(/[ \t]{2,}/g, " ").trim();
}

/** Link do WhatsApp com a mensagem: abre a conversa no celular/computador do escritório, que revisa e envia. */
export function reminderWhatsappUrl(phone: string | null | undefined, text: string): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** "Venceu há 12 dias" / "Vence hoje" / "Vence em 8 dias". */
export function dueHeadline(item: Pick<ReminderItem, "days_left">): string {
  const d = item.days_left;
  if (d === 0) return "Vence hoje";
  if (d < 0) return d === -1 ? "Venceu ontem" : `Venceu há ${-d} dias`;
  return d === 1 ? "Vence amanhã" : `Vence em ${d} dias`;
}

/** Por que venceu, em palavras: pelo tempo ou pelo KM estimado. */
export function dueReason(item: ReminderItem): string {
  const { due, rule } = item;
  if (due.due_by === "km" && due.due_km != null) {
    const est = due.estimated_km_today != null ? `Deve estar com uns ${formatKm(due.estimated_km_today)} hoje` : "KM estimado";
    const how = due.km_source === "default" ? " (estimativa com média de 1.000 km por mês: só tem uma visita com KM)" : " (pela média das visitas)";
    return `Pelo KM: vence aos ${formatKm(due.due_km)}. ${est}${how}.`;
  }
  if (rule.interval_months) {
    return `Pelo tempo: ${rule.interval_months === 1 ? "1 mês" : `${rule.interval_months} meses`} desde a última vez.`;
  }
  return "";
}

/** Datas de "adiar": daqui a N dias. */
export function addDaysISO(today: string, days: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
}

export const SNOOZE_OPTIONS = [
  { days: 7, label: "1 semana" },
  { days: 15, label: "15 dias" },
  { days: 30, label: "1 mês" },
  { days: 60, label: "2 meses" },
];

export const VIEW_LABELS: Record<ReminderView, string> = {
  to_remind: "Para lembrar",
  snoozed: "Adiados",
  reminded: "Já lembrados",
  done: "Não precisa",
};
