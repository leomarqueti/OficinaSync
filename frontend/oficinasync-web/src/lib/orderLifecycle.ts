/** Cancelar e reabrir OS: mesmas regras do servidor (order-lifecycle.ts), pra tela não deixar errar. */

export const canCancelStatus = (status: string) => status === "open" || status === "in_progress";
export const canReopenStatus = (status: string) => status === "done" || status === "cancelled";

/** Motivo com pelo menos 3 letras de verdade. */
export const cancelReasonOk = (reason: string) => reason.replace(/\s+/g, " ").trim().length >= 3;
