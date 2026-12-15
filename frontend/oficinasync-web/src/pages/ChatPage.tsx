import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import {
  ArrowLeft,
  BellRing,
  Camera,
  ImagePlus,
  Loader2,
  Megaphone,
  SendHorizontal,
  Siren,
  Users,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Lightbox, type LightboxMedia } from "@/components/media/Lightbox";
import { useShellMode } from "@/components/shell/ModeContext";
import { useDarkTheme } from "@/hooks/useDarkTheme";
import { apiFetch, ApiError } from "@/lib/api";
import { playAlert, setSoundEnabled, soundEnabled, unlockAudio } from "@/lib/alertSound";
import {
  clockOf,
  dayLabel,
  formatChatTime,
  initials,
  mergeMessages,
  roleNames,
  unreadLabel,
  type ChatMessage,
  type ConversationHeader,
  type ConversationSummary,
  type HistoryPage,
} from "@/lib/chat";
import {
  alertsStatus,
  clearConversationBadge,
  enableAlerts,
  onChatMessage,
  refreshUnread,
  setOpenConversation,
  useChatState,
  type AlertsStatus,
} from "@/lib/chatClient";
import { compressImage } from "@/lib/imageCompression";
import { useMe } from "@/lib/me";
import { cn } from "@/lib/utils";

function Avatar({ name, group, size = "md" }: { name: string; group?: boolean; size?: "md" | "sm" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-display font-extrabold",
        size === "md" ? "h-12 w-12 text-base" : "h-9 w-9 text-xs",
        group ? "bg-brand text-brand-foreground" : "bg-white/10 text-white",
      )}
    >
      {group ? <Users className={size === "md" ? "h-6 w-6" : "h-4 w-4"} /> : initials(name)}
    </span>
  );
}

// ---------------------------------------------------------------- avisos

