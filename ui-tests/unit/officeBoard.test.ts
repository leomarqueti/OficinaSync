import { describe, expect, it } from "vitest";
import {
  boardSummary,
  crewText,
  groupByStage,
  matchesSearch,
  sinceText,
  valueText,
  type BoardCard,
} from "../../frontend/oficinasync-web/src/lib/officeBoard";

const card = (over: Partial<BoardCard> = {}): BoardCard => ({
  service_order_id: 12,
  status: "in_progress",
  stage: "repair",
  stage_since: "2026-12-15T12:00:00Z",
  entered_at: "2026-12-15T11:00:00Z",
  stale: false,
  car: { brand: "Fiat", model: "Uno", year: 2015, plate: "ABC1D23", color: "Prata" },
  client: { name: "Maria Souza", phone: null },
  complaint: "Não liga",
  responsible: { user_id: 2, name: "Carlos Lima" },
  helpers: [],
  total: 350.5,
  unpriced_items: 0,
  has_items: true,
  is_complete: true,
  next_step: { who: "mechanic", text: "O mecânico está consertando." },
  photo_url: null,
  ...over,
});

describe("Oficina agora", () => {
  it("tempo de relance", () => {
    const now = new Date("2026-12-15T15:00:00Z");
    expect(sinceText("2026-12-15T14:59:40Z", now)).toBe("agora");
    expect(sinceText("2026-12-15T14:20:00Z", now)).toBe("há 40 min");
    expect(sinceText("2026-12-15T11:00:00Z", now)).toBe("há 4 h");
    expect(sinceText("2026-12-14T10:00:00Z", now)).toBe("há 1 dia");
    expect(sinceText("2026-12-12T10:00:00Z", now)).toBe("há 3 dias");
  });

  it("quem está mexendo: primeiro nome e ajudantes", () => {
    expect(crewText(card())).toBe("Carlos");
    expect(crewText(card({ helpers: ["Ana"] }))).toBe("Carlos + 1 ajudante");
    expect(crewText(card({ helpers: ["Ana", "Rui"] }))).toBe("Carlos + 2 ajudantes");
  });

  it("valor em reais e aviso de item sem preço", () => {
    expect(valueText(card())).toMatch(/R\$\s?350,50/);
    expect(valueText(card({ unpriced_items: 2 }))).toMatch(/2 itens sem preço\)$/);
    expect(valueText(card({ has_items: false }))).toBe("Sem peças nem serviços lançados");
  });

  it("busca por cliente, placa, número e mecânico", () => {
    expect(matchesSearch(card(), "maria")).toBe(true);
    expect(matchesSearch(card(), "abc-1d")).toBe(true);
    expect(matchesSearch(card(), "12")).toBe(true);
    expect(matchesSearch(card(), "carlos")).toBe(true);
    expect(matchesSearch(card(), "joão")).toBe(false);
    expect(matchesSearch(card(), "")).toBe(true);
  });

  it("agrupa na ordem do painel, sem grupo vazio", () => {
    const groups = groupByStage([card({ stage: "waiting" }), card({ stage: "ready" }), card({ stage: "noted" })]);
    expect(groups.map((g) => g.stage)).toEqual(["ready", "waiting", "noted"]);
  });

  it("números do topo", () => {
    const s = boardSummary([
      card({ stage: "ready", next_step: { who: "client", text: "" } }),
      card({ stale: true }),
      card({ next_step: { who: "office", text: "" } }),
    ]);
    expect(s).toEqual({ in_shop: 2, ready: 1, for_office: 1, stale: 1 });
  });
});
