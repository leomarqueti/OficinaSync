// Pré-OS: o escritório anota o carro pela placa e o mecânico completa (e o inverso).
// Regras puras, sem React — testadas em ui-tests/unit/preOpen.test.ts.
import { normalizePlate, type OpenOrderMatch, type PlateMatch } from "./guidedOpen";
import { e164ToDigits, isValidPhone, isValidPlate } from "./validators";

/** A pré-OS esperando o mecânico (se houver) e a OS já aberta de verdade (se houver). */
export function splitOpenOrders(orders: OpenOrderMatch[]): { preOrder: OpenOrderMatch | null; active: OpenOrderMatch | null } {
  return {
    preOrder: orders.find((o) => o.pre_open) ?? null,
    active: orders.find((o) => !o.pre_open) ?? null,
  };
}

/** "hoje às 14:05", "ontem às 9:30" ou "12/12 às 8:00". */
export function timeLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hm = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff === 0) return `hoje às ${hm}`;
  if (diff === 1) return `ontem às ${hm}`;
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })} às ${hm}`;
}

/** O que o escritório vê depois de digitar a placa. */
export type OfficeView =
  | { kind: "noted"; order: OpenOrderMatch } // já anotado (pré-OS): não anota de novo
  | { kind: "join"; order: OpenOrderMatch } // o mecânico já abriu: junta o cliente nela
  | { kind: "new" }; // nenhuma OS na oficina: anota

export function officeView(orders: OpenOrderMatch[]): OfficeView {
  const { preOrder, active } = splitOpenOrders(orders);
  if (preOrder) return { kind: "noted", order: preOrder };
  if (active) return { kind: "join", order: active };
  return { kind: "new" };
}

export type OfficeForm = {
  plate: string;
  /** carro escolhido quando a placa aparece mais de uma vez */
  carId: number | null;
  /** cliente já cadastrado (o dono do carro, quando o escritório confirma) */
  clientId: number | null;
  name: string;
  /** E.164, como o PhoneField devolve */
  phone: string;
  model: string;
  request: string;
};

export const emptyOfficeForm = (): OfficeForm => ({
  plate: "",
  carId: null,
  clientId: null,
  name: "",
  phone: "",
  model: "",
  request: "",
});

/** O que impede de salvar ([] = pode). Só a placa é obrigatória; o resto, se vier, tem que estar certo. */
export function officeMissing(form: OfficeForm, matches: PlateMatch[] | null): string[] {
  const missing: string[] = [];
  if (!isValidPlate(form.plate)) missing.push("placa válida");
  if (matches && matches.length > 1 && form.carId == null) missing.push("escolher qual carro");
  if (form.clientId == null && form.name.trim() && form.name.trim().length < 2) missing.push("nome com 2 letras ou mais");
  const digits = e164ToDigits(form.phone);
  if (digits && !isValidPhone(digits)) missing.push("telefone completo");
  return missing;
}

/** Corpo do POST /service_orders/pre-open — só o que foi preenchido. */
export function buildPreOpenPayload(form: OfficeForm, matches: PlateMatch[] | null): Record<string, unknown> {
  const car = form.carId ?? (matches?.length === 1 ? matches[0].car_id : null);
  const out: Record<string, unknown> = { plate: normalizePlate(form.plate) };
  if (car != null) out.car_id = car;
  if (form.model.trim()) out.model = form.model.trim();
  if (form.clientId != null) {
    out.client_id = form.clientId;
  } else if (form.name.trim()) {
    out.client_name = form.name.trim();
    if (e164ToDigits(form.phone)) out.client_phone = form.phone;
  }
  if (form.request.trim()) out.client_request = form.request.trim();
  return out;
}

/**
 * Corpo do PATCH /service_orders/:id/complete-data pra juntar com a OS que o mecânico abriu.
 * Se a OS já tem cliente, não mexe nele (não renomeia o cliente de outra pessoa): só soma o pedido.
 * null = nada pra mandar.
 */
export function buildJoinPayload(form: OfficeForm, order: OpenOrderMatch): Record<string, unknown> | null {
  const out: Record<string, unknown> = {};
  if (!order.client) {
    if (form.clientId != null) out.client_id = form.clientId;
    else if (form.name.trim()) {
      out.client = {
        name: form.name.trim(),
        ...(e164ToDigits(form.phone) ? { phone: form.phone } : {}),
      };
    }
  }
  if (!order.car.model && form.model.trim()) out.car = { model: form.model.trim() };
  if (form.request.trim()) out.client_request = form.request.trim();
  return Object.keys(out).length ? out : null;
}
