import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Car, Clock3, ClipboardList, NotebookPen, Plus, Search, User } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { carDetails, carTitle, clientLabel, kmLabel } from "@/lib/display";
import { GuidedTour } from "@/components/guide/GuidedTour";
import { useShellMode } from "@/components/shell/ModeContext";
import { SimpleHome } from "@/components/simple/SimpleHome";
import { isOfficeRole, useMe } from "@/lib/me";
import { markTourDone, shouldShowTour, tourSteps } from "@/lib/tours";
import { OfficeBoard } from "@/components/office/OfficeBoard";
import { ReopenOrderDialog } from "@/components/office/OrderLifecycleDialogs";
import { canReopenStatus } from "@/lib/orderLifecycle";

type OpenServiceOrder = {
  service_order_id: number;
  status: string;
  /** Pré-OS: o escritório anotou, falta o mecânico abrir (KM e fotos). */
  pre_open?: boolean;
  client_complaint: string;
  created_at: string;
  public_token?: string;
  public_url?: string;
  /** KM do veículo nessa visita — cai pro mileage_in do carro em OS antigas. */
  mileage_in: number | null;
  /** Foto "Frente do veículo" do check-in, se já tiver sido enviada. */
  photo_url: string | null;
  tenant: { name: string };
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
  client: { name: string; phone: string | null } | null;
  is_complete?: boolean;
  cancelled_at?: string | null;
  cancel_reason?: string | null;
};

type Me = {
  user_id: number;
  name: string;
  email: string;
  tenant_name: string | null;
};

function formatDate(value: string) {
  return new Date(value).toLocaleString("pt-BR");
}

