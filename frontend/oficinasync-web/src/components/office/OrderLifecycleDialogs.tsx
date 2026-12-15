import { useState } from "react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { fieldClass } from "@/components/kit/fieldStyles";
import { apiFetch } from "@/lib/api";
import { cancelReasonOk } from "@/lib/orderLifecycle";

type Target = { service_order_id: number; label: string } | null;

/** Escritório cancela a OS: pede o motivo, que fica só pra equipe (o cliente vê "serviço cancelado"). */
export function CancelOrderDialog({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = cancelReasonOk(reason);

  const run = async () => {
    if (!target || !ok) return;
    setBusy(true);
    try {
      await apiFetch(`/service_orders/${target.service_order_id}/cancel`, { method: "PATCH", json: { reason } });
      toast.success(`OS #${target.service_order_id} cancelada.`);
      setReason("");
      onDone();
      onClose();
    } catch {
      // apiFetch já mostrou o erro
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={target !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Cancelar a OS #{target?.service_order_id}?</AlertDialogTitle>
          <AlertDialogDescription>
            {target?.label}. A OS sai da oficina e a página do cliente passa a dizer que o serviço foi cancelado. Dá para reabrir
            depois.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <label htmlFor="cancel-reason" className="text-sm font-medium">
          Por que está cancelando?
        </label>
        <textarea
          id="cancel-reason"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Ex.: aberta por engano, cliente desistiu"
          rows={3}
          maxLength={300}
          className={`${fieldClass} h-auto py-2`}
        />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy || !ok}
            className="bg-red-500 text-white hover:bg-red-500/90"
            onClick={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            {busy ? "Cancelando..." : "Cancelar a OS"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

/** Escritório reabre a OS finalizada ou cancelada. */
export function ReopenOrderDialog({
  target,
  wasDone,
  onClose,
  onDone,
}: {
  target: Target;
  wasDone: boolean;
  onClose: () => void;
  onDone: () => void;
}) {
  const [busy, setBusy] = useState(false);

  const run = async () => {
    if (!target) return;
    setBusy(true);
    try {
      await apiFetch(`/service_orders/${target.service_order_id}/reopen`, { method: "PATCH" });
      toast.success(`OS #${target.service_order_id} reaberta.`);
      onDone();
      onClose();
    } catch {
      // apiFetch já mostrou o erro
    } finally {
      setBusy(false);
    }
  };

  return (
    <AlertDialog open={target !== null} onOpenChange={(o) => !o && !busy && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reabrir a OS #{target?.service_order_id}?</AlertDialogTitle>
          <AlertDialogDescription>
            {target?.label}.{" "}
            {wasDone
              ? "Ela volta para a oficina e sai das comissões até alguém finalizar de novo."
              : "Ela volta para a oficina do jeito que estava antes de cancelar."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Voltar</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={(e) => {
              e.preventDefault();
              void run();
            }}
          >
            {busy ? "Reabrindo..." : "Reabrir a OS"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
