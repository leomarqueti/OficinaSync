import { Check, Clock, Loader2, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatBRL, urgencyInfo, type CareItem } from "@/lib/recommendations";

type Props = {
  item: CareItem;
  /** Prévia do escritório: mostra os botões, mas não responde. */
  preview?: boolean;
  canAnswer?: boolean;
  busy?: boolean;
  onAnswer?: (decision: "approve" | "decline") => void;
  onOpenPhoto?: (url: string) => void;
};

/**
 * Um item do "relatório de cuidado" como o cliente vê: foto, o que foi visto, por que vale cuidar,
 * quanto custa e duas escolhas do mesmo tamanho. Nada de contagem regressiva, nada de "última chance".
 */
export function CareItemCard({ item, preview, canAnswer = true, busy, onAnswer, onOpenPhoto }: Props) {
  const urgency = urgencyInfo[item.urgency];
  const approved = item.status === "approved";
  const declined = item.status === "declined";
  const answerable = preview || canAnswer;

  return (
    <article
      data-testid="care-item"
      className={cn(
        "overflow-hidden rounded-3xl border bg-white/[0.03] transition-colors",
        approved ? "border-brand/40" : "border-white/10",
      )}
    >
      {item.photo_url && (
        <button
          type="button"
          className="block w-full cursor-zoom-in"
          onClick={() => item.photo_url && onOpenPhoto?.(item.photo_url)}
          aria-label={`Ver foto: ${item.title}`}
        >
          <img
            src={item.photo_url}
            alt={item.title}
            className="h-48 w-full object-cover"
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        </button>
      )}

      <div className="space-y-3 p-4">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold", urgency.className)}>
          <span className={cn("h-2 w-2 rounded-full", urgency.dot)} aria-hidden="true" />
          {urgency.clientLabel}
        </span>

        <h3 className="text-lg font-semibold normal-case leading-snug text-white">{item.title}</h3>
        {item.text && <p className="text-sm leading-relaxed text-white/75">{item.text}</p>}

        <div className="flex items-end justify-between gap-3">
          {item.checked_by ? (
            <p className="flex items-center gap-1.5 text-xs text-white/60">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Conferido por {item.checked_by}
            </p>
          ) : (
            <span />
          )}
          <p className="text-xl font-bold text-white">{formatBRL(item.price)}</p>
        </div>

        {answerable ? (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              disabled={busy || preview}
              aria-pressed={approved}
              onClick={() => onAnswer?.("approve")}
              className={cn(
                "flex min-h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold transition-colors disabled:cursor-default",
                approved ? "border-brand bg-brand text-brand-foreground" : "border-white/20 text-white hover:border-white/40",
              )}
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : approved ? <Check className="h-4 w-4" /> : null}
              {approved ? "Vou fazer" : "Quero fazer"}
            </button>
            <button
              type="button"
              disabled={busy || preview}
              aria-pressed={declined}
              onClick={() => onAnswer?.("decline")}
              className={cn(
                "flex min-h-12 items-center justify-center gap-2 rounded-2xl border text-sm font-semibold transition-colors disabled:cursor-default",
                declined ? "border-white/40 bg-white/15 text-white" : "border-white/20 text-white/80 hover:border-white/40",
              )}
            >
              {declined && <Clock className="h-4 w-4" />}
              {declined ? "Fica pra depois" : "Agora não"}
            </button>
          </div>
        ) : (
          <p className="text-sm font-semibold text-white/70">
            {approved ? "Você aprovou este item." : declined ? "Você deixou para depois." : "A oficina vai combinar com você."}
          </p>
        )}
      </div>
    </article>
  );
}
