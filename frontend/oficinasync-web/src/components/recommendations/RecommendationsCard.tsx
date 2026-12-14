import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Clock, HeartHandshake, MessageCircle, Pencil, Plus, RotateCcw, Tag, Trash2, Undo2 } from "lucide-react";
import { StatusChip } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import {
  formatBRL,
  statusInfo,
  teamSummary,
  urgencyInfo,
  whatsappCareUrl,
  type Recommendation,
  type RecommendationList,
} from "@/lib/recommendations";
import { OfferSheet } from "./OfferSheet";
import { RecommendationSheet } from "./RecommendationSheet";

type Props = {
  orderId: number;
  publicUrl: string;
  clientPhone?: string | null;
  clientName?: string | null;
  carName: string;
  onOpenPhoto: (url: string, label: string) => void;
};

/**
 * "O que mais o carro precisa": o mecânico anota com foto e urgência, o escritório põe preço e libera,
 * o cliente escolhe item por item na página dele. Fica na tela da OS, abaixo das etapas.
 */
export function RecommendationsCard({ orderId, publicUrl, clientPhone, clientName, carName, onOpenPhoto }: Props) {
  const [data, setData] = useState<RecommendationList | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [editing, setEditing] = useState<Recommendation | null>(null);
  const [offering, setOffering] = useState<Recommendation | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);
  const [busy, setBusy] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await apiFetch<RecommendationList>(`/service_orders/${orderId}/recommendations`));
    } catch {
      // apiFetch já avisou; o cartão some até a próxima tentativa
    }
  }, [orderId]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return null;

  const { items, previous_declined: previous, can, totals } = data;
  const summary = teamSummary(items);
  const visibleToClient = items.filter((i) => i.status === "offered" || i.status === "approved" || i.status === "declined");
  const base = `/service_orders/${orderId}/recommendations`;

  const act = async (rec: Pick<Recommendation, "recommendation_id">, path: string, body: unknown, ok: string) => {
    haptic();
    setBusy(rec.recommendation_id);
    try {
      await apiFetch(`${base}${path}`, { method: "POST", json: body ?? {} });
      toast.success(ok);
      await load();
    } catch {
      // apiFetch mostra o erro
    } finally {
      setBusy(null);
    }
  };

  const remove = async (rec: Recommendation) => {
    setBusy(rec.recommendation_id);
    try {
      await apiFetch(`${base}/${rec.recommendation_id}`, { method: "DELETE" });
      toast.success("Apagado");
      setConfirmDelete(null);
      await load();
    } catch {
      // apiFetch mostra o erro
    } finally {
      setBusy(null);
    }
  };

  if (items.length === 0 && previous.length === 0 && !can.create) return null;

  const smallBtn =
    "inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 px-3 text-xs font-semibold text-white/85 hover:border-white/35 disabled:opacity-50";

  return (
    <section aria-labelledby="recs-title" className="rounded-3xl border border-white/10 bg-white/[0.03] p-4">
      <header className="flex items-start justify-between gap-3">
        <div>
          <h2 id="recs-title" className="flex items-center gap-2 text-base font-semibold normal-case text-white">
            <HeartHandshake className="h-4 w-4 text-brand" aria-hidden="true" />
            O que mais o carro precisa
          </h2>
          <p className="mt-1 text-xs text-white/60">
            {items.length === 0
              ? "Viu algo além do serviço? Anote com foto. O escritório põe o preço e o cliente escolhe."
              : [
                  summary.waitingOffice && `${summary.waitingOffice} esperando o escritório`,
                  summary.withClient && `${summary.withClient} com o cliente`,
                  summary.approved && `${summary.approved} aprovado${summary.approved > 1 ? "s" : ""}`,
                  summary.declined && `${summary.declined} pra depois`,
                ]
                  .filter(Boolean)
                  .join(" · ")}
          </p>
        </div>
        {totals.approved_total > 0 && (
          <p className="shrink-0 text-right text-xs text-white/60">
            Aprovado
            <span className="block text-base font-bold text-brand">{formatBRL(totals.approved_total)}</span>
          </p>
        )}
      </header>

      {items.length > 0 && (
        <ul className="mt-4 flex flex-col gap-3">
          {items.map((rec) => {
            const urgency = urgencyInfo[rec.urgency];
            const status = statusInfo[rec.status];
            const isBusy = busy === rec.recommendation_id;
            const answered = rec.status === "approved" || rec.status === "declined";
            return (
              <li key={rec.recommendation_id} data-testid="rec-item" className="rounded-2xl border border-white/10 p-3">
                <div className="flex gap-3">
                  {rec.photo_url ? (
                    <button
                      type="button"
                      onClick={() => onOpenPhoto(rec.photo_url as string, rec.title)}
                      className="h-16 w-16 shrink-0 overflow-hidden rounded-xl"
                      aria-label={`Ver foto: ${rec.title}`}
                    >
                      <img src={rec.photo_url} alt="" className="h-full w-full object-cover" />
                    </button>
                  ) : (
                    <div className="h-16 w-16 shrink-0 rounded-xl bg-white/5" aria-hidden="true" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold", urgency.className)}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", urgency.dot)} aria-hidden="true" />
                        {urgency.label}
                      </span>
                      <StatusChip tone={status.tone}>{status.label}</StatusChip>
                    </div>
                    <p className="mt-1 font-semibold leading-snug text-white">{rec.title}</p>
                    {rec.mechanic_note && <p className="text-xs text-white/60">{rec.mechanic_note}</p>}
                    <p className="mt-1 text-xs text-white/60">
                      {[
                        rec.created_by_name && `Anotado por ${rec.created_by_name}`,
                        rec.price !== null && formatBRL(rec.price),
                        rec.response_channel === "office" && answered && "respondido por telefone",
                        rec.from_previous_visit && "da visita anterior",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {rec.status === "draft" && can.edit_draft && (
                    <button type="button" className={smallBtn} onClick={() => setEditing(rec)}>
                      <Pencil className="h-3.5 w-3.5" /> Editar
                    </button>
                  )}
                  {(rec.status === "draft" || rec.status === "withdrawn") && can.price_and_offer && (
                    <button type="button" className={cn(smallBtn, "border-brand/50 text-brand")} onClick={() => setOffering(rec)}>
                      <Tag className="h-3.5 w-3.5" /> Preço e liberar
                    </button>
                  )}
                  {rec.status === "offered" && can.price_and_offer && (
                    <>
                      <button type="button" className={smallBtn} onClick={() => setOffering(rec)}>
                        <Pencil className="h-3.5 w-3.5" /> Ajustar
                      </button>
                      <button
                        type="button"
                        className={smallBtn}
                        disabled={isBusy}
                        onClick={() => act(rec, `/${rec.recommendation_id}/withdraw`, {}, "Tirado da página do cliente")}
                      >
                        <Undo2 className="h-3.5 w-3.5" /> Tirar da oferta
                      </button>
                    </>
                  )}
                  {(rec.status === "offered" || answered) && can.price_and_offer && (
                    <>
                      {rec.status !== "approved" && (
                        <button
                          type="button"
                          className={smallBtn}
                          disabled={isBusy}
                          onClick={() =>
                            act(rec, `/${rec.recommendation_id}/answer`, { decision: "approve" }, "Anotado: cliente aprovou. Já entrou nos serviços da OS.")
                          }
                        >
                          <Check className="h-3.5 w-3.5" /> Aprovou por telefone
                        </button>
                      )}
                      {rec.status !== "declined" && (
                        <button
                          type="button"
                          className={smallBtn}
                          disabled={isBusy}
                          onClick={() => act(rec, `/${rec.recommendation_id}/answer`, { decision: "decline" }, "Anotado: fica pra próxima visita")}
                        >
                          <Clock className="h-3.5 w-3.5" /> Ficou pra depois
                        </button>
                      )}
                    </>
                  )}
                  {(rec.status === "draft" || rec.status === "withdrawn") && (can.edit_draft || can.price_and_offer) &&
                    (confirmDelete === rec.recommendation_id ? (
                      <button
                        type="button"
                        className={cn(smallBtn, "border-danger/50 text-danger")}
                        disabled={isBusy}
                        onClick={() => remove(rec)}
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Confirmar: apagar
                      </button>
                    ) : (
                      <button type="button" className={smallBtn} onClick={() => setConfirmDelete(rec.recommendation_id)}>
                        <Trash2 className="h-3.5 w-3.5" /> Apagar
                      </button>
                    ))}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <div className="mt-4 flex flex-col gap-2 sm:flex-row">
        {can.create && (
          <button
            type="button"
            onClick={() => setNewOpen(true)}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl border border-dashed border-white/25 text-sm font-semibold text-white hover:border-white/45"
          >
            <Plus className="h-4 w-4" /> Anotar o que mais o carro precisa
          </button>
        )}
        {can.price_and_offer && visibleToClient.length > 0 && (
          <a
            href={whatsappCareUrl({ phone: clientPhone, clientName, carName, link: publicUrl, count: visibleToClient.length })}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-brand text-sm font-semibold text-brand-foreground"
          >
            <MessageCircle className="h-4 w-4" /> Mandar pro cliente no WhatsApp
          </a>
        )}
      </div>

      {previous.length > 0 && (
        <div className="mt-5 border-t border-white/10 pt-4">
          <p className="text-sm font-semibold text-white">Ficou pra depois na última visita</p>
          <p className="text-xs text-white/60">O cliente deixou para depois. Vale conferir de novo e lembrar com calma.</p>
          <ul className="mt-3 flex flex-col gap-2">
            {previous.map((p) => (
              <li key={p.recommendation_id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 p-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{p.title}</p>
                  <p className="text-xs text-white/60">
                    {urgencyInfo[p.urgency].label}
                    {p.declined_at && ` · ${new Date(p.declined_at).toLocaleDateString("pt-BR")}`}
                  </p>
                </div>
                {can.create && (
                  <button
                    type="button"
                    className={smallBtn}
                    disabled={busy === p.recommendation_id}
                    onClick={() => act(p, `/reoffer/${p.recommendation_id}`, {}, "Trazido para esta OS. Confira e atualize o preço.")}
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Oferecer de novo
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <RecommendationSheet
        orderId={orderId}
        open={newOpen || editing !== null}
        editing={editing}
        onClose={() => {
          setNewOpen(false);
          setEditing(null);
        }}
        onSaved={load}
      />
      <OfferSheet orderId={orderId} rec={offering} onClose={() => setOffering(null)} onSaved={load} />
    </section>
  );
}
