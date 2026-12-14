import { describe, expect, it } from "vitest";
import {
  addDaysISO,
  buildMessage,
  dueHeadline,
  intervalText,
  missingTemplates,
  parseTerms,
  reminderWhatsappUrl,
  type ReminderItem,
} from "../../frontend/oficinasync-web/src/lib/reminders";

const item = (over: Partial<ReminderItem> = {}): ReminderItem => ({
  key: "1-10",
  rule: { rule_id: 1, name: "Troca de óleo", interval_months: 6, interval_km: 10000, message_template: null },
  car: { car_id: 3, plate: "ABC1D23", brand: "Fiat", model: "Uno", year: 2015 },
  client: { client_id: 7, name: "MARIA da Silva", phone: "(11) 98888-7777" },
  last_service: { service_order_id: 10, date: "2026-05-02", km: 81500, description: "Troca de óleo e filtro" },
  due: {
    due_date: "2026-11-02",
    due_by: "time",
    time_due_date: "2026-11-02",
    due_km: 91500,
    km_due_date: null,
    estimated_km_today: null,
    km_per_day: null,
    km_source: null,
  },
  urgency: "overdue",
  days_left: -42,
  in_shop_order_id: null,
  state: null,
  view: "to_remind",
  ...over,
});

describe("lembretes de serviço", () => {
  it("monta a mensagem padrão com nome, carro, serviço, data e oficina", () => {
    expect(buildMessage(item(), "Lima Auto Elétrica")).toBe(
      "Olá, Maria! Aqui é da Lima Auto Elétrica. A última vez que o seu Fiat Uno fez troca de óleo com a gente foi em 02/05/2026. Já está chegando a hora de fazer de novo. Quer agendar um horário?",
    );
  });

  it("sem nome do cliente não deixa vírgula sobrando", () => {
    const text = buildMessage(item({ client: null }), "Oficina X");
    expect(text.startsWith("Olá! Aqui é da Oficina X.")).toBe(true);
  });

  it("usa a mensagem própria do serviço com placa e km", () => {
    const msg = buildMessage(
      item({ rule: { ...item().rule, message_template: "Oi {cliente}, o {placa} trocou óleo com {km}." } }),
      null,
    );
    expect(msg).toBe("Oi Maria, o ABC1D23 trocou óleo com 81.500 km.");
  });

  it("carro sem marca e modelo vira 'seu veículo'", () => {
    expect(buildMessage(item({ car: { ...item().car, brand: null, model: null } }), "X")).toContain("o seu veículo fez");
  });

  it("link do WhatsApp leva só os dígitos do telefone e o texto codificado", () => {
    expect(reminderWhatsappUrl("(11) 98888-7777", "Olá & até")).toBe("https://wa.me/11988887777?text=Ol%C3%A1%20%26%20at%C3%A9");
  });

  it("frases de vencimento", () => {
    expect(dueHeadline({ days_left: 0 })).toBe("Vence hoje");
    expect(dueHeadline({ days_left: -1 })).toBe("Venceu ontem");
    expect(dueHeadline({ days_left: -12 })).toBe("Venceu há 12 dias");
    expect(dueHeadline({ days_left: 1 })).toBe("Vence amanhã");
    expect(dueHeadline({ days_left: 8 })).toBe("Vence em 8 dias");
  });

  it("descreve o prazo", () => {
    expect(intervalText({ interval_months: 6, interval_km: 10000 })).toBe("a cada 6 meses ou 10.000 km");
    expect(intervalText({ interval_months: 1, interval_km: null })).toBe("a cada 1 mês");
    expect(intervalText({ interval_months: null, interval_km: 5000 })).toBe("a cada 5.000 km");
  });

  it("separa as palavras por linha, vírgula ou ponto e vírgula", () => {
    expect(parseTerms("troca oleo\n filtro oleo, oleo motor;;")).toEqual(["troca oleo", "filtro oleo", "oleo motor"]);
  });

  it("modelos prontos que a oficina já tem não aparecem de novo (acento e maiúscula não importam)", () => {
    const names = missingTemplates([{ name: "TROCA DE OLEO" }]).map((t) => t.name);
    expect(names).not.toContain("Troca de óleo");
    expect(names).toContain("Fluido de freio");
  });

  it("soma dias atravessando o mês", () => {
    expect(addDaysISO("2026-12-14", 30)).toBe("2027-01-13");
    expect(addDaysISO("2026-02-27", 2)).toBe("2026-03-01");
  });
});
