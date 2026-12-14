import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Car, WifiOff } from "lucide-react";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { Avatar } from "@/components/kit";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { cn } from "@/lib/utils";
import {
  BoardUnauthorized,
  STAGE_ORDER,
  STAGE_STYLE,
  boardToken,
  carTitle,
  elapsedLabel,
  fetchFeed,
  firstName,
  formatPairCode,
  gridFor,
  paginate,
  startPairing,
  type BoardCard,
  type BoardFeed,
} from "@/lib/yardBoard";

/** Enquanto espera o escritório digitar o código, a TV confere a cada 5 s. */
const PAIRING_POLL_MS = 5_000;
/** Com mais carros do que cabe na tela, troca de página sozinha. */
const PAGE_ROTATE_MS = 12_000;

type Paired = Extract<BoardFeed, { paired: true }>;

/**
 * Painel do pátio — feito pra ficar numa TV, sem ninguém mexer.
 *
 * Abre em /patio. Sem token: pede um código e mostra na tela; o escritório digita em
 * o menu "TV do pátio". Ligada: mostra cada carro em serviço com foto, placa,
 * quem está mexendo e a etapa em cores, e se atualiza sozinha. Não mostra nada do
 * cliente (nome, telefone), valores nem anotações: a TV fica onde cliente vê.
 */
export function YardBoardPage() {
  useDarkTheme();
  const [token, setToken] = useState<string | null>(() => boardToken.get());
  const [code, setCode] = useState<string | null>(null);
  const [feed, setFeed] = useState<Paired | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const pairingInFlight = useRef(false);

  const newPairing = useCallback(async () => {
    if (pairingInFlight.current) return;
    pairingInFlight.current = true;
    try {
      const pairing = await startPairing();
      boardToken.set(pairing.token);
      setToken(pairing.token);
      setCode(pairing.code);
      setFeed(null);
      setOffline(false);
    } catch {
      setOffline(true);
    } finally {
      pairingInFlight.current = false;
    }
  }, []);

  // sem token: pede um código
  useEffect(() => {
    if (!token) void newPairing();
  }, [token, newPairing]);

  // busca o painel; o intervalo depende de estar ligada ou esperando o código
  useEffect(() => {
    if (!token) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tick = async () => {
      let next = PAIRING_POLL_MS;
      try {
        const result = await fetchFeed(token);
        if (!alive) return;
        setOffline(false);
        if (result.paired) {
          setFeed(result);
          setCode(null);
          next = result.refresh_seconds * 1000;
        } else if (!code) {
          // recarregou a página no meio do pareamento: o código não ficou guardado, pede outro
          boardToken.clear();
          setToken(null);
          return;
        }
      } catch (error) {
        if (!alive) return;
        if (error instanceof BoardUnauthorized) {
          // desligada no escritório ou código vencido: volta a mostrar um código novo
          boardToken.clear();
          setFeed(null);
          setToken(null);
          return;
        }
        setOffline(true); // sem internet: continua mostrando o último quadro
        next = 15_000;
      }
      timer = setTimeout(tick, next);
    };

    void tick();
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
  }, [token, code]);

  // relógio e "há X min"
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  useKeepScreenOn();
  const cursorHidden = useHideIdleCursor();

  return (
    <div
      className={cn(
        "dark min-h-screen select-none overflow-hidden bg-[#0a0a0a] text-white",
        cursorHidden && "cursor-none",
      )}
      onDoubleClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
    >
      {feed ? (
        <Board feed={feed} now={now} offline={offline} />
      ) : code ? (
        <PairingScreen code={code} />
      ) : (
        <Waiting offline={offline} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Telas
// ------------------------------------------------------------------

function Waiting({ offline }: { offline: boolean }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6">
      <BrandLogo size="lg" />
      {offline ? (
        <p className="flex items-center gap-3 text-2xl text-white/70">
          <WifiOff className="h-7 w-7" /> Sem conexão. Tentando de novo…
        </p>
      ) : (
        <div className="h-10 w-10 animate-spin rounded-full border-4 border-lime-400/30 border-t-lime-400" />
      )}
    </div>
  );
}

function PairingScreen({ code }: { code: string }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-10 px-10 text-center">
      <BrandLogo size="lg" />
      <div>
        <p className="text-3xl text-white/70">Para ligar esta TV, abra o OficinaSync no escritório,</p>
        <p className="mt-2 text-4xl font-bold text-white">menu "TV do pátio", e digite o código</p>
      </div>
      <div className="rounded-3xl border-4 border-lime-400/70 bg-lime-400/10 px-16 py-10">
        <p className="text-xl uppercase tracking-[0.3em] text-lime-300">Código</p>
        <p
          data-testid="pair-code"
          className="font-mono text-[9rem] font-extrabold leading-none tracking-[0.15em] text-lime-400"
        >
          {formatPairCode(code)}
        </p>
      </div>
      <p className="text-2xl text-white/50">O código troca sozinho a cada 10 minutos.</p>
    </div>
  );
}

function Board({ feed, now, offline }: { feed: Paired; now: Date; offline: boolean }) {
  const size = useWindowSize();
  const { cols, rows } = gridFor(size.width, size.height);
  const pages = useMemo(() => paginate(feed.cards, cols * rows), [feed.cards, cols, rows]);
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (pages.length <= 1) {
      setPage(0);
      return;
    }
    const id = setInterval(() => setPage((p) => (p + 1) % pages.length), PAGE_ROTATE_MS);
    return () => clearInterval(id);
  }, [pages.length]);

  const shown = pages[Math.min(page, pages.length - 1)] ?? [];
  const counts = useMemo(() => {
    const c = Object.fromEntries(STAGE_ORDER.map((s) => [s, 0])) as Record<(typeof STAGE_ORDER)[number], number>;
    for (const card of feed.cards) c[card.stage] += 1;
    return c;
  }, [feed.cards]);

  return (
    <div className="flex h-screen flex-col gap-4 p-6">
      <header className="flex items-center justify-between gap-6">
        <div className="flex min-w-0 items-center gap-5">
          <BrandLogo size="md" />
          <h1 className="truncate font-display text-4xl font-extrabold uppercase tracking-wide text-white/90">
            {feed.workshop.name}
          </h1>
        </div>

        <div className="flex items-center gap-6">
          {offline && (
            <span className="flex items-center gap-2 rounded-full bg-red-500/20 px-4 py-2 text-lg font-semibold text-red-300">
              <WifiOff className="h-5 w-5" /> Sem conexão
            </span>
          )}
          {pages.length > 1 && (
            <span className="text-xl text-white/50">
              {page + 1}/{pages.length}
            </span>
          )}
          <span className="font-display text-5xl font-bold tabular-nums text-white">
            {now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
          </span>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-x-8 gap-y-2" aria-label="Legenda das cores">
        {STAGE_ORDER.map((stage) => (
          <span key={stage} className="flex items-center gap-3 text-2xl text-white/80">
            <span className={cn("h-5 w-5 rounded-full", STAGE_STYLE[stage].dot)} />
            {STAGE_STYLE[stage].label}
            <span className="font-bold text-white">{counts[stage]}</span>
          </span>
        ))}
      </div>

      {feed.cards.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 text-white/50">
          <Car className="h-24 w-24" />
          <p className="text-4xl">Nenhum carro em serviço agora.</p>
        </div>
      ) : (
        <main
          className="grid min-h-0 flex-1 gap-5"
          style={{
            gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
            gridTemplateRows: `repeat(${rows}, minmax(0, 1fr))`,
          }}
        >
          {shown.map((card) => (
            <CarCard key={card.id} card={card} now={now} />
          ))}
        </main>
      )}
    </div>
  );
}

