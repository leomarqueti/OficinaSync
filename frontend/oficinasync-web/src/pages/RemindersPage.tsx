import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { Bell, Copy, Loader2, MessageCircle, Settings2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { StatusChip, fieldClassCompact, textAreaClass } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { isOfficeRole, useMe } from "@/lib/me";
import {
  SNOOZE_OPTIONS,
  VIEW_LABELS,
  addDaysISO,
  buildMessage,
  carName,
  dueHeadline,
  dueReason,
  formatDateBR,
  formatKm,
  reminderWhatsappUrl,
  type ReminderItem,
  type ReminderView,
  type RemindersResponse,
} from "@/lib/reminders";

const VIEWS: ReminderView[] = ["to_remind", "snoozed", "reminded", "done"];

const EMPTY_TEXT: Record<ReminderView, string> = {
  to_remind: "Ninguém para lembrar agora. Quando um serviço estiver perto de vencer, o cliente aparece aqui.",
  snoozed: "Nenhum lembrete adiado.",
  reminded: "Nenhum cliente lembrado neste ciclo ainda.",
  done: "Nada marcado como \"não precisa\".",
};

type StateBody = {
  rule_id: number;
  service_order_id: number;
  status: "reminded" | "snoozed" | "done" | "open";
  snoozed_until?: string;
  note?: string | null;
};

/** Escritório: quem está vencendo a troca de óleo (e outros serviços com prazo) e a mensagem pronta pro WhatsApp. */
export function RemindersPage() {
  useDarkTheme();
  const navigate = useNavigate();
  const { me } = useMe();
  const office = isOfficeRole(me?.role);

  const [data, setData] = useState<RemindersResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<ReminderView>("to_remind");
  const [messageFor, setMessageFor] = useState<ReminderItem | null>(null);
  const [snoozeFor, setSnoozeFor] = useState<ReminderItem | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<RemindersResponse>("/reminders", { silent: true }));
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (office) load();
    else setLoading(false);
  }, [office, load]);

  const counts = useMemo(() => {
    const c: Record<ReminderView, number> = { to_remind: 0, snoozed: 0, reminded: 0, done: 0 };
    data?.items.forEach((i) => (c[i.view] += 1));
    return c;
  }, [data]);

  const items = data?.items.filter((i) => i.view === view) ?? [];

  const setState = async (item: ReminderItem, body: Omit<StateBody, "rule_id" | "service_order_id">, done: string) => {
    setBusyKey(item.key);
    try {
      await apiFetch("/reminders/state", {
        method: "PUT",
        json: { rule_id: item.rule.rule_id, service_order_id: item.last_service.service_order_id, ...body },
      });
      toast.success(done);
      await load();
    } catch {
      // apiFetch já avisou
    } finally {
      setBusyKey(null);
    }
  };

  if (me && !office) {
    return (
      <div className="min-h-full p-4 text-foreground md:p-6">
        <div className="mx-auto max-w-3xl space-y-3">
          <h1 className="text-2xl font-bold tracking-tight">Lembretes de serviço</h1>
          <p className="text-sm text-muted-foreground">Essa parte é do escritório (dono e recepção), porque mostra o telefone dos clientes.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-full p-4 text-foreground md:p-6">
      <div className="mx-auto max-w-3xl space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Lembretes de serviço</h1>
            <p className="text-sm text-muted-foreground">
              Clientes com troca de óleo e outros serviços vencendo. A mensagem abre pronta no WhatsApp e quem manda é você.
            </p>
          </div>
          <Button variant="outline" className="h-10" onClick={() => navigate("/lembretes/prazos")}>
            <Settings2 className="mr-2 h-4 w-4" />
            Prazos dos serviços
          </Button>
        </div>

        {loading && <Loader2 className="h-5 w-5 animate-spin" />}

        {!loading && !data && <p className="text-sm text-muted-foreground">Não consegui carregar os lembretes agora.</p>}

        {!loading && data && data.rules_count === 0 && (
          <section className="space-y-3 rounded-3xl border border-border bg-card p-5">
            <div className="flex items-center gap-2">
              <Bell className="h-5 w-5 text-brand" />
              <h2 className="text-lg font-semibold">Falta dizer os prazos</h2>
            </div>
            <p className="text-sm text-muted-foreground">
              Diga de quanto em quanto tempo (ou KM) cada serviço precisa ser refeito, como troca de óleo a cada 6 meses ou 10.000 km. Já tem modelos prontos para começar.
            </p>
            <Button className="h-11 bg-brand text-brand-foreground hover:bg-brand/90" onClick={() => navigate("/lembretes/prazos")}>
              Configurar prazos
            </Button>
          </section>
        )}

        {!loading && data && data.rules_count > 0 && (
          <>
            <div className="flex flex-wrap gap-2" role="tablist">
              {VIEWS.map((v) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={`h-10 rounded-full border px-4 text-sm font-medium transition-colors ${
                    view === v ? "border-brand/50 bg-brand/10 text-brand" : "border-input text-muted-foreground hover:bg-muted"
                  }`}
                >
                  {VIEW_LABELS[v]} ({counts[v]})
                </button>
              ))}
            </div>

            {items.length === 0 && <p className="text-sm text-muted-foreground">{EMPTY_TEXT[view]}</p>}

            {items.map((item) => (
              <ReminderCard
                key={item.key}
                item={item}
                busy={busyKey === item.key}
                onMessage={() => setMessageFor(item)}
                onSnooze={() => setSnoozeFor(item)}
                onNotNeeded={() => setState(item, { status: "done" }, "Ok, não vai mais aparecer neste ciclo.")}
                onReopen={() => setState(item, { status: "open" }, "Voltou para a lista.")}
                onOpenOrder={(id) => navigate(`/os/${id}`)}
              />
            ))}
          </>
        )}
      </div>

      <MessageSheet
        item={messageFor}
        workshop={me?.tenant_name}
        onClose={() => setMessageFor(null)}
        onReminded={async (note) => {
          const item = messageFor;
          setMessageFor(null);
          if (item) await setState(item, { status: "reminded", note: note || null }, "Marcado como lembrado.");
        }}
      />

      <SnoozeSheet
        item={snoozeFor}
        today={data?.today ?? ""}
        onClose={() => setSnoozeFor(null)}
        onSnooze={async (date) => {
          const item = snoozeFor;
          setSnoozeFor(null);
          if (item) await setState(item, { status: "snoozed", snoozed_until: date }, `Adiado até ${formatDateBR(date)}.`);
        }}
      />
    </div>
  );
}