function AlertsCard() {
  const [status, setStatus] = useState<AlertsStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [sound, setSound] = useState(soundEnabled());

  useEffect(() => {
    void alertsStatus().then(setStatus);
  }, []);

  const allOn = status?.push && status.notifications === "granted";

  async function turnOn() {
    setBusy(true);
    try {
      const next = await enableAlerts();
      setStatus(next);
      if (next.notifications === "denied") {
        toast.error("O navegador bloqueou os avisos. Libere nas configurações do site e tente de novo.");
      } else if (next.push) {
        toast.success("Avisos ligados neste aparelho.");
      }
    } finally {
      setBusy(false);
    }
  }

  function toggleSound() {
    const next = !sound;
    setSoundEnabled(next);
    setSound(next);
    if (next) {
      unlockAudio();
      playAlert("message");
    }
  }

  return (
    <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
      <div className="flex items-start gap-3">
        <BellRing className="mt-0.5 h-6 w-6 shrink-0 text-brand" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-base font-bold">
            {allOn ? "Avisos ligados neste aparelho" : "Ligue os avisos para não perder mensagem"}
          </h2>
          <p className="mt-1 text-sm text-white/70">
            {allOn
              ? "Com o app aberto toca um som alto. Fechado, chega como notificação."
              : "Com o app aberto toca um som alto. Ligando aqui, chega notificação mesmo com o app fechado."}
          </p>
          {status?.needsInstall ? (
            <p className="mt-2 text-sm text-amber-300">
              No iPhone, a notificação com o app fechado só funciona com o OficinaSync na tela de início (Compartilhar,
              depois Adicionar à Tela de Início).
            </p>
          ) : null}
          {status?.notifications === "unsupported" ? (
            <p className="mt-2 text-sm text-white/60">Este navegador não mostra notificação. O som com o app aberto continua.</p>
          ) : null}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {!allOn && status?.notifications !== "unsupported" ? (
          <button
            type="button"
            onClick={() => void turnOn()}
            disabled={busy}
            className="flex min-h-11 items-center gap-2 rounded-xl bg-brand px-4 font-bold text-brand-foreground disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <BellRing className="h-4 w-4" />}
            Ligar avisos
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => {
            unlockAudio();
            playAlert("message");
          }}
          className="min-h-11 rounded-xl border border-white/15 px-4 font-semibold"
        >
          Testar som
        </button>
        <button
          type="button"
          onClick={toggleSound}
          aria-pressed={sound}
          className="flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-4 font-semibold"
        >
          {sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          {sound ? "Som ligado" : "Som desligado"}
        </button>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------- lista

export function ChatListPage() {
  useDarkTheme();
  const navigate = useNavigate();
  const live = useChatState();
  const [items, setItems] = useState<ConversationSummary[] | null>(null);
  const [opening, setOpening] = useState<number | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      apiFetch<ConversationSummary[]>("/chat/conversations", { silent: true })
        .then((list) => {
          if (alive) setItems(list);
        })
        .catch((e: unknown) => {
          if (!alive) return;
          setItems((current) => current ?? []);
          if (e instanceof ApiError && e.status !== 0) toast.error(e.message);
        });
    void load();
    const off = onChatMessage(() => void load());
    return () => {
      alive = false;
      off();
    };
  }, []);

  async function open(item: ConversationSummary) {
    if (item.conversation_id) {
      navigate(`/conversas/${item.conversation_id}`);
      return;
    }
    if (!item.other_user) return;
    setOpening(item.other_user.user_id);
    try {
      const conv = await apiFetch<{ conversation_id: number }>(`/chat/direct/${item.other_user.user_id}`, {
        method: "POST",
      });
      navigate(`/conversas/${conv.conversation_id}`);
    } catch {
      setOpening(null);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 px-4 py-5">
      <header>
        <h1 className="font-display text-2xl font-extrabold">Conversas</h1>
        <p className="text-sm text-white/60">Só a sua equipe vê. Nada daqui vai para o cliente.</p>
      </header>

      <AlertsCard />

      {items === null ? (
        <div className="flex justify-center py-10">
          <Loader2 className="h-6 w-6 animate-spin text-brand" aria-label="Carregando" />
        </div>
      ) : (
        <ul className="divide-y divide-white/5 overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
          {items.map((item) => {
            const key = item.conversation_id ? `c${item.conversation_id}` : `u${item.other_user?.user_id}`;
            const unread = item.conversation_id
              ? (live.byConversation[item.conversation_id] ?? item.unread)
              : 0;
            const isGroup = item.kind === "group";
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => void open(item)}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-white/5"
                >
                  <Avatar name={item.title} group={isGroup} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="truncate font-bold">{item.title}</span>
                      {item.last_message ? (
                        <span className={cn("shrink-0 text-xs", unread ? "text-brand" : "text-white/50")}>
                          {formatChatTime(item.last_message.at)}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-sm", unread ? "text-white" : "text-white/60")}>
                        {item.last_message
                          ? `${isGroup ? `${item.last_message.sender_name.split(" ")[0]}: ` : ""}${item.last_message.preview}`
                          : isGroup
                            ? `${item.members_count ?? 0} pessoas da oficina`
                            : item.other_user
                              ? roleNames[item.other_user.role]
                              : ""}
                      </span>
                      {opening === item.other_user?.user_id ? (
                        <Loader2 className="h-4 w-4 animate-spin text-brand" />
                      ) : unread ? (
                        <span
                          className={cn(
                            "min-w-6 shrink-0 rounded-full px-1.5 py-0.5 text-center text-xs font-extrabold",
                            item.urgent_unread ? "animate-pulse bg-red-500 text-white" : "bg-brand text-brand-foreground",
                          )}
                        >
                          {unreadLabel(unread)}
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {items.length <= 1 ? (
            <li className="px-4 py-4 text-sm text-white/60">
              Ainda não tem mais ninguém na equipe. Convide em Equipe e a pessoa aparece aqui.
            </li>
          ) : null}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- conversa

function MessageBubble({
  m,
  mine,
  showName,
  onOpenPhoto,
}: {
  m: ChatMessage;
  mine: boolean;
  showName: boolean;
  onOpenPhoto: (media: LightboxMedia) => void;
}) {
  return (
    <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
      <div
        className={cn(
          "max-w-[82%] rounded-2xl px-3 py-2 text-[15px] leading-snug shadow",
          m.urgent
            ? "border-2 border-red-500 bg-red-500/15"
            : mine
              ? "bg-brand/90 text-brand-foreground"
              : "bg-white/10 text-white",
          mine ? "rounded-br-md" : "rounded-bl-md",
        )}
      >
        {showName && !mine ? <p className="mb-0.5 text-xs font-bold text-brand">{m.sender.name}</p> : null}
        {m.urgent ? (
          <p className="mb-1 flex items-center gap-1 text-xs font-extrabold uppercase text-red-400">
            <Siren className="h-3.5 w-3.5" aria-hidden="true" /> Chamando atenção
          </p>
        ) : null}
        {m.photo_url ? (
          <button
            type="button"
            className="mb-1 block overflow-hidden rounded-xl"
            onClick={() => onOpenPhoto({ url: m.photo_url!, mime_type: "image/jpeg", label: m.body })}
          >
            <img src={m.photo_url} alt="Foto enviada" loading="lazy" className="max-h-72 w-full object-cover" />
          </button>
        ) : null}
        {m.body ? <p className="whitespace-pre-wrap break-words">{m.body}</p> : null}
        <p className={cn("mt-0.5 text-right text-[11px]", mine && !m.urgent ? "text-brand-foreground/70" : "text-white/50")}>
          {clockOf(m.created_at)}
        </p>
      </div>
    </div>
  );
}

export function ChatThreadPage() {
  useDarkTheme();
  const { id } = useParams();
  const conversationId = Number(id);
  const navigate = useNavigate();
  const { me } = useMe();
  const { mode } = useShellMode();

  const [header, setHeader] = useState<ConversationHeader | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [notFound, setNotFound] = useState(false);

  const [text, setText] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [lightbox, setLightbox] = useState<LightboxMedia | null>(null);

  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const keepOffset = useRef<number | null>(null);
  const readTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);

  const markRead = useCallback(
    (lastId: number) => {
      if (!lastId || document.visibilityState !== "visible") return;
      clearConversationBadge(conversationId);
      if (readTimer.current) clearTimeout(readTimer.current);
      readTimer.current = setTimeout(() => {
        void apiFetch(`/chat/conversations/${conversationId}/read`, {
          method: "POST",
          json: { message_id: lastId },
          silent: true,
        })
          .then(() => refreshUnread())
          .catch(() => undefined);
      }, 500);
    },
    [conversationId],
  );

  // carrega cabeçalho e últimas mensagens
  useEffect(() => {
    if (!Number.isInteger(conversationId) || conversationId <= 0) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setNotFound(false);
    setMessages([]);
    stickToBottom.current = true;
    Promise.all([
      apiFetch<ConversationHeader>(`/chat/conversations/${conversationId}`, { silent: true }),
      apiFetch<HistoryPage>(`/chat/conversations/${conversationId}/messages`, { silent: true }),
    ])
      .then(([h, page]) => {
        if (cancelled) return;
        setHeader(h);
        setMessages(page.messages);
        setHasMore(page.has_more);
        const last = page.messages[page.messages.length - 1];
        if (last) markRead(last.message_id);
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [conversationId, markRead]);

  // mensagens ao vivo desta conversa
  useEffect(() => {
    setOpenConversation(conversationId);
    const off = onChatMessage((m) => {
      if (m.conversation_id !== conversationId) return;
      setMessages((current) => mergeMessages(current, [m]));
      markRead(m.message_id);
    });
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      setMessages((current) => {
        const last = current[current.length - 1];
        if (last) markRead(last.message_id);
        return current;
      });
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      off();
      setOpenConversation(null);
      document.removeEventListener("visibilitychange", onVisible);
      if (readTimer.current) clearTimeout(readTimer.current);
    };
  }, [conversationId, markRead]);

  // rolagem: fica no fim quando chega mensagem, e não pula ao carregar as anteriores
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    if (keepOffset.current !== null) {
      el.scrollTop = el.scrollHeight - keepOffset.current;
      keepOffset.current = null;
    } else if (stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages]);

  function onScroll() {
    const el = scroller.current;
    if (!el) return;
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
  }

  async function loadOlder() {
    const first = messages[0];
    if (!first || loadingOlder) return;
    setLoadingOlder(true);
    try {
      const page = await apiFetch<HistoryPage>(
        `/chat/conversations/${conversationId}/messages?before=${first.message_id}`,
      );
      const el = scroller.current;
      keepOffset.current = el ? el.scrollHeight - el.scrollTop : null;
      setMessages((current) => mergeMessages(current, page.messages));
      setHasMore(page.has_more);
    } catch {
      // toast já saiu
    } finally {
      setLoadingOlder(false);
    }
  }

  async function pickPhoto(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Só dá para mandar foto aqui.");
      return;
    }
    const small = await compressImage(file);
    setPhoto(small);
    setPhotoPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return URL.createObjectURL(small);
    });
  }

  function clearPhoto() {
    setPhoto(null);
    setPhotoPreview((old) => {
      if (old) URL.revokeObjectURL(old);
      return null;
    });
  }

  async function send() {
    const body = text.trim();
    if (sending || (!body && !photo && !urgent)) return;
    unlockAudio();
    setSending(true);
    const form = new FormData();
    if (body) form.append("body", body);
    if (urgent) form.append("urgent", "true");
    if (photo) form.append("photo", photo);
    try {
      const sent = await apiFetch<ChatMessage>(`/chat/conversations/${conversationId}/messages`, {
        method: "POST",
        body: form,
      });
      stickToBottom.current = true;
      setMessages((current) => mergeMessages(current, [sent]));
      setText("");
      setUrgent(false);
      clearPhoto();
    } catch {
      // toast de erro já saiu; o texto continua na caixa para tentar de novo
    } finally {
      setSending(false);
    }
  }

  const blocked = header?.kind === "direct" && !header.other_active;
  const canSend = !sending && !blocked && (text.trim().length > 0 || photo !== null || urgent);
  const isGroup = header?.kind === "group";

  const frame =
    mode === "simple"
      ? "fixed inset-0 z-40 flex flex-col bg-[#0a0a0a] pb-[env(safe-area-inset-bottom)]"
      : "mx-auto flex h-[calc(100dvh-3.5rem)] w-full max-w-3xl flex-col";

  return (
    <div className={frame}>
      <header className="flex items-center gap-3 border-b border-white/10 px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <button
          type="button"
          aria-label="Voltar para as conversas"
          onClick={() => navigate("/conversas")}
          className="flex h-11 w-11 items-center justify-center rounded-full active:bg-white/10"
        >
          <ArrowLeft className="h-6 w-6" />
        </button>
        {header ? (
          <>
            <Avatar name={header.title} group={isGroup} size="sm" />
            <div className="min-w-0">
              <p className="truncate font-display font-bold">{header.title}</p>
              <p className="truncate text-xs text-white/60">
                {isGroup
                  ? header.members
                      ?.filter((p) => p.user_id !== me?.user_id)
                      .map((p) => p.name.split(" ")[0])
                      .join(", ") || "Só você por enquanto"
                  : header.other_user
                    ? roleNames[header.other_user.role]
                    : ""}
              </p>
            </div>
          </>
        ) : null}
      </header>

      <div ref={scroller} onScroll={onScroll} className="flex-1 space-y-1.5 overflow-y-auto px-3 py-3">
        {loading ? (
          <div className="flex justify-center py-10">
            <Loader2 className="h-6 w-6 animate-spin text-brand" aria-label="Carregando" />
          </div>
        ) : notFound ? (
          <p className="py-10 text-center text-white/60">Essa conversa não existe ou não é sua.</p>
        ) : (
          <>
            {hasMore ? (
              <div className="flex justify-center pb-2">
                <button
                  type="button"
                  onClick={() => void loadOlder()}
                  disabled={loadingOlder}
                  className="min-h-10 rounded-full border border-white/15 px-4 text-sm font-semibold"
                >
                  {loadingOlder ? "Carregando..." : "Ver mensagens anteriores"}
                </button>
              </div>
            ) : null}
            {messages.length === 0 ? (
              <p className="py-10 text-center text-white/60">
                {isGroup ? "Mande a primeira mensagem para a oficina toda." : "Mande a primeira mensagem."}
              </p>
            ) : null}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const newDay = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
              const showName = isGroup && (newDay || prev?.sender.user_id !== m.sender.user_id);
              return (
                <Fragment key={m.message_id}>
                  {newDay ? (
                    <p className="py-2 text-center text-xs font-semibold text-white/50">{dayLabel(m.created_at)}</p>
                  ) : null}
                  <MessageBubble
                    m={m}
                    mine={m.sender.user_id === me?.user_id}
                    showName={showName}
                    onOpenPhoto={setLightbox}
                  />
                </Fragment>
              );
            })}
          </>
        )}
      </div>

      {notFound ? null : blocked ? (
        <p className="border-t border-white/10 px-4 py-4 text-center text-sm text-white/70">
          Essa pessoa foi desativada da equipe. Dá para ler, mas não dá para mandar mensagem.
        </p>
      ) : (
        <div className="border-t border-white/10 bg-[#0d0d0d] px-3 pb-3 pt-2">
          {photoPreview ? (
            <div className="relative mb-2 inline-block">
              <img src={photoPreview} alt="Foto escolhida" className="h-24 rounded-xl object-cover" />
              <button
                type="button"
                aria-label="Tirar a foto"
                onClick={clearPhoto}
                className="absolute -right-2 -top-2 flex h-8 w-8 items-center justify-center rounded-full bg-black/80"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : null}

          <button
            type="button"
            aria-pressed={urgent}
            onClick={() => setUrgent((v) => !v)}
            className={cn(
              "mb-2 flex min-h-10 items-center gap-2 rounded-full border px-3 text-sm font-bold",
              urgent ? "border-red-500 bg-red-500 text-white" : "border-white/15 text-white/80",
            )}
          >
            <Megaphone className="h-4 w-4" aria-hidden="true" />
            {urgent ? "Vai chamar atenção com alarme" : "Chamar atenção"}
          </button>

          <div className="flex items-end gap-2">
            <button
              type="button"
              aria-label="Tirar foto"
              onClick={() => cameraInput.current?.click()}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
            >
              <Camera className="h-6 w-6" />
            </button>
            <button
              type="button"
              aria-label="Escolher foto da galeria"
              onClick={() => galleryInput.current?.click()}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
            >
              <ImagePlus className="h-6 w-6" />
            </button>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey && mode !== "simple") {
                  e.preventDefault();
                  void send();
                }
              }}
              rows={1}
              maxLength={2000}
              placeholder={urgent ? "O que precisa? (pode mandar só o alarme)" : "Mensagem"}
              aria-label="Mensagem"
              className="max-h-32 min-h-12 flex-1 resize-none rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-[15px] outline-none focus:border-brand/60"
            />
            <button
              type="button"
              aria-label="Enviar"
              onClick={() => void send()}
              disabled={!canSend}
              className={cn(
                "flex h-12 w-12 shrink-0 items-center justify-center rounded-full disabled:opacity-40",
                urgent ? "bg-red-500 text-white" : "bg-brand text-brand-foreground",
              )}
            >
              {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <SendHorizontal className="h-6 w-6" />}
            </button>
          </div>

          <input
            ref={cameraInput}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              void pickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <input
            ref={galleryInput}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              void pickPhoto(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
        </div>
      )}

      <Lightbox media={lightbox} onClose={() => setLightbox(null)} />
    </div>
  );
}
