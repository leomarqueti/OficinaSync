import { ArrowLeft } from "lucide-react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { DictationButton } from "@/components/guided-open/DictationButton";
import { PhoneField } from "@/components/fields/PhoneField";
import { AlertBanner, BigButton, PageHeader, TextAreaField, TextField, fieldClass } from "@/components/kit";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { ApiError, apiFetch } from "@/lib/api";
import { normalizePlate, type OpenOrderMatch, type PlateMatch } from "@/lib/guidedOpen";
import {
  buildJoinPayload,
  buildPreOpenPayload,
  emptyOfficeForm,
  officeMissing,
  officeView,
  timeLabel,
  type OfficeForm,
} from "@/lib/preOpen";
import { isValidPlate } from "@/lib/validators";
import { nextHint } from "@/lib/wizardMissing";
import { cn } from "@/lib/utils";

function carName(car: { brand: string | null; model: string | null; year: number | null }): string {
  return [car.brand, car.model, car.year].filter(Boolean).join(" ") || "Carro";
}

/**
 * Escritório anota o carro numa tela só: placa (obrigatória), cliente, o que ele pediu.
 * Se o mecânico já começou esse carro, a mesma tela junta o cliente na OS dele — nunca abre outra.
 */
export function PreOpenPage() {
  useDarkTheme();
  const navigate = useNavigate();
  const [form, setForm] = useState<OfficeForm>(emptyOfficeForm);
  const [matches, setMatches] = useState<PlateMatch[] | null>(null);
  const [orders, setOrders] = useState<OpenOrderMatch[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [saving, setSaving] = useState(false);

  const plate = normalizePlate(form.plate);
  const valid = isValidPlate(form.plate);
  const patch = (p: Partial<OfficeForm>) => setForm((f) => ({ ...f, ...p }));

  useEffect(() => {
    setMatches(null);
    setOrders(null);
    setFailed(false);
    if (!valid) return;
    let alive = true;
    const handle = setTimeout(() => {
      Promise.all([
        apiFetch<PlateMatch[]>(`/cars/by-plate/${plate}`, { silent: true }),
        apiFetch<OpenOrderMatch[]>(`/service_orders/open-by-plate/${plate}`, { silent: true }),
      ])
        .then(([cars, open]) => {
          if (!alive) return;
          setMatches(cars);
          setOrders(open);
          // carro com dono: já sugere o dono (um toque em "Outro cliente" troca)
          const only = cars.length === 1 ? cars[0] : null;
          if (only?.owner) setForm((f) => (f.clientId == null && !f.name ? { ...f, clientId: only.owner!.client_id } : f));
        })
        .catch(() => alive && setFailed(true));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [plate, valid, attempt]);

  const loaded = valid && matches !== null && orders !== null;
  const view = loaded ? officeView(orders) : null;
  const selectedCar =
    matches?.find((m) => m.car_id === form.carId) ?? (matches?.length === 1 ? matches[0] : null);
  const owner = selectedCar?.owner ?? null;
  const missing = officeMissing(form, matches);

  const save = async () => {
    if (!view) return;
    setSaving(true);
    try {
      if (view.kind === "join") {
        const body = buildJoinPayload(form, view.order);
        if (body) await apiFetch(`/service_orders/${view.order.service_order_id}/complete-data`, { method: "PATCH", json: body, silent: true });
        toast.success(`Juntado na OS #${view.order.service_order_id}`);
        navigate(`/os/${view.order.service_order_id}`);
        return;
      }
      const res = await apiFetch<{ service_order_id: number }>("/service_orders/pre-open", {
        method: "POST",
        json: buildPreOpenPayload(form, matches),
        silent: true,
      });
      toast.success(`Carro anotado (OS #${res.service_order_id})`, {
        description: "Quando o mecânico digitar essa placa, a OS aparece pra ele completar com as fotos.",
        duration: 8000,
      });
      navigate("/dashboard");
    } catch (err) {
      // alguém abriu esse carro enquanto você digitava: recarrega e mostra a OS pra juntar
      if (err instanceof ApiError && err.status === 409) {
        toast.error(err.message);
        setAttempt((n) => n + 1);
      } else if (err instanceof Error) {
        toast.error(err.message || "Não deu pra salvar. Tente de novo.");
      }
    } finally {
      setSaving(false);
    }
  };

  const clientFields = (
    <>
      {owner && (form.clientId === owner.client_id ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-brand/40 bg-brand/10 p-4">
          <p className="text-base">
            Cliente: <b className="text-brand">{owner.name}</b> (dono do carro)
          </p>
          <button
            type="button"
            className="min-h-11 rounded-lg border border-white/20 px-3 text-sm font-semibold"
            onClick={() => patch({ clientId: null })}
          >
            Outro cliente
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="min-h-11 self-start rounded-lg border border-brand/40 px-3 text-sm font-semibold text-brand"
          onClick={() => patch({ clientId: owner.client_id, name: "", phone: "" })}
        >
          É do {owner.name}
        </button>
      ))}
      {form.clientId == null && (
        <>
          <TextField
            id="pre-client-name"
            label="Nome do cliente"
            autoComplete="off"
            value={form.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="Ex.: Seu João"
          />
          <PhoneField value={form.phone} onChange={(phone) => patch({ phone })} optional />
        </>
      )}
    </>
  );

  const requestField = (
    <div className="flex flex-col gap-2">
      <TextAreaField
        id="pre-request"
        label="O que o cliente pediu"
        rows={3}
        maxLength={500}
        value={form.request}
        onChange={(e) => patch({ request: e.target.value })}
        placeholder="Ex.: trocar o sensor de nível"
      />
      <DictationButton onText={(text) => setForm((f) => ({ ...f, request: f.request ? `${f.request} ${text}` : text }))} />
    </div>
  );

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 px-4 pb-32 pt-5">
      <PageHeader
        title="Anotar carro"
        subtitle="Só a placa é obrigatória. O mecânico completa com KM e fotos."
        leading={
          <button type="button" aria-label="Voltar" className="flex h-12 w-12 items-center justify-center" onClick={() => navigate("/dashboard")}>
            <ArrowLeft />
          </button>
        }
      />

      <div className="flex flex-col gap-1.5">
        <label htmlFor="pre-plate" className="text-sm font-semibold text-white/80">
          Placa do carro
        </label>
        <input
          id="pre-plate"
          autoFocus
          autoComplete="off"
          maxLength={8}
          value={form.plate}
          // mudou a placa: carro e dono sugeridos deixam de valer; o que foi digitado do cliente fica
          onChange={(e) => {
            const value = e.target.value.toUpperCase();
            setForm((f) => ({ ...f, plate: value, carId: null, clientId: null }));
          }}
          placeholder="ABC1D23"
          className={cn(fieldClass, "h-16 text-center font-display text-3xl uppercase tracking-[0.2em]")}
        />
      </div>

      {valid && !loaded && !failed && <p className="text-center text-base text-white/70">Procurando essa placa…</p>}
      {failed && (
        <AlertBanner actionLabel="Tentar de novo" onAction={() => setAttempt((n) => n + 1)}>
          Não deu pra verificar a placa (internet?).
        </AlertBanner>
      )}

      {view?.kind === "noted" && (
        <div className="flex flex-col gap-3 rounded-2xl border-2 border-brand/50 bg-brand/10 p-4" data-testid="already-noted">
          <p className="text-lg font-semibold">
            Esse carro já foi anotado na OS #{view.order.service_order_id} ({timeLabel(view.order.created_at)}).
          </p>
          <p className="text-base text-white/80">
            {view.order.client ? `Cliente: ${view.order.client.name}. ` : ""}Está esperando o mecânico completar.
          </p>
          <BigButton onClick={() => navigate(`/os/${view.order.service_order_id}`)}>Ver a OS #{view.order.service_order_id}</BigButton>
        </div>
      )}

      {view?.kind === "join" && (
        <>
          <div className="rounded-2xl border-2 border-brand/50 bg-brand/10 p-4" data-testid="join-order">
            <p className="text-sm font-bold uppercase tracking-wide text-brand">O mecânico já começou esse carro</p>
            <p className="mt-2 text-lg font-semibold">
              {carName(view.order.car)} · OS #{view.order.service_order_id}
            </p>
            <p className="text-base text-white/80">
              Aberta por {view.order.opened_by.name.split(" ")[0]} {timeLabel(view.order.created_at)}
              {view.order.has_checkin ? ", com as fotos de entrada." : "."}
            </p>
            {view.order.client && <p className="mt-1 text-base text-white/80">Cliente na OS: {view.order.client.name}</p>}
          </div>
          {!view.order.client && clientFields}
          {!view.order.car.model && (
            <TextField id="pre-model" label="Modelo (se souber)" value={form.model} onChange={(e) => patch({ model: e.target.value })} placeholder="Ex.: Fiesta" />
          )}
          {requestField}
          <BigButton size="hero" disabled={saving || missing.length > 0} onClick={save}>
            {saving ? "Juntando…" : `Juntar com a OS #${view.order.service_order_id}`}
          </BigButton>
          {missing.length > 0 && <p className="text-center text-sm text-warning">{nextHint(missing)}</p>}
        </>
      )}

      {view?.kind === "new" && (
        <>
          {matches && matches.length > 1 ? (
            <div className="flex flex-col gap-2">
              <p className="text-base font-semibold text-white/80">Essa placa aparece mais de uma vez. Qual é?</p>
              {matches.map((m) => (
                <button
                  key={m.car_id}
                  type="button"
                  onClick={() => patch({ carId: m.car_id, clientId: m.owner?.client_id ?? null })}
                  className={cn(
                    "min-h-14 rounded-2xl border px-4 text-left text-base font-semibold",
                    form.carId === m.car_id ? "border-brand bg-brand/10" : "border-white/10 bg-white/[0.05]",
                  )}
                >
                  {carName(m)}
                  {m.owner ? ` — ${m.owner.name}` : ""}
                </button>
              ))}
            </div>
          ) : selectedCar ? (
            <p className="rounded-2xl border border-white/10 bg-white/[0.05] p-4 text-base">
              Carro já cadastrado: <b>{carName(selectedCar)}</b>
              {selectedCar.color ? ` ${selectedCar.color.toLowerCase()}` : ""}
            </p>
          ) : (
            <TextField
              id="pre-model"
              label="Modelo (se souber)"
              value={form.model}
              onChange={(e) => patch({ model: e.target.value })}
              placeholder="Ex.: Fiesta"
            />
          )}
          {clientFields}
          {requestField}
          <BigButton size="hero" disabled={saving || missing.length > 0} onClick={save}>
            {saving ? "Anotando…" : "Anotar carro"}
          </BigButton>
          {missing.length > 0 && <p className="text-center text-sm text-warning">{nextHint(missing)}</p>}
        </>
      )}
    </div>
  );
}