function ReminderCard({
  item,
  busy,
  onMessage,
  onSnooze,
  onNotNeeded,
  onReopen,
  onOpenOrder,
}: {
  item: ReminderItem;
  busy: boolean;
  onMessage: () => void;
  onSnooze: () => void;
  onNotNeeded: () => void;
  onReopen: () => void;
  onOpenOrder: (id: number) => void;
}) {
  const car = carName(item.car);
  const last = item.last_service;
  return (
    <section className="space-y-3 rounded-3xl border border-border bg-card p-5" data-testid="reminder-card">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">
            {item.car.plate}
            {car && <span className="font-normal text-muted-foreground"> · {car}</span>}
          </h2>
          <p className="text-sm">
            <strong>{item.rule.name}</strong> · {dueHeadline(item)}
          </p>
        </div>
        {item.urgency === "overdue" ? <StatusChip tone="danger">Vencido</StatusChip> : <StatusChip tone="alert">Vence logo</StatusChip>}
      </div>

      <div className="space-y-1 text-sm text-muted-foreground">
        <p>
          Última vez: {formatDateBR(last.date)}
          {last.km != null && ` com ${formatKm(last.km)}`} (OS #{last.service_order_id}: {last.description})
        </p>
        {dueReason(item) && <p>{dueReason(item)}</p>}
        <p>
          Cliente: {item.client ? item.client.name : "sem cliente cadastrado"}
          {item.client && !item.client.phone && " (sem telefone)"}
        </p>
        {item.in_shop_order_id && (
          <p className="text-warning">
            O carro está na oficina agora:{" "}
            <button type="button" className="underline" onClick={() => onOpenOrder(item.in_shop_order_id!)}>
              OS #{item.in_shop_order_id}
            </button>
            . Dá para oferecer o serviço por lá.
          </p>
        )}
        {item.state?.status === "snoozed" && item.state.snoozed_until && <p>Adiado até {formatDateBR(item.state.snoozed_until)}.</p>}
        {item.state?.status === "reminded" && (
          <p>
            Lembrado em {new Date(item.state.updated_at).toLocaleDateString("pt-BR")}
            {item.state.updated_by_name && ` por ${item.state.updated_by_name}`}
            {item.state.note && `: ${item.state.note}`}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(item.view === "to_remind" || item.view === "snoozed") && (
          <Button className="h-10 bg-brand text-brand-foreground hover:bg-brand/90" onClick={onMessage} disabled={busy}>
            <MessageCircle className="mr-2 h-4 w-4" />
            Mandar mensagem
          </Button>
        )}
        {item.view === "reminded" && (
          <Button variant="outline" className="h-10" onClick={onMessage} disabled={busy}>
            Lembrar de novo
          </Button>
        )}
        {item.view === "to_remind" && (
          <>
            <Button variant="outline" className="h-10" onClick={onSnooze} disabled={busy}>
              Adiar
            </Button>
            <Button variant="outline" className="h-10" onClick={onNotNeeded} disabled={busy}>
              Não precisa
            </Button>
          </>
        )}
        {item.view !== "to_remind" && (
          <Button variant="ghost" className="h-10" onClick={onReopen} disabled={busy}>
            {item.view === "snoozed" ? "Voltar para a lista" : "Desfazer"}
          </Button>
        )}
        {busy && <Loader2 className="h-5 w-5 animate-spin self-center" />}
      </div>
    </section>
  );
}

function MessageSheet({
  item,
  workshop,
  onClose,
  onReminded,
}: {
  item: ReminderItem | null;
  workshop: string | null | undefined;
  onClose: () => void;
  onReminded: (note: string) => Promise<void>;
}) {
  return (
    <Sheet open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Mensagem para {item?.client?.name ?? "o cliente"}</SheetTitle>
          <SheetDescription>
            Revise e mude o que quiser. O WhatsApp abre com o texto pronto e você aperta enviar lá. Nada sai sozinho.
          </SheetDescription>
        </SheetHeader>
        {item && <MessageBody key={item.key} item={item} workshop={workshop} onReminded={onReminded} />}
      </SheetContent>
    </Sheet>
  );
}

function MessageBody({
  item,
  workshop,
  onReminded,
}: {
  item: ReminderItem;
  workshop: string | null | undefined;
  onReminded: (note: string) => Promise<void>;
}) {
  const [text, setText] = useState(() => buildMessage(item, workshop));
  const [note, setNote] = useState("");
  const [opened, setOpened] = useState(false);
  const phone = item.client?.phone ?? null;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Mensagem copiada.");
      setOpened(true);
    } catch {
      toast.error("Não consegui copiar. Selecione o texto e copie na mão.");
    }
  };

  return (
    <div className="space-y-4 px-4 pb-8">
      <textarea aria-label="Mensagem" value={text} onChange={(e) => setText(e.target.value)} className={`${textAreaClass} min-h-[140px]`} />

      {!phone && (
        <p className="text-sm text-warning">Esse cliente está sem telefone no cadastro. Dá para copiar a mensagem e mandar por onde preferir.</p>
      )}

      <div className="flex flex-wrap gap-2">
        {phone && (
          <a
            href={reminderWhatsappUrl(phone, text)}
            target="_blank"
            rel="noreferrer"
            onClick={() => setOpened(true)}
            className="inline-flex h-11 items-center rounded-md bg-brand px-4 text-sm font-medium text-brand-foreground hover:bg-brand/90"
          >
            <MessageCircle className="mr-2 h-4 w-4" />
            Abrir no WhatsApp
          </a>
        )}
        <Button variant="outline" className="h-11" onClick={copy}>
          <Copy className="mr-2 h-4 w-4" />
          Copiar mensagem
        </Button>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <label className="text-sm font-medium" htmlFor="reminder-note">
          Anotação (opcional)
        </label>
        <input
          id="reminder-note"
          className={fieldClassCompact}
          maxLength={300}
          placeholder="Ex: disse que passa semana que vem"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <Button
          className={`h-11 w-full ${opened ? "bg-brand text-brand-foreground hover:bg-brand/90" : ""}`}
          variant={opened ? "default" : "outline"}
          onClick={() => onReminded(note.trim())}
        >
          Já mandei, marcar como lembrado
        </Button>
      </div>
    </div>
  );
}

