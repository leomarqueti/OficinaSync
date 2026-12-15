import type { TestTypeCategory } from "@/components/tests/testTypes";

/** Tipos da visão do mecânico (GET /service_orders/:id). */

export type MediaItem = {
  media_id: number;
  type: string;
  bucket: string;
  object_name: string;
  mime_type: string;
  size: number;
  label: string | null;
  created_at: string;
  url?: string;
};

export type TestMeasurement = {
  label: string;
  expected?: string;
  actual: string;
};

export type Verdict = "approved" | "failed" | "inconclusive";

export type TestItem = {
  test_id: number;
  title: string;
  measurements: TestMeasurement[] | null;
  test_type: TestTypeCategory | null;
  data: Record<string, unknown> | null;
  verdict: Verdict | null;
  notes: string | null;
  created_at: string;
};

export type SectionItem = {
  section_id: number;
  type: string;
  status: string;
  notes: string | null;
  published_at: string | null;
  created_at: string;
  medias: MediaItem[];
  tests: TestItem[];
};

export type MissingItem = { field: string; label: string };
export type MissingData = { client: MissingItem[]; car: MissingItem[] };

export type OrderClient = {
  client_id: number;
  name: string;
  phone: string | null;
  email: string | null;
  cpf: string | null;
  address: string | null;
};

export type ServiceOrderData = {
  service_order_id: number;
  status: string;
  client_complaint: string;
  created_at: string;
  finished_at?: string | null;
  /** Cancelada pelo escritório: quando, por quê e quem (o motivo é só da equipe). */
  cancelled?: { at: string; reason: string | null; by: { user_id: number; name: string } | null } | null;
  promo_video_status?: "none" | "processing" | "ready" | "failed";
  /** Recursos liberados pelo servidor (ex: geração do vídeo de divulgação). */
  features?: { promo_video: boolean };
  public_token: string;
  public_url: string;
  /** KM do veículo nessa visita — cai pro mileage_in do carro em OS antigas. */
  mileage_in: number | null;
  tenant: { name: string };
  user: { user_id: number; name: string; email: string };
  car: {
    car_id: number;
    brand: string | null;
    model: string | null;
    year: number | null;
    plate: string;
    mileage_in: number | null;
    color: string | null;
    fuel_type: string | null;
  };
  client: OrderClient | null;
  is_complete: boolean;
  missing_data: MissingData;
  sections: SectionItem[];
  /** Pré-OS: o escritório anotou e o mecânico ainda não completou a abertura (KM + fotos). */
  pre_open?: boolean;
  opened_by?: { user_id: number; name: string; role: string };
  /** Quem completou a abertura que outra pessoa começou. */
  completed_by?: { user_id: number; name: string; role: string } | null;
};

/** Ordem e rótulos das etapas do ciclo da OS. */

export const sectionOrder = [
  "checkin",
  "obd_scan",
  "diagnosis",
  "repair",
  "preventive",
  "final",
] as const;

/**
 * Etapas mostradas na trilha da OS. "Scanner / OBD" só aparece com o OBD ligado
 * (VITE_FEATURE_OBD) ou quando a OS já tem essa etapa — nunca esconde dado existente.
 */
export function visibleStepTypes(existing: Set<string>, obdEnabled: boolean): string[] {
  return sectionOrder.filter((type) => type !== "obd_scan" || obdEnabled || existing.has(type));
}

export const sectionLabels: Record<string, string> = {
  checkin: "Check-in",
  obd_scan: "Scanner / OBD",
  diagnosis: "Diagnóstico",
  repair: "Reparo",
  preventive: "Inspeção Geral",
  final: "Finalização",
};

export function formatDateTime(value?: string | null) {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