function CarCard({ card, now }: { card: BoardCard; now: Date }) {
  const style = STAGE_STYLE[card.stage];
  const [photoBroken, setPhotoBroken] = useState(false);
  useEffect(() => setPhotoBroken(false), [card.photo_url]);
  const lead = card.team.find((f) => f.lead) ?? card.team[0];
  const helpers = card.team.filter((f) => f !== lead);

  return (
    <article
      data-testid="board-card"
      data-stage={card.stage}
      className={cn(
        "relative flex min-h-0 flex-col overflow-hidden rounded-3xl bg-white/[0.04] ring-2",
        style.ring,
      )}
    >
      <div className={cn("h-3 w-full shrink-0", style.bar)} />

      <div className="relative min-h-0 flex-1 bg-black/40">
        {card.photo_url && !photoBroken ? (
          <img
            src={card.photo_url}
            alt=""
            className="h-full w-full object-cover"
            onError={() => setPhotoBroken(true)}
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <Car className="h-20 w-20 text-white/20" />
          </div>
        )}
        <span
          className={cn(
            "absolute left-4 top-4 rounded-full px-5 py-2 text-2xl font-extrabold uppercase tracking-wide shadow-lg",
            style.chip,
          )}
        >
          {card.stage_label}
        </span>
        {card.plate && (
          <span className="absolute bottom-4 right-4 rounded-lg border-4 border-white bg-white px-3 py-0.5 font-mono text-3xl font-extrabold tracking-widest text-zinc-900 shadow-lg">
            {card.plate}
          </span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-4 px-5 py-4">
        {lead && (
          <Avatar face={lead} className="h-20 w-20 shrink-0 text-2xl ring-4 ring-white/10" />
        )}
        <div className="min-w-0 flex-1">
          <p className="truncate text-3xl font-bold leading-tight">{carTitle(card)}</p>
          <p className="truncate text-2xl text-white/70">
            {lead ? firstName(lead.name) : "Sem responsável"}
            {helpers.length > 0 && <span className="text-white/50"> + {helpers.map((h) => firstName(h.name)).join(", ")}</span>}
          </p>
          <p className="text-xl text-white/50">
            {card.stage === "ready" ? "Pronto " : "Nesta etapa "}
            {elapsedLabel(card.stage_since, now)}
          </p>
        </div>
        {helpers.length > 0 && (
          <div className="flex shrink-0 -space-x-3">
            {helpers.slice(0, 3).map((h) => (
              <Avatar key={h.user_id} face={h} className="h-14 w-14 text-lg ring-4 ring-[#141414]" />
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

// ------------------------------------------------------------------
// Ajudas de TV
// ------------------------------------------------------------------

function useWindowSize() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

type WakeLockLike = { release: () => Promise<void> };

/** Pede pra tela não apagar (onde o navegador deixa). Volta a pedir quando a aba reaparece. */
function useKeepScreenOn() {
  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockLike> } };
    if (!nav.wakeLock) return;
    let lock: WakeLockLike | null = null;
    const request = () =>
      nav.wakeLock!
        .request("screen")
        .then((l) => {
          lock = l;
        })
        .catch(() => undefined);
    const onVisible = () => document.visibilityState === "visible" && void request();
    void request();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      void lock?.release().catch(() => undefined);
    };
  }, []);
}

/** Some com a setinha do mouse depois de 3 s parada. */
function useHideIdleCursor() {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let timer = setTimeout(() => setHidden(true), 3000);
    const onMove = () => {
      setHidden(false);
      clearTimeout(timer);
      timer = setTimeout(() => setHidden(true), 3000);
    };
    window.addEventListener("mousemove", onMove);
    return () => {
      window.removeEventListener("mousemove", onMove);
      clearTimeout(timer);
    };
  }, []);
  return hidden;
}