function SnoozeSheet({
  item,
  today,
  onClose,
  onSnooze,
}: {
  item: ReminderItem | null;
  today: string;
  onClose: () => void;
  onSnooze: (date: string) => Promise<void>;
}) {
  return (
    <Sheet open={item !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Adiar {item?.rule.name.toLowerCase()} do {item?.car.plate}</SheetTitle>
          <SheetDescription>O cliente some da lista e volta sozinho nesse dia.</SheetDescription>
        </SheetHeader>
        {item && today && <SnoozeBody key={item.key} today={today} onSnooze={onSnooze} />}
      </SheetContent>
    </Sheet>
  );
}

function SnoozeBody({ today, onSnooze }: { today: string; onSnooze: (date: string) => Promise<void> }) {
  const [date, setDate] = useState(() => addDaysISO(today, 30));
  return (
    <div className="space-y-4 px-4 pb-8">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SNOOZE_OPTIONS.map((o) => (
          <Button key={o.days} variant="outline" className="h-11" onClick={() => onSnooze(addDaysISO(today, o.days))}>
            {o.label}
          </Button>
        ))}
      </div>
      <label className="block text-sm">
        Ou escolha o dia
        <br />
        <input type="date" className={fieldClassCompact} min={addDaysISO(today, 1)} value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <Button className="h-11 w-full bg-brand text-brand-foreground hover:bg-brand/90" disabled={!date || date <= today} onClick={() => onSnooze(date)}>
        Adiar até {formatDateBR(date)}
      </Button>
    </div>
  );
}
