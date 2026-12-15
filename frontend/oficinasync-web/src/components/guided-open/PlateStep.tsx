import { motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { BigButton } from "@/components/kit";
import { fieldClass } from "@/components/kit";
import { apiFetch } from "@/lib/api";
import {
  applyMatch,
  applyPreOrder,
  editPlate,
  normalizePlate,
  resolvePlateMatch,
  type OpenOrderMatch,
  type PlateMatch,
} from "@/lib/guidedOpen";
import { splitOpenOrders, timeLabel } from "@/lib/preOpen";
import { formatPhone, e164ToDigits } from "@/lib/validators";
import { isValidPlate } from "@/lib/validators";
import { cn } from "@/lib/utils";
import type { StepProps } from "./types";

function describe(m: PlateMatch): string {
  const car = [m.brand, m.model, m.year].filter(Boolean).join(" ") || "carro";
  return `${car}${m.color ? ` ${m.color.toLowerCase()}` : ""}`;
}

/** Pré-OS do escritório achada pela placa: um toque e o mecânico continua a MESMA OS. */
function PreOrderCard({ order, onJoin }: { order: OpenOrderMatch; onJoin: () => void }) {
  const car = [order.car.brand, order.car.model, order.car.year].filter(Boolean).join(" ") || "Carro";
  return (
    <div className="rounded-2xl border-2 border-brand/60 bg-brand/10 p-4" data-testid="pre-order-card">
      <p className="text-sm font-bold uppercase tracking-wide text-brand">O escritório já anotou esse carro</p>
      <p className="mt-2 text-lg font-semibold">
        {car} · OS #{order.service_order_id}
      </p>
      <dl className="mt-2 flex flex-col gap-1 text-base text-white/85">
        <div>
          <dt className="inline text-white/60">Cliente: </dt>
          <dd className="inline font-semibold">
            {order.client ? order.client.name : "ainda sem nome"}
            {order.client?.phone ? ` · ${formatPhone(e164ToDigits(order.client.phone))}` : ""}
          </dd>
        </div>
        {order.client_complaint && (
          <div>
            <dt className="inline text-white/60">Pediu: </dt>
            <dd className="inline font-semibold">{order.client_complaint}</dd>
          </div>
        )}
        <div className="text-sm text-white/60">
          Anotado por {order.opened_by.name.split(" ")[0]} {timeLabel(order.created_at)}
        </div>
      </dl>
      <div className="mt-4">
        <BigButton size="hero" onClick={onJoin}>
          Continuar essa OS
        </BigButton>
      </div>
      <p className="mt-2 text-center text-sm text-white/60">Falta só o KM e as fotos.</p>
    </div>
  );
}

/**
 * Tela 1: só a placa. Placa já cadastrada → "É o Gol prata do Seu João?" (nunca cria carro repetido).
 * Esta tela decide sozinha como avançar (não usa o "Continuar" da moldura).
 */
export function PlateStep({ state, onChange, onNext }: StepProps) {
  const reduced = useReducedMotion();
  const plate = normalizePlate(state.plate);
  const valid = isValidPlate(state.plate);
  const navigate = useNavigate();
  const [matches, setMatches] = useState<PlateMatch[] | null>(null);
  // OS ainda na oficina com essa placa (pré-OS do escritório ou OS já aberta)
  const [openOrders, setOpenOrders] = useState<OpenOrderMatch[]>([]);
  // falha na busca NÃO vira "carro novo" (criaria carro repetido): pede pra tentar de novo
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setMatches(null);
    setOpenOrders([]);
    setFailed(false);
    if (!valid) return;
    let alive = true;
    const handle = setTimeout(() => {
      Promise.all([
        apiFetch<PlateMatch[]>(`/cars/by-plate/${plate}`, { silent: true }),
        apiFetch<OpenOrderMatch[]>(`/service_orders/open-by-plate/${plate}`, { silent: true }),
      ])
        .then(([found, orders]) => {
          if (!alive) return;
          setOpenOrders(orders);
          setMatches(found);
        })
        .catch(() => alive && setFailed(true));
    }, 400);
    return () => {
      alive = false;
      clearTimeout(handle);
    };
  }, [plate, valid, attempt]);

  const result = matches ? resolvePlateMatch(matches) : null;
  const { preOrder, active } = splitOpenOrders(openOrders);

  const joinPreOrder = (order: OpenOrderMatch) => {
    const plateMatch = matches?.find((m) => m.car_id === order.car.car_id) ?? null;
    onChange(applyPreOrder(state, order, plateMatch));
    onNext();
  };

  const useCar = (m: PlateMatch, correcting: boolean) => {
    onChange({ ...applyMatch(state, m), correcting });
    onNext();
  };

  return (
    <div className="flex flex-col gap-5">
      <motion.div
        initial={reduced ? false : { scale: 0.6, rotate: -6, opacity: 0 }}
        animate={{ scale: 1, rotate: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 18 }}
        className="mx-auto w-full max-w-xs overflow-hidden rounded-xl border-4 border-[#0a0a0a] bg-white text-center shadow-[0_18px_40px_-12px_rgba(0,0,0,.8)]"
        aria-hidden="true"
      >
        <div className="bg-[#1e40af] py-1 text-xs font-bold tracking-[0.3em] text-white">BRASIL</div>
        <div className="py-2 font-display text-5xl font-extrabold tracking-[0.15em] text-[#111]">{plate || "ABC1D23"}</div>
      </motion.div>

      <label htmlFor="plate" className="text-base font-semibold text-white/80">
        Placa do carro
      </label>
      <input
        id="plate"
        autoFocus
        autoComplete="off"
        inputMode="text"
        maxLength={8}
        value={state.plate}
        onChange={(e) => onChange(editPlate(state, e.target.value.toUpperCase()))}
        placeholder="ABC1D23"
        className={cn(fieldClass, "h-16 text-center font-display text-3xl uppercase tracking-[0.2em]")}
      />

      {valid && result === null && !failed && <p className="text-center text-base text-white/70">Procurando essa placa…</p>}

      {failed && (
        <div className="flex flex-col gap-3 rounded-2xl border-l-4 border-warning bg-warning/10 p-4 text-warning">
          <p className="text-base font-semibold">Não deu pra verificar a placa (internet?). Esse carro pode já estar cadastrado.</p>
          <BigButton variant="secondary" onClick={() => setAttempt((n) => n + 1)}>
            Tentar de novo
          </BigButton>
        </div>
      )}

      {result && preOrder && <PreOrderCard order={preOrder} onJoin={() => joinPreOrder(preOrder)} />}

      {result && !preOrder && active && (
        <div className="flex flex-col gap-3 rounded-2xl border-l-4 border-warning bg-warning/10 p-4 text-warning" data-testid="active-order-card">
          <p className="text-base font-semibold">
            Esse carro já está aberto na OS #{active.service_order_id}
            {` (${active.opened_by.name.split(" ")[0]}, ${timeLabel(active.created_at)})`}.
          </p>
          <BigButton onClick={() => navigate(`/os/${active.service_order_id}`)}>Ir pra OS #{active.service_order_id}</BigButton>
          <p className="text-sm text-white/70">Se for outra visita, continue abaixo.</p>
        </div>
      )}

      {!preOrder && result?.kind === "one" && (
        <div className="rounded-2xl border-2 border-brand/50 bg-brand/10 p-4">
          <p className="text-lg font-semibold">
            É o <b className="text-brand">{describe(result.match)}</b>
            {result.match.owner ? (
              <>
                {" "}
                do <b className="text-brand">{result.match.owner.name}</b>
              </>
            ) : null}
            ?
          </p>
          <div className="mt-4 flex flex-col gap-3">
            <BigButton onClick={() => useCar(result.match, false)}>Sim, é esse</BigButton>
            <BigButton variant="secondary" onClick={() => useCar(result.match, true)}>
              Não, corrigir os dados
            </BigButton>
          </div>
        </div>
      )}

      {!preOrder && result?.kind === "many" && (
        <div className="flex flex-col gap-2">
          <p className="text-base font-semibold text-white/80">Essa placa aparece mais de uma vez. Qual é?</p>
          {result.matches.map((m) => (
            <button
              key={m.car_id}
              type="button"
              onClick={() => useCar(m, false)}
              className="min-h-14 rounded-2xl border border-white/10 bg-white/[0.05] px-4 text-left text-base font-semibold"
            >
              {describe(m)}
              {m.owner ? ` — ${m.owner.name}` : ""}
            </button>
          ))}
        </div>
      )}

      {result?.kind === "none" && (
        <div className="flex flex-col gap-2">
          <p className="text-center text-base text-white/70">Carro novo por aqui. Vamos cadastrar.</p>
          <BigButton size="hero" onClick={onNext}>
            Continuar
          </BigButton>
        </div>
      )}
    </div>
  );
}