function formatShortDate() {
  return new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function greeting() {
  const hour = new Date().getHours();
  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

function formatStatus(status: string) {
  const labels: Record<string, string> = {
    open: "Em aberto",
    in_progress: "Em andamento",
    done: "Concluída",
    cancelled: "Cancelada",
  };
  return labels[status] ?? status;
}

function getStatusPillClass(status: string) {
  const map: Record<string, string> = {
    open: "border-amber-400/30 bg-amber-400/10 text-amber-300",
    in_progress: "border-blue-400/30 bg-blue-400/10 text-blue-300",
    done: "border-brand/30 bg-brand/10 text-brand",
    cancelled: "border-red-400/30 bg-red-400/10 text-red-300",
  };
  return map[status] ?? "border-border bg-muted text-foreground";
}

function DashboardMetricCard({
  title,
  value,
  subtitle,
  icon,
}: {
  title: string;
  value: number | string;
  subtitle: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between rounded-3xl border border-border bg-card p-5">
      <div>
        <p className="text-sm text-muted-foreground">{title}</p>
        <p className="mt-1 text-3xl font-bold">{value}</p>
        <p className="mt-1 text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted/40">
        {icon}
      </div>
    </div>
  );
}

function MetricSkeleton() {
  return (
    <div className="h-[104px] animate-pulse rounded-3xl border border-border bg-card" />
  );
}

function OrderSkeleton() {
  return <div className="h-40 animate-pulse rounded-3xl border border-border bg-card" />;
}

/** "now" = painel "Oficina agora" (só escritório); "open" fica pra tela simples do mecânico. */
type StatusFilter = "now" | "open" | "done" | "cancelled" | "all";

const statusFilters: { value: StatusFilter; label: string }[] = [
  { value: "now", label: "Na oficina" },
  { value: "done", label: "Concluídas" },
  { value: "cancelled", label: "Canceladas" },
  { value: "all", label: "Todas" },
];

export function DashboardPage() {
  useDarkTheme();
  const navigate = useNavigate();

  const [orders, setOrders] = useState<OpenServiceOrder[]>([]);
  const [me, setMe] = useState<Me | null>(null);
  const { me: meForTour } = useMe();
  const [tourOpen, setTourOpen] = useState(false);

  // passo a passo só no primeiro acesso de cada usuário (e de novo se ele pedir em Configurações)
  useEffect(() => {
    if (meForTour && shouldShowTour(localStorage, meForTour.user_id)) setTourOpen(true);
  }, [meForTour]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const { mode } = useShellMode();
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(() => (mode === "simple" ? "open" : "now"));
  const [search, setSearch] = useState("");
  const [reloadKey, setReloadKey] = useState(0);
  const [reopenTarget, setReopenTarget] = useState<OpenServiceOrder | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        setLoading(true);
        setError("");

        const [ordersResult, meResult] = await Promise.all([
          // "Na oficina" tem a própria busca (painel "Oficina agora")
          statusFilter === "now"
            ? Promise.resolve<OpenServiceOrder[]>([])
            : apiFetch<OpenServiceOrder[]>(`/service_orders/orders?status=${statusFilter}`, {
                silent: true,
              }),
          apiFetch<Me>("/users/me", { silent: true }),
        ]);

        setOrders(ordersResult);
        setMe(meResult);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Não foi possível carregar o painel.",
        );
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [statusFilter, reloadKey]);

  const metricLabel =
    statusFilter === "done"
      ? "OS concluídas"
      : statusFilter === "cancelled"
        ? "OS canceladas"
        : statusFilter === "all"
          ? "Total de OS"
          : "Ordens abertas";

  const metrics = useMemo(() => {
    const uniqueClients = new Set(orders.map((o) => o.client?.name).filter(Boolean)).size;
    const uniqueCars = new Set(orders.map((o) => o.car.plate)).size;

    const today = new Date().toDateString();
    const createdToday = orders.filter(
      (o) => new Date(o.created_at).toDateString() === today,
    ).length;

    return {
      open: orders.length,
      clients: uniqueClients,
      cars: uniqueCars,
      today: createdToday,
    };
  }, [orders]);

  const filteredOrders = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return orders;

    const digitsTerm = term.replace(/[^a-z0-9]/g, "");

    return orders.filter((order) => {
      const plate = order.car.plate.toLowerCase().replace(/[^a-z0-9]/g, "");
      return (
        (order.client?.name ?? "").toLowerCase().includes(term) ||
        plate.includes(digitsTerm) ||
        String(order.service_order_id).includes(term)
      );
    });
  }, [orders, search]);

  const tour = meForTour && (
    <GuidedTour
      steps={tourSteps(meForTour.role)}
      open={tourOpen}
      onClose={() => {
        markTourDone(localStorage, meForTour.user_id);
        setTourOpen(false);
      }}
    />
  );

  if (mode === "simple") {
    return (
      <>
        <SimpleHome orders={orders} loading={loading} userName={me?.name} canNote={isOfficeRole(meForTour?.role)} />
        {tour}
      </>
    );
  }

  return (
    <>

        <div className="min-h-full p-4 text-foreground md:p-6">
          <div className="mx-auto max-w-7xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">

                <div>
                  <h1 className="text-2xl font-bold tracking-tight">
                    {greeting()}
                    {me ? `, ${me.name.split(" ")[0]}` : ""}!
                  </h1>
                  <p className="text-sm text-muted-foreground first-letter:uppercase">
                    {formatShortDate()}
                    {me?.tenant_name ? ` · ${me.tenant_name}` : ""}
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Button
                data-tour="new-os"
                className="h-12 w-full flex-1 rounded-full bg-brand text-brand-foreground hover:bg-brand/90"
                onClick={() => navigate("/os-client-create")}
              >
                <Plus className="mr-2 h-4 w-4" />
                Nova Ordem de Serviço
              </Button>
              {isOfficeRole(meForTour?.role) && (
                <Button
                  variant="outline"
                  className="h-12 w-full flex-1 rounded-full"
                  onClick={() => navigate("/anotar-carro")}
                >
                  <NotebookPen className="mr-2 h-4 w-4" />
                  Anotar carro (o mecânico completa)
                </Button>
              )}
            </div>

            {statusFilter !== "now" && (
            <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
              {loading ? (
                <>
                  <MetricSkeleton />
                  <MetricSkeleton />
                  <MetricSkeleton />
                  <MetricSkeleton />
                </>
              ) : (
                <>
                  <DashboardMetricCard
                    title={metricLabel}
                    value={metrics.open}
                    subtitle="Aguardando andamento"
                    icon={<Clock3 className="h-5 w-5 text-amber-400" />}
                  />
                  <DashboardMetricCard
                    title="Clientes"
                    value={metrics.clients}
                    subtitle="Com OS abertas"
                    icon={<User className="h-5 w-5 text-blue-400" />}
                  />
                  <DashboardMetricCard
                    title="Veículos"
                    value={metrics.cars}
                    subtitle="Atualmente em atendimento"
                    icon={<Car className="h-5 w-5 text-violet-400" />}
                  />
                  <DashboardMetricCard
                    title="Criadas hoje"
                    value={metrics.today}
                    subtitle="Ordens abertas hoje"
                    icon={<ClipboardList className="h-5 w-5 text-brand" />}
                  />
                </>
              )}
            </div>
            )}

            <div className="mt-6 rounded-3xl border border-border bg-card">
              <div className="flex flex-wrap items-center justify-between gap-3 p-6 pb-0">
                <div>
                  <h2 className="text-2xl font-semibold">{statusFilter === "now" ? "Oficina agora" : "Ordens de Serviço"}</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {statusFilter === "now"
                      ? "Cada carro, em que etapa está, com quem e o que falta. Atualiza sozinho."
                      : "Todas as OS, para consultar ou reabrir"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {statusFilters.map((filter) => (
                    <button
                      key={filter.value}
                      type="button"
                      onClick={() => setStatusFilter(filter.value)}
                      className={`h-9 rounded-full border px-4 text-xs font-semibold transition-colors ${
                        statusFilter === filter.value
                          ? "border-brand/40 bg-brand/10 text-brand"
                          : "border-border text-muted-foreground hover:bg-muted/40"
                      }`}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
              </div>

              {statusFilter === "now" ? (
                <div className="p-6">
                  <OfficeBoard />
                </div>
              ) : (
              <>
              <div className="px-6 pt-4">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <input
                    type="text"
                    placeholder="Buscar por cliente, placa ou nº da OS..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="h-12 rounded-xl border-white/12 bg-white/[0.04] text-base placeholder:text-white/50 pl-10 w-full border pr-3 py-2 outline-none focus-visible:border-brand/60 focus-visible:ring-2 focus-visible:ring-brand/40"
                  />
                </div>
              </div>

              <div className="space-y-4 p-6">
                {loading && (
                  <>
                    <OrderSkeleton />
                    <OrderSkeleton />
                  </>
                )}

                {!loading && error && (
                  <div className="rounded-2xl border border-red-400/30 bg-red-400/10 p-6 text-sm text-red-300">
                    {error}
                  </div>
                )}

                {!loading && !error && orders.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                    {statusFilter === "done"
                      ? "Nenhuma OS concluída ainda."
                      : statusFilter === "cancelled"
                        ? "Nenhuma OS cancelada."
                      : statusFilter === "all"
                        ? "Nenhuma ordem de serviço criada ainda."
                        : "Nenhuma ordem de serviço aberta — crie a primeira acima."}
                  </div>
                )}

                {!loading && !error && orders.length > 0 && filteredOrders.length === 0 && (
                  <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                    Nenhuma OS encontrada pra "{search}".
                  </div>
                )}

                {!loading &&
                  !error &&
                  filteredOrders.map((order) => (
                    <div
                      key={order.service_order_id}
                      role="button"
                      tabIndex={0}
                      onClick={() => navigate(`/os/${order.service_order_id}`)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          navigate(`/os/${order.service_order_id}`);
                        }
                      }}
                      className="w-full cursor-pointer rounded-3xl border border-border bg-muted/20 p-5 text-left transition hover:border-brand/30 hover:bg-muted/30"
                    >
                      <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
                        <div className="flex flex-1 gap-4">
                          <div className="hidden h-20 w-20 shrink-0 overflow-hidden rounded-2xl bg-muted/40 sm:block">
                            {order.photo_url ? (
                              <img
                                src={order.photo_url}
                                alt={carTitle(order.car)}
                                className="h-full w-full object-cover"
                                onError={(e) => {
                                  e.currentTarget.style.display = "none";
                                }}
                              />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center">
                                <Car className="h-7 w-7 text-muted-foreground" />
                              </div>
                            )}
                          </div>

                          <div className="grid flex-1 grid-cols-1 gap-4 md:grid-cols-[120px_1fr_1fr]">
                          <div>
                            <p className="text-xs uppercase text-muted-foreground">OS</p>
                            <p className="mt-1 text-lg font-bold">
                              #{order.service_order_id}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs uppercase text-muted-foreground">
                              Cliente / Veículo
                            </p>
                            <p className="mt-1 font-semibold">{clientLabel(order.client?.name)}</p>
                            <p className="text-sm text-muted-foreground">
                              {carTitle(order.car)}
                            </p>
                            <p className="text-sm text-muted-foreground">
                              {carDetails(order.car)}
                            </p>
                          </div>

                          <div>
                            <p className="text-xs uppercase text-muted-foreground">Relato</p>
                            <p className="mt-1 text-sm text-muted-foreground">
                              {order.client_complaint}
                            </p>
                          </div>
                          </div>
                        </div>

                        <div className="flex min-w-[240px] flex-col gap-3">
                          <span
                            className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-semibold ${getStatusPillClass(
                              order.status,
                            )}`}
                          >
                            {formatStatus(order.status)}
                          </span>
                          {order.pre_open && (
                            <span className="inline-flex w-fit items-center rounded-full border border-brand/40 bg-brand/10 px-3 py-1 text-xs font-semibold text-brand">
                              Esperando o mecânico abrir
                            </span>
                          )}
                          {order.status === "cancelled" && order.cancel_reason && (
                            <p className="text-sm text-red-300">Motivo: {order.cancel_reason}</p>
                          )}
                          {order.is_complete === false && !order.pre_open && order.status !== "cancelled" && (
                            <span className="inline-flex w-fit items-center rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold text-amber-300">
                              Dados pendentes
                            </span>
                          )}

                          <div className="rounded-2xl bg-muted/40 p-3 text-sm">
                            <p className="font-medium">KM entrada</p>
                            <p className="text-muted-foreground">
                              {kmLabel(order.mileage_in)}
                            </p>
                          </div>

                          <div className="rounded-2xl bg-muted/40 p-3 text-sm">
                            <p className="font-medium">Criada em</p>
                            <p className="text-muted-foreground">
                              {formatDate(order.created_at)}
                            </p>
                          </div>

                          <div className="flex flex-col gap-2 pt-1">
                            <Button
                              variant="outline"
                              className="w-full"
                              onClick={(e) => {
                                e.stopPropagation();
                                navigate(`/os/${order.service_order_id}`);
                              }}
                            >
                              Abrir OS
                            </Button>

                            {canReopenStatus(order.status) && (
                              <Button
                                variant="ghost"
                                className="w-full"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setReopenTarget(order);
                                }}
                              >
                                Reabrir OS
                              </Button>
                            )}

                            {order.status !== "cancelled" && (
                            <Button
                              className="w-full bg-brand text-brand-foreground hover:bg-brand/90"
                              onClick={(e) => {
                                e.stopPropagation();

                                if (order.public_url) {
                                  window.open(order.public_url, "_blank");
                                  return;
                                }

                                if (order.public_token) {
                                  window.open(
                                    `${window.location.origin}/servico/${order.public_token}`,
                                    "_blank",
                                  );
                                }
                              }}
                            >
                              Ver página do cliente
                            </Button>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
              </div>
              </>
              )}
            </div>
          </div>
        </div>

      <ReopenOrderDialog
        target={
          reopenTarget
            ? { service_order_id: reopenTarget.service_order_id, label: `${carTitle(reopenTarget.car)} ${reopenTarget.car.plate}` }
            : null
        }
        wasDone={reopenTarget?.status === "done"}
        onClose={() => setReopenTarget(null)}
        onDone={() => setReloadKey((k) => k + 1)}
      />

      {tour}
    </>
  );
}
