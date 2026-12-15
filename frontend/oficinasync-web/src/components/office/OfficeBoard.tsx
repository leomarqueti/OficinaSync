import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, Boxes, Car, Search, Timer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { carTitle, clientLabel } from "@/lib/display";
import {
  STAGES,
  boardSummary,
  crewText,
  groupByStage,
  matchesSearch,
  sinceText,
  valueText,
  type Board,
  type BoardCard,
} from "@/lib/officeBoard";
import { CancelOrderDialog } from "./OrderLifecycleDialogs";

const REFRESH_MS = 60_000;

const whoStyle: Record<BoardCard["next_step"]["who"], string> = {
  office: "text-amber-300",
  mechanic: "text-white/70",
  client: "text-lime-300",
};

function Metric({ label, value, hint, alert }: { label: string; value: number; hint: string; alert?: boolean }) {
  return (
    <div className={`rounded-3xl border p-5 ${alert && value > 0 ? "border-amber-400/40 bg-amber-400/5" : "border-border bg-card"}`}>
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-bold">{value}</p>
      <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

function BoardCardView({ card, onCancel }: { card: BoardCard; onCancel: (card: BoardCard) => void }) {
  const navigate = useNavigate();
  const stage = STAGES[card.stage];
  const open = () => navigate(`/os/${card.service_order_id}`);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") open();
      }}
      data-testid="board-card"
      className={`flex cursor-pointer flex-col gap-4 rounded-3xl border bg-muted/20 p-4 transition hover:border-brand/30 sm:flex-row ${
        card.stale ? "border-amber-400/50" : "border-border"
      }`}
    >
      <div className="hidden h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-muted/40 sm:block">
        {card.photo_url ? (
          <img src={card.photo_url} alt={carTitle(card.car)} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Car className="h-7 w-7 text-muted-foreground" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-md border border-white/15 bg-white/5 px-2 py-0.5 font-mono text-sm font-bold tracking-wider">
            {card.car.plate}
          </span>
          <span className="font-semibold">{carTitle(card.car)}</span>
          <span className="text-sm text-muted-foreground">OS #{card.service_order_id}</span>
        </div>
        <p className="text-sm text-muted-foreground">
          {clientLabel(card.client?.name)}
          {card.complaint ? ` · ${card.complaint}` : ""}
        </p>
        <p className="text-sm">
          <span className="text-muted-foreground">Com </span>
          <strong>{crewText(card)}</strong>
          <span className="text-muted-foreground"> · na oficina {sinceText(card.entered_at)}</span>
          {card.stage !== "ready" && <span className="text-muted-foreground"> · nesta etapa {sinceText(card.stage_since)}</span>}
        </p>
        {card.stale && (
          <p className="flex items-center gap-1.5 text-sm font-semibold text-amber-300">
            <Timer className="h-4 w-4" /> Parado nesta etapa há mais de um dia
          </p>
        )}
        <p className="text-sm">
          <span className="text-muted-foreground">Valor: </span>
          {valueText(card)}
        </p>
        <p className={`text-sm font-medium ${whoStyle[card.next_step.who]}`}>
          {card.next_step.who === "office" && <AlertTriangle className="mr-1 inline h-4 w-4" />}
          {card.next_step.text}
        </p>
      </div>

      <div className="flex shrink-0 flex-col gap-2 sm:w-48">
        <span className={`inline-flex w-fit items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${stage.pill}`}>
          <span className={`h-2 w-2 rounded-full ${stage.dot}`} />
          {stage.label}
        </span>
        <Button
          className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90"
          onClick={(e) => {
            e.stopPropagation();
            open();
          }}
        >
          Abrir OS
        </Button>
        <Button
          variant="outline"
          className="h-11 w-full"
          onClick={(e) => {
            e.stopPropagation();
            navigate(`/os/${card.service_order_id}/escritorio`);
          }}
        >
          <Boxes className="mr-1.5 h-4 w-4" />
          Peças e valores
        </Button>
        {card.stage !== "ready" && (
          <Button
            variant="ghost"
            className="h-10 w-full text-red-300 hover:bg-red-500/10 hover:text-red-200"
            onClick={(e) => {
              e.stopPropagation();
              onCancel(card);
            }}
          >
            Cancelar OS
          </Button>
        )}
      </div>
    </div>
  );
}

/** "Oficina agora": o início do escritório. Cada carro na oficina, agrupado pela etapa. */
export function OfficeBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [cancelTarget, setCancelTarget] = useState<BoardCard | null>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await apiFetch<Board>("/office/board", { silent: true }));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar a oficina.");
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load]);

  const cards = useMemo(() => (board?.cards ?? []).filter((c) => matchesSearch(c, search)), [board, search]);
  const groups = useMemo(() => groupByStage(cards), [cards]);
  const summary = useMemo(() => boardSummary(board?.cards ?? []), [board]);

  return (
    <div className="space-y-6" data-testid="office-board">
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Metric label="Na oficina" value={summary.in_shop} hint="Carros sendo atendidos" />
        <Metric label="Prontos hoje" value={summary.ready} hint="Esperando o cliente retirar" />
        <Metric label="Esperando o escritório" value={summary.for_office} hint="Dado ou preço faltando" alert />
        <Metric label="Parados" value={summary.stale} hint="Mais de um dia na mesma etapa" alert />
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          type="text"
          placeholder="Buscar por placa, cliente, mecânico ou nº da OS..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="h-12 w-full rounded-xl border border-white/12 bg-white/[0.04] py-2 pl-10 pr-3 text-base outline-none placeholder:text-white/50 focus-visible:border-brand/60 focus-visible:ring-2 focus-visible:ring-brand/40"
        />
      </div>

      {error && <div className="rounded-2xl border border-red-400/30 bg-red-400/10 p-6 text-sm text-red-300">{error}</div>}

      {!board && !error && <div className="h-40 animate-pulse rounded-3xl border border-border bg-card" />}

      {board && board.cards.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          Nenhum carro na oficina agora.
        </div>
      )}

      {board && board.cards.length > 0 && cards.length === 0 && (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
          Nada encontrado para "{search}".
        </div>
      )}

      {groups.map((group) => (
        <section key={group.stage} className="space-y-3" aria-label={STAGES[group.stage].label}>
          <h3 className="flex items-center gap-2 text-lg font-semibold">
            <span className={`h-3 w-3 rounded-full ${STAGES[group.stage].dot}`} />
            {STAGES[group.stage].label}
            <span className="text-sm font-normal text-muted-foreground">({group.cards.length})</span>
          </h3>
          {group.cards.map((card) => (
            <BoardCardView key={card.service_order_id} card={card} onCancel={setCancelTarget} />
          ))}
        </section>
      ))}

      <CancelOrderDialog
        target={
          cancelTarget
            ? { service_order_id: cancelTarget.service_order_id, label: `${carTitle(cancelTarget.car)} ${cancelTarget.car.plate}` }
            : null
        }
        onClose={() => setCancelTarget(null)}
        onDone={load}
      />
    </div>
  );
}
