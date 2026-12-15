import { useState } from "react";
import { cn } from "@/lib/utils";
import { avatarTone, initials, splitFaces } from "@/lib/avatar";

export type Face = { user_id: number; name: string; avatar_url: string | null };

const SIZES = {
  xs: "h-7 w-7 text-[10px]",
  sm: "h-9 w-9 text-xs",
  md: "h-12 w-12 text-sm",
  lg: "h-24 w-24 text-2xl",
} as const;

type Size = keyof typeof SIZES;

/** Rosto redondo; sem foto (ou se a foto não carregar) mostra as iniciais num círculo colorido. */
export function Avatar({
  face,
  size = "sm",
  ring = false,
  className,
}: {
  face: Pick<Face, "user_id" | "name" | "avatar_url">;
  size?: Size;
  /** Contorno escuro, pra separar rostos sobrepostos. */
  ring?: boolean;
  className?: string;
}) {
  // Guarda o endereço que falhou: se a foto mudar, tenta de novo sem precisar de efeito.
  const [brokenUrl, setBrokenUrl] = useState<string | null>(null);
  const showPhoto = face.avatar_url && face.avatar_url !== brokenUrl;

  return (
    <span
      data-testid="avatar"
      title={face.name}
      className={cn(
        "inline-flex shrink-0 select-none items-center justify-center overflow-hidden rounded-full font-bold",
        SIZES[size],
        ring && "ring-2 ring-background",
        !showPhoto && avatarTone(face.user_id),
        className,
      )}
    >
      {showPhoto ? (
        <img
          src={face.avatar_url!}
          alt={face.name}
          className="h-full w-full object-cover"
          loading="lazy"
          onError={() => setBrokenUrl(face.avatar_url)}
        />
      ) : (
        <span aria-label={face.name}>{initials(face.name)}</span>
      )}
    </span>
  );
}

/** Rostos sobrepostos de quem está no carro (responsável primeiro). */
export function AvatarStack({ faces, max = 4, size = "sm" }: { faces: Face[]; max?: number; size?: Size }) {
  const { shown, hidden } = splitFaces(faces, max);
  if (faces.length === 0) return null;

  return (
    <span className="flex items-center -space-x-2" aria-label={faces.map((f) => f.name).join(", ")}>
      {shown.map((f) => (
        <Avatar key={f.user_id} face={f} size={size} ring />
      ))}
      {hidden > 0 && (
        <span
          className={cn(
            "inline-flex items-center justify-center rounded-full bg-white/10 font-bold text-white/80 ring-2 ring-background",
            SIZES[size],
          )}
        >
          +{hidden}
        </span>
      )}
    </span>
  );
}
