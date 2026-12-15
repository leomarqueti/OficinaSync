import { useEffect, useSyncExternalStore } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { API_URL, apiFetch } from "./api";
import { playAlert, unlockAudio } from "./alertSound";
import {
  alertFor,
  base64UrlToBytes,
  messagePreview,
  parseSse,
  reconnectDelay,
  titleWithUnread,
  type ChatMessage,
  type UnreadSummary,
} from "./chat";

/**
 * Ligação ao vivo do chat, uma só por aba, que continua de pé enquanto a pessoa troca de tela.
 * Recebe as mensagens (Server-Sent Events via fetch, para mandar o login no cabeçalho),
 * mantém o número de não lidas, toca o aviso e mostra o balãozinho de "nova mensagem".
 */

export type ChatLiveState = {
  connected: boolean;
  unreadTotal: number;
  urgent: boolean;
  byConversation: Record<number, number>;
};

type MessageListener = (m: ChatMessage) => void;

let state: ChatLiveState = { connected: false, unreadTotal: 0, urgent: false, byConversation: {} };
const stateListeners = new Set<() => void>();
const messageListeners = new Set<MessageListener>();

let running = false;
let meId: number | null = null;
let openConversationId: number | null = null;
let abort: AbortController | null = null;
let attempt = 0;
let navigateFn: ((to: string) => void) | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

function setState(next: Partial<ChatLiveState>) {
  state = { ...state, ...next };
  stateListeners.forEach((l) => l());
  try {
    document.title = titleWithUnread(document.title, state.unreadTotal);
    const nav = navigator as Navigator & { setAppBadge?: (n?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (state.unreadTotal > 0) void nav.setAppBadge?.(state.unreadTotal).catch(() => undefined);
    else void nav.clearAppBadge?.().catch(() => undefined);
  } catch {
    // sem document/navigator (teste) ou sem selinho no ícone
  }
}

export async function refreshUnread(): Promise<void> {
  try {
    const u = await apiFetch<UnreadSummary>("/chat/unread", { silent: true });
    const byConversation: Record<number, number> = {};
    u.conversations.forEach((c) => (byConversation[c.conversation_id] = c.unread));
    setState({ unreadTotal: u.total, urgent: u.urgent, byConversation });
  } catch {
    // sem conexão: tenta de novo quando o ao vivo voltar
  }
}

const pageVisible = () => typeof document === "undefined" || document.visibilityState === "visible";

async function showSystemNotification(m: ChatMessage, title: string) {
  // com o aviso de app fechado ligado, o próprio celular já mostra (mesma etiqueta, não duplica)
  if (pushActive || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const options: NotificationOptions & { renotify?: boolean; vibrate?: number[]; requireInteraction?: boolean } = {
      body: messagePreview(m),
      tag: `chat-${m.conversation_id}`,
      renotify: true,
      requireInteraction: m.urgent,
      icon: "/icon-192.png",
      data: { url: `/conversas/${m.conversation_id}` },
    };
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {
    // aparelho sem aviso do sistema
  }
}

function handleMessage(m: ChatMessage) {
  messageListeners.forEach((l) => l(m));
  const kind = alertFor({ message: m, meId, openConversationId, pageVisible: pageVisible() });
  if (kind === "none") return;

  const readingNow = kind === "soft";
  if (!readingNow) {
    const byConversation = { ...state.byConversation, [m.conversation_id]: (state.byConversation[m.conversation_id] ?? 0) + 1 };
    setState({ unreadTotal: state.unreadTotal + 1, urgent: state.urgent || m.urgent, byConversation });
  }
  playAlert(kind);

  if (readingNow) return;
  const title = m.urgent ? `🚨 ${m.sender.name} está chamando atenção` : m.sender.name;
  if (pageVisible()) {
    toast(title, {
      description: messagePreview(m),
      duration: m.urgent ? 15_000 : 6000,
      action: { label: "Abrir", onClick: () => navigateFn?.(`/conversas/${m.conversation_id}`) },
    });
  } else {
    void showSystemNotification(m, title);
  }
}

async function connect(): Promise<void> {
  const token = localStorage.getItem("token");
  if (!token || !running) return;
  abort = new AbortController();
  try {
    const res = await fetch(`${API_URL}/chat/stream`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "text/event-stream" },
      signal: abort.signal,
      cache: "no-store",
    });
    if (res.status === 401 || res.status === 403) {
      running = false; // login venceu ou acesso desativado: a tela pede login de novo
      setState({ connected: false });
      return;
    }
    if (!res.ok || !res.body) throw new Error(`stream ${res.status}`);

    attempt = 0;
    setState({ connected: true });
    void refreshUnread();

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      const parsed = parseSse(buffer, decoder.decode(value, { stream: true }));
      buffer = parsed.rest;
      for (const ev of parsed.events) {
        if (ev.event === "message") handleMessage(JSON.parse(ev.data) as ChatMessage);
        else if (ev.event === "read") void refreshUnread();
        else if (ev.event === "logout") running = false;
      }
    }
  } catch {
    // caiu a internet, o servidor reiniciou ou a aba fechou a conexão
  }
  setState({ connected: false });
  if (!running) return;
  retryTimer = setTimeout(() => void connect(), reconnectDelay(attempt));
  attempt += 1;
}

