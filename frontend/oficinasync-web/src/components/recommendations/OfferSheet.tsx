import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BigButton, TextAreaField, TextField } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { parseMoneyBR } from "@/lib/money";
import {
  formatBRL,
  offerMissing,
  suggestClientText,
  urgencyInfo,
  type Recommendation,
} from "@/lib/recommendations";
import { CareItemCard } from "./CareItemCard";

type Props = {
  orderId: number;
  rec: Recommendation | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

/** Escritório: preço + explicação simples, com a prévia de como o cliente vai ver. */
export function OfferSheet({ orderId, rec, onClose, onSaved }: Props) {
  const [price, setPrice] = useState("");
  const [text, setText] = useState("");
  const [saving, setSaving] = useState<"save" | "offer" | null>(null);

  useEffect(() => {
    if (!rec) return;
    setPrice(rec.price !== null ? String(rec.price).replace(".", ",") : "");
    setText(suggestClientText(rec));
  }, [rec]);

  if (!rec) return null;

  const priceValue = price.trim() === "" ? null : parseMoneyBR(price);
  const priceInvalid = price.trim() !== "" && priceValue === null;
  const missing = priceInvalid ? "Preço inválido" : offerMissing(priceValue, text);
  const alreadyWithClient = rec.status === "offered";

  const save = async (andOffer: boolean) => {
    try {
      setSaving(andOffer ? "offer" : "save");
      await apiFetch(`/service_orders/${orderId}/recommendations/${rec.recommendation_id}`, {
        method: "PATCH",
        json: { price: priceValue, client_text: text.trim() || null },
      });
      if (andOffer) {
        await apiFetch(`/service_orders/${orderId}/recommendations/${rec.recommendation_id}/offer`, { method: "POST" });
        toast.success("Liberado! Já aparece na página do cliente.");
      } else {
        toast.success("Salvo.");
      }
      onClose();
      await onSaved();
    } catch {
      // apiFetch já mostrou o erro
    } finally {
      setSaving(null);
    }
  };

  return (
    <Sheet open={rec !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>Oferecer ao cliente</SheetTitle>
          <SheetDescription>
            Explique como se estivesse mostrando o carro pra ele: o que viu e por que vale cuidar. Sem exagerar a urgência.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-8">
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-sm">
            <p className="font-semibold">{rec.title}</p>
            <p className="mt-1 text-white/70">
              {urgencyInfo[rec.urgency].label}
              {rec.created_by_name ? ` · anotado por ${rec.created_by_name}` : ""}
            </p>
            {rec.mechanic_note && <p className="mt-2 text-white/80">Nota do mecânico: {rec.mechanic_note}</p>}
          </div>

          <TextField
            id="offer-price"
            label="Preço total (peça + mão de obra)"
            inputMode="decimal"
            placeholder="Ex: 45,00"
            value={price}
            error={priceInvalid ? "Use só números, ex: 45,00" : undefined}
            onChange={(e) => setPrice(e.target.value)}
          />
          <TextAreaField
            id="offer-text"
            label="Explicação para o cliente"
            hint="Palavras simples. Ex: a luz de freio do lado esquerdo está queimada; quem vem atrás não vê quando você freia."
            maxLength={1000}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />

          {!missing && priceValue !== null && (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-white/80">Assim o cliente vai ver</p>
              <CareItemCard
                item={{
                  recommendation_id: rec.recommendation_id,
                  title: rec.title,
                  text: text.trim(),
                  urgency: rec.urgency,
                  status: "offered",
                  price: priceValue,
                  photo_url: rec.photo_url,
                  checked_by: rec.created_by_name?.split(/\s+/)[0] ?? null,
                }}
                preview
              />
              <p className="text-xs text-white/60">Total deste item: {formatBRL(priceValue)}</p>
            </div>
          )}

          {alreadyWithClient ? (
            <BigButton disabled={Boolean(missing) || saving !== null} hint={missing ?? undefined} onClick={() => save(false)}>
              {saving && <Loader2 className="animate-spin" />}
              Salvar mudanças
            </BigButton>
          ) : (
            <>
              <BigButton disabled={Boolean(missing) || saving !== null} hint={missing ?? undefined} onClick={() => save(true)}>
                {saving === "offer" && <Loader2 className="animate-spin" />}
                Liberar pro cliente
              </BigButton>
              <BigButton variant="secondary" disabled={priceInvalid || saving !== null} onClick={() => save(false)}>
                {saving === "save" && <Loader2 className="animate-spin" />}
                Salvar sem liberar
              </BigButton>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
