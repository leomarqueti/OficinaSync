import { CheckCircle2, CircleAlert, Lock } from "lucide-react";
import type { LightboxMedia } from "@/components/media/Lightbox";
import { EXIT_AREAS, EXIT_CHECK_SECTION, EXIT_CHECKLIST_KEYS } from "@/lib/exitChecklist";
import { formatDateTime, type ExitChecklistRecord, type SectionItem } from "./types";

/**
 * "Checklist de saída": o que o mecânico conferiu ao finalizar, com as fotos de cada área.
 * Interno da oficina — não aparece na página do cliente nem no laudo.
 */
export function ExitChecklistCard({
  sections,
  record,
  onOpenMedia,
}: {
  sections: SectionItem[];
  record: ExitChecklistRecord | null | undefined;
  onOpenMedia: (media: LightboxMedia) => void;
}) {
  const section = sections.find((s) => s.type === EXIT_CHECK_SECTION);
  if (!section && !record) return null;
  const photos = (section?.medias ?? []).filter((m) => m.type === "photo" && m.url);
  const done = EXIT_CHECKLIST_KEYS.filter((k) => record?.checked.includes(k)).length;
  const missing = EXIT_AREAS.flatMap((a) => a.items).filter((i) => !record?.checked.includes(i.key));

  return (
    <section aria-label="Checklist de saída" className="rounded-3xl border border-white/10 bg-white/[0.04] p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-bold tracking-widest text-white/70">Checklist de saída</h2>
        <span className="flex items-center gap-1 text-xs font-semibold text-white/60">
          <Lock className="h-3.5 w-3.5" aria-hidden="true" /> Só a equipe vê
        </span>
      </div>

      {record ? (
        <p className="mt-2 flex items-center gap-2 text-sm">
          {missing.length === 0 ? (
            <CheckCircle2 className="h-4 w-4 text-brand" aria-hidden="true" />
          ) : (
            <CircleAlert className="h-4 w-4 text-warning" aria-hidden="true" />
          )}
          {done} de {EXIT_CHECKLIST_KEYS.length} itens · {record.completed_by.name} · {formatDateTime(record.completed_at)}
        </p>
      ) : (
        <p className="mt-2 text-sm text-warning">Fotos enviadas, mas a OS ainda não foi finalizada.</p>
      )}

      {photos.length > 0 && (
        <div className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {photos.map((m) => (
            <button
              key={m.media_id}
              type="button"
              aria-label={`Ver foto: ${m.label ?? "checklist de saída"}`}
              onClick={() => onOpenMedia({ url: m.url!, mime_type: m.mime_type, label: m.label })}
              className="h-20 w-24 shrink-0 overflow-hidden rounded-xl border border-white/10"
            >
              <img src={m.url} alt="" className="h-full w-full object-cover" onError={(e) => (e.currentTarget.style.display = "none")} />
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
