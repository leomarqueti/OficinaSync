import { Camera, Check, ImageIcon, Lock } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { PhotoFlash } from "@/components/motion/PhotoFlash";
import { haptic } from "@/lib/haptics";
import { areaPhotoKey, type ExitArea } from "@/lib/exitChecklist";
import { compressImage } from "@/lib/imageCompression";
import { canUseInAppCamera } from "@/lib/inAppCamera";
import { savePhoto } from "@/lib/photoStore";
import { cn } from "@/lib/utils";
import { InAppCamera } from "./InAppCamera";

function usePreview(file: File | null): string | null {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => (url ? URL.revokeObjectURL(url) : undefined), [url]);
  return url;
}

/**
 * Uma área do checklist de saída por tela: a orientação grande ("verifique o interior da frente…"),
 * a foto da área (câmera dentro da página, como nas fotos de saída) e os itens daquela área.
 * Tudo aqui é só da equipe: a foto vai pra etapa interna, não pro cliente.
 */
export function ExitAreaStep({
  area,
  position,
  total,
  photo,
  checked,
  scope,
  onPhoto,
  onToggle,
}: {
  area: ExitArea;
  position: number;
  total: number;
  photo: File | null;
  checked: string[];
  scope: string;
  onPhoto: (file: File) => void;
  onToggle: (key: string) => void;
}) {
  const [flashKey, setFlashKey] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraBlocked, setCameraBlocked] = useState(() => !canUseInAppCamera());
  const preview = usePreview(photo);

  const capture = async (file: File | null) => {
    if (!file) return;
    const compressed = await compressImage(file);
    haptic();
    setFlashKey((k) => k + 1);
    void savePhoto(areaPhotoKey(area.key), compressed, scope);
    onPhoto(compressed);
  };

  const shootLabel = photo ? `Refazer ${area.photoName}` : `Tirar ${area.photoName}`;
  const shootButtonClass = cn(
    "flex min-h-16 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl font-display text-xl font-extrabold uppercase",
    photo ? "border-2 border-white/20 text-white" : "bg-brand text-brand-foreground",
  );

  return (
    <div className="flex flex-col gap-4" data-area={area.key}>
      <div className="flex items-center justify-between text-xs font-bold tracking-widest text-white/60">
        <span>
          ÁREA {position} DE {total}
        </span>
        <span className="flex items-center gap-1">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Só a equipe vê
        </span>
      </div>

      <p className="rounded-2xl border border-brand/40 bg-brand/10 p-4 text-lg font-semibold leading-snug">{area.instruction}</p>

      {area.photo && (
        <div className="flex flex-col gap-2">
          <div className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-2xl border-2 border-white/10 bg-white/[0.04]">
            {preview ? (
              <img src={preview} alt={area.photoName} className="absolute inset-0 h-full w-full object-cover" />
            ) : (
              <div className="flex flex-col items-center gap-2 px-6 text-center text-white/60">
                <Camera className="h-10 w-10" aria-hidden="true" />
                <span className="text-sm">{area.photoHint}</span>
              </div>
            )}
            <PhotoFlash flashKey={flashKey} />
          </div>
          {cameraBlocked ? (
            <label className={shootButtonClass}>
              <Camera className="h-6 w-6" aria-hidden="true" />
              {shootLabel}
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => capture(e.target.files?.[0] ?? null)} />
            </label>
          ) : (
            <button type="button" className={shootButtonClass} onClick={() => setCameraOpen(true)}>
              <Camera className="h-6 w-6" aria-hidden="true" />
              {shootLabel}
            </button>
          )}
          <label className="flex min-h-12 cursor-pointer items-center justify-center gap-2 text-sm font-semibold text-white/70 underline-offset-4 hover:underline">
            <ImageIcon className="h-4 w-4" aria-hidden="true" /> Escolher da galeria
            <input type="file" accept="image/*" className="sr-only" onChange={(e) => capture(e.target.files?.[0] ?? null)} />
          </label>
        </div>
      )}

      <div className="flex flex-col gap-2">
        {area.items.map((item) => {
          const on = checked.includes(item.key);
          return (
            <button
              key={item.key}
              type="button"
              role="checkbox"
              aria-checked={on}
              onClick={() => {
                haptic();
                onToggle(item.key);
              }}
              className={cn(
                "flex min-h-16 items-center gap-3 rounded-2xl border-2 px-4 text-left text-base font-semibold",
                on ? "border-brand/60 bg-brand/10" : "border-white/10 bg-white/[0.04]",
              )}
            >
              <span
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2",
                  on ? "border-brand bg-brand text-brand-foreground" : "border-white/30",
                )}
                aria-hidden="true"
              >
                {on && <Check className="h-5 w-5" />}
              </span>
              {item.label}
            </button>
          );
        })}
      </div>

      {cameraOpen && (
        <InAppCamera
          label={area.title}
          onCapture={(file) => {
            setCameraOpen(false);
            void capture(file);
          }}
          onClose={() => setCameraOpen(false)}
          onFallback={() => {
            setCameraOpen(false);
            setCameraBlocked(true);
          }}
        />
      )}
    </div>
  );
}
