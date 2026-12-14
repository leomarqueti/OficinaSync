import { useId, useRef, useState } from "react";
import { toast } from "sonner";
import { Camera, Loader2 } from "lucide-react";
import { Avatar, type Face } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import { AVATAR_MAX_SIDE } from "@/lib/avatar";
import { compressImage } from "@/lib/imageCompression";

type Props = {
  face: Face;
  /** Avisado depois de trocar ou tirar a foto, com o rosto novo. */
  onChanged: (face: Face) => void;
  size?: "md" | "lg";
  /** Mostra o texto "Trocar foto"/"Tirar foto" ao lado (Configurações). */
  withLabels?: boolean;
};

/** Toca no rosto → câmera (no celular) ou arquivo. A foto é reduzida no aparelho antes de subir. */
export function AvatarPicker({ face, onChanged, size = "md", withLabels = false }: Props) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const pick = () => inputRef.current?.click();

  const upload = async (raw: File | undefined) => {
    if (!raw) return;
    try {
      setBusy(true);
      const file = await compressImage(raw, { maxDimension: AVATAR_MAX_SIDE, skipBelowBytes: 150_000 });
      const form = new FormData();
      form.append("file", file);
      const next = await apiFetch<Face>(`/users/${face.user_id}/avatar`, { method: "POST", body: form });
      toast.success("Foto salva!");
      onChanged(next);
    } catch {
      // apiFetch já mostrou o toast
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const remove = async () => {
    try {
      setBusy(true);
      const next = await apiFetch<Face>(`/users/${face.user_id}/avatar`, { method: "DELETE" });
      toast.success("Foto removida.");
      onChanged(next);
    } catch {
      // apiFetch já mostrou o toast
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        onClick={pick}
        disabled={busy}
        aria-label={face.avatar_url ? `Trocar a foto de ${face.name}` : `Pôr foto de ${face.name}`}
        className="relative rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        <Avatar face={face} size={size} />
        <span className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full bg-brand text-brand-foreground ring-2 ring-background">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
        </span>
      </button>
      <input
        id={inputId}
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="user"
        className="hidden"
        onChange={(e) => upload(e.target.files?.[0])}
      />
      {withLabels && (
        <div className="flex flex-col items-start gap-1 text-sm">
          <button type="button" onClick={pick} disabled={busy} className="font-semibold text-brand">
            {face.avatar_url ? "Trocar foto" : "Pôr foto"}
          </button>
          {face.avatar_url && (
            <button type="button" onClick={remove} disabled={busy} className="text-muted-foreground hover:text-foreground">
              Tirar foto
            </button>
          )}
        </div>
      )}
    </div>
  );
}
