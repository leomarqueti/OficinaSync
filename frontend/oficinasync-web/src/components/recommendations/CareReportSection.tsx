import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { HeartHandshake } from "lucide-react";
import { API_URL } from "@/lib/api";
import { haptic } from "@/lib/haptics";
import { formatBRL, type CareReport } from "@/lib/recommendations";
import { CareItemCard } from "./CareItemCard";

type Props = {
  token: string;
  onOpenPhoto: (url: string) => void;
};

/**
 * "Cuidado com o seu carro" na página do cliente. Só aparece quando a oficina liberou algum item.
 * O tom é de cuidado: mostra o que foi visto, explica, e deixa a escolha com ele, item por item.
 */
export function CareReportSection({ token, onOpenPhoto }: Props) {
  const [report, setReport] = useState<CareReport | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/service_orders/public/${token}/care`);
      if (res.ok) setReport((await res.json()) as CareReport);
    } catch {
      // sem rede: a seção simplesmente não aparece
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  if (!report || report.items.length === 0) return null;

  const answer = async (id: number, decision: "approve" | "decline") => {
    haptic();
    setBusyId(id);
    try {
      const res = await fetch(`${API_URL}/service_orders/public/${token}/care/${id}/answer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ decision }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        toast.error(body?.message ?? "Não deu para registrar agora. Tente de novo.");
        return;
      }
      toast.success(decision === "approve" ? "Anotado! A oficina já foi avisada." : "Tudo bem, fica guardado para a próxima visita.");
      await load();
    } catch {
      toast.error("Sem conexão. Tente de novo.");
    } finally {
      setBusyId(null);
    }
  };

  const { approved_total, pending_total } = report.totals;

  return (
    <section aria-labelledby="care-title" className="space-y-5">
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-brand">
          <HeartHandshake className="h-4 w-4" aria-hidden="true" />
          Cuidado com o seu carro
        </p>
        <h2 id="care-title" className="text-2xl font-bold normal-case text-white">
          O que mais conferimos enquanto ele estava com a gente
        </h2>
        <p className="text-sm leading-relaxed text-white/70">
          Nosso mecânico olhou o carro com atenção e anotou estes pontos, com foto. Você escolhe com calma o que quer
          fazer agora. O que ficar para depois, a gente guarda e te lembra na próxima visita.
        </p>
      </header>

      <div className="grid gap-4">
        {report.items.map((item) => (
          <CareItemCard
            key={item.recommendation_id}
            item={item}
            canAnswer={report.can_answer}
            busy={busyId === item.recommendation_id}
            onAnswer={(d) => answer(item.recommendation_id, d)}
            onOpenPhoto={onOpenPhoto}
          />
        ))}
      </div>

      <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-sm">
        <div className="flex justify-between">
          <span className="text-white/70">Você aprovou</span>
          <span className="font-bold text-white">{formatBRL(approved_total)}</span>
        </div>
        {pending_total > 0 && (
          <div className="mt-1 flex justify-between">
            <span className="text-white/70">Ainda para decidir</span>
            <span className="text-white/80">{formatBRL(pending_total)}</span>
          </div>
        )}
        <p className="mt-3 text-xs text-white/60">
          {report.can_answer
            ? "Pode mudar de ideia enquanto o carro estiver aqui. Ficou com dúvida? Fale com a oficina."
            : "O serviço foi finalizado. Para fazer algum destes itens, fale com a oficina."}
        </p>
      </div>
    </section>
  );
}