function onVisible() {
  if (!pageVisible() || !running) return;
  void refreshUnread();
  if (!state.connected && retryTimer) {
    // voltou para o app: não espera o tempo de nova tentativa
    clearTimeout(retryTimer);
    retryTimer = null;
    attempt = 0;
    void connect();
  }
}

function onFirstTouch() {
  unlockAudio();
}

/** Liga o ao vivo (uma vez só). */
export function startChat(userId: number): void {
  meId = userId;
  if (running || typeof window === "undefined" || !localStorage.getItem("token")) return;
  running = true;
  attempt = 0;
  document.addEventListener("visibilitychange", onVisible);
  window.addEventListener("pointerdown", onFirstTouch, { passive: true });
  window.addEventListener("keydown", onFirstTouch);
  void detectPush();
  void connect();
}

/** Desliga ao sair da conta e para de avisar neste aparelho. */
export async function stopChat(token: string | null): Promise<void> {
  running = false;
  abort?.abort();
  if (retryTimer) clearTimeout(retryTimer);
  document.removeEventListener("visibilitychange", onVisible);
  setState({ connected: false, unreadTotal: 0, urgent: false, byConversation: {} });
  if (token) await disablePushHere(token);
}

export function setOpenConversation(id: number | null): void {
  openConversationId = id;
}

export function onChatMessage(listener: MessageListener): () => void {
  messageListeners.add(listener);
  return () => messageListeners.delete(listener);
}

/** Zera o selinho de uma conversa na hora (a confirmação chega do servidor depois). */
export function clearConversationBadge(id: number): void {
  const n = state.byConversation[id] ?? 0;
  if (n === 0) return;
  const byConversation = { ...state.byConversation, [id]: 0 };
  setState({ unreadTotal: Math.max(0, state.unreadTotal - n), byConversation });
}

const subscribe = (l: () => void) => {
  stateListeners.add(l);
  return () => stateListeners.delete(l);
};

/** Liga o ao vivo e aponta o "Abrir" do aviso para a navegação da tela (fica no AppShell). */
export function useStartChat(userId: number | null): void {
  const navigate = useNavigate();
  useEffect(() => {
    navigateFn = navigate;
  }, [navigate]);
  useEffect(() => {
    if (userId) startChat(userId);
  }, [userId]);
}

/** Não lidas e conexão, para os selinhos do menu e a lista de conversas. */
export function useChatState(): ChatLiveState {
  return useSyncExternalStore(subscribe, () => state, () => state);
}

// ---------- aviso com o app fechado (Web Push) ----------

let pushActive = false;

export type AlertsStatus = {
  notifications: NotificationPermission | "unsupported";
  push: boolean;
  /** iPhone só recebe aviso com o app instalado na tela de início. */
  needsInstall: boolean;
};

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

function isStandalone() {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

async function readyRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (!("serviceWorker" in navigator)) return null;
  return Promise.race([
    navigator.serviceWorker.ready,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000)),
  ]);
}

async function detectPush() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    pushActive = Boolean(await reg?.pushManager?.getSubscription());
  } catch {
    pushActive = false;
  }
}

export async function alertsStatus(): Promise<AlertsStatus> {
  await detectPush();
  const supported = typeof Notification !== "undefined";
  return {
    notifications: supported ? Notification.permission : "unsupported",
    push: pushActive,
    needsInstall: isIos() && !isStandalone(),
  };
}

/** Botão "Ligar avisos": libera o som, pede permissão e registra este aparelho para avisos com o app fechado. */
export async function enableAlerts(): Promise<AlertsStatus> {
  unlockAudio();
  if (typeof Notification !== "undefined" && Notification.permission === "default") {
    await Notification.requestPermission();
  }
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    const reg = await readyRegistration();
    if (reg?.pushManager) {
      try {
        const { public_key } = await apiFetch<{ public_key: string }>("/chat/push/key", { silent: true });
        const sub =
          (await reg.pushManager.getSubscription()) ??
          (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(public_key) }));
        await apiFetch("/chat/push/subscribe", { method: "POST", json: sub.toJSON(), silent: true });
        pushActive = true;
      } catch {
        pushActive = false;
      }
    }
  }
  return alertsStatus();
}

async function disablePushHere(token: string) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return;
    await fetch(`${API_URL}/chat/push/unsubscribe`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint }),
    }).catch(() => undefined);
    await sub.unsubscribe();
    pushActive = false;
  } catch {
    // sem service worker: nada a desligar
  }
}
