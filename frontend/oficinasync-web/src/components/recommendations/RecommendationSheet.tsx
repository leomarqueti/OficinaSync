import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Camera, ImageIcon, Loader2 } from "lucide-react";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { BigButton, TextAreaField, TextField } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { compressImage } from "@/lib/imageCompression";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { URGENCIES, urgencyInfo, type Recommendation, type Urgency } from "@/lib/recommendations";

type Props = {
  orderId: number;
  open: boolean;
  /** Presente = editar um rascunho; ausente = anotar um novo. */
  editing?: Recommendation | null;
  onClose: () => void;
  onSaved: () => Promise<void> | void;
};

/**
 * O mecânico anota o que mais o carro precisa: o que é, foto, nota curta e urgência.
 * O preço e a conversa com o cliente ficam com o escritório.
 */
export function RecommendationSheet({ orderId, open, editing, onClose, onSaved }: Props) {
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [urgency, setUrgency] = useState<Urgency | null>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTitle(editing?.title ?? "");
    setNote(editing?.mechanic_note ?? "");
    setUrgency(editing?.urgency ?? null);
    setPhoto(null);
    setPhotoPreview(editing?.photo_url ?? null);
  }, [open, editing]);

  useEffect(() => {
    if (!photo) return;
    const url = URL.createObjectURL(photo);
    setPhotoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  const missing = !title.trim() ? "Diga o que é" : !urgency ? "Escolha a urgência" : !photoPreview ? "Tire uma foto" : null;

  const submit = async () => {
    if (missing || !urgency) return;
    try {
      setSaving(true);
      const body = { title: title.trim(), mechanic_note: note.trim() || (editing ? null : undefined), urgency };
      const rec = editing
        ? await apiFetch<Recommendation>(`/service_orders/${orderId}/recommendations/${editing.recommendation_id}`, { method: "PATCH", json: body })
        : await apiFetch<Recommendation>(`/service_orders/${orderId}/recommendations`, { method: "POST", json: body });

      if (photo) {
        const formData = new FormData();
        formData.append("file", await compressImage(photo));
        await apiFetch(`/service_orders/${orderId}/recommendations/${rec.recommendation_id}/photo`, { method: "POST", body: formData });
      }

      toast.success(editing ? "Anotação atualizada." : "Anotado! O escritório vai pôr o preço e oferecer ao cliente.");
      onClose();
      await onSaved();
    } catch {
      // apiFetch já mostrou o erro
    } finally {
      setSaving(false);
    }
  };

  const photoInput = (id: string, label: string, icon: ReactNode, capture: boolean) => (
    <label
      htmlFor={id}
      className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-3 text-sm font-semibold"
    >
      {icon}
      {label}
      <input
        id={id}
        type="file"
        accept="image/*"
        {...(capture ? { capture: "environment" as const } : {})}
        className="sr-only"
        onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
      />
    </label>
  );

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-3xl">
        <SheetHeader>
          <SheetTitle>{editing ? "Editar anotação" : "O que mais o carro precisa?"}</SheetTitle>
          <SheetDescription>
            Anote só o que você conferiu no carro. O escritório põe o preço e explica pro cliente, que decide sem pressão.
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-5 px-4 pb-8">
          <TextField
            id="rec-title"
            label="O que é"
            placeholder="Ex: Lâmpada de freio queimada"
            maxLength={150}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          <div className="space-y-2">
            <p className="text-sm font-semibold text-white/80">Foto do que você viu</p>
            {photoPreview && (
              <img src={photoPreview} alt="Foto do item" className="h-40 w-full rounded-2xl border border-white/10 object-cover" />
            )}
            <div className="flex gap-2">
              {photoInput("rec-photo-camera", photoPreview ? "Trocar foto" : "Tirar foto", <Camera className="h-5 w-5" />, true)}
              {photoInput("rec-photo-gallery", "Galeria", <ImageIcon className="h-5 w-5" />, false)}
            </div>
          </div>

          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-white/80">Urgência</legend>
            <div className="grid gap-2">
              {URGENCIES.map((u) => (
                <button
                  key={u}
                  type="button"
                  aria-pressed={urgency === u}
                  onClick={() => {
                    haptic();
                    setUrgency(u);
                  }}
                  className={cn(
                    "flex min-h-14 items-center gap-3 rounded-2xl border px-4 text-left transition-colors",
                    urgency === u ? urgencyInfo[u].className : "border-white/12 bg-white/[0.03] text-white/80",
                  )}
                >
                  <span className={cn("h-3.5 w-3.5 shrink-0 rounded-full", urgencyInfo[u].dot)} aria-hidden="true" />
                  <span>
                    <span className="block font-semibold">{urgencyInfo[u].label}</span>
                    <span className="block text-xs opacity-80">{urgencyInfo[u].hint}</span>
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <TextAreaField
            id="rec-note"
            label="Nota curta (só a equipe vê)"
            placeholder="Ex: lado esquerdo, conferi com o pedal"
            maxLength={1000}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />

          <BigButton disabled={Boolean(missing) || saving} hint={missing ?? undefined} onClick={submit} icon={saving ? <Loader2 className="animate-spin" /> : undefined}>
            {editing ? "Salvar" : "Anotar"}
          </BigButton>
        </div>
      </SheetContent>
    </Sheet>
  );
}
