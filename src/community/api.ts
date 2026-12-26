import { useSyncExternalStore } from "react";
import { workbenchUrl } from "../site-path";

export type GitHubUser = { id: string; login: string; name: string | null; avatarUrl: string; url: string; bio: string | null };
export type CommunitySession = {
  user: GitHubUser | null;
  internal: { name: string; canEnterWorkbench: boolean } | null;
  csrf: string;
  provider: "github" | "bitwork" | null;
  capabilities: { githubLogin: boolean; translatorApplications: false };
};
export function communityActorKey(session: CommunitySession | null | undefined) {
  if (session?.user?.id) return `github-${session.user.id}`;
  if (session?.provider === "bitwork" && session.internal?.name) return `bitwork-${encodeURIComponent(session.internal.name)}`;
  return "anonymous";
}
export type CommunityPost = {
  id: string;
  body: string;
  createdAt: string;
  updatedAt: string;
  url: string;
  author: GitHubUser;
  viewerCanUpdate?: boolean;
  viewerCanDelete?: boolean;
  replyTo?: string | null;
  replies?: CommunityPost[];
  repliesNextCursor?: string | null;
  discussionTitle?: string;
  resourceId?: string;
};
export type ResourceCommentsReply = { items: CommunityPost[]; nextCursor: string | null; discussionUrl?: string };
export type FeedbackIssue = {
  id: string;
  number: number;
  title: string;
  body: string;
  state: string;
  labels: string[];
  url: string;
  author: GitHubUser;
  createdAt: string;
  updatedAt: string;
  viewerCanUpdate?: boolean;
};
export class CommunityApiError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) { super(message); }
}

type SessionState = { status: "idle" | "loading" | "ready" | "error"; session: CommunitySession | null; error: string };
const serverState: SessionState = { status: "loading", session: null, error: "" };
let sessionState: SessionState = { status: "idle", session: null, error: "" };
let sessionRequest: Promise<void> | null = null;
const listeners = new Set<() => void>();
function emit(next: SessionState) { sessionState = next; for (const listener of listeners) listener(); }
function subscribe(listener: () => void) { listeners.add(listener); void loadCommunitySession(); return () => { listeners.delete(listener); }; }
function snapshot() { return sessionState.status === "idle" ? serverState : sessionState; }
export function useCommunitySession() { return useSyncExternalStore(subscribe, snapshot, () => serverState); }
export function loadCommunitySession(force = false): Promise<void> {
  if (sessionRequest) return sessionRequest;
  if (!force && (sessionState.status === "ready" || sessionState.status === "error")) return Promise.resolve();
  emit({ status: "loading", session: sessionState.session, error: "" });
  const request = communityRequest<CommunitySession>("session")
    .then(session => { if (sessionRequest === request) emit({ status: "ready", session, error: "" }); })
    .catch(error => { if (sessionRequest === request) emit({ status: "error", session: null, error: message(error) }); })
    .finally(() => { if (sessionRequest === request) sessionRequest = null; });
  sessionRequest = request;
  return request;
}
export function setCommunitySession(session: CommunitySession | null) { sessionRequest = null; emit({ status: "ready", session, error: "" }); }

export function communityRequestUrl(path: string) {
  const root = workbenchUrl("/api/community/");
  if (!root) throw new CommunityApiError("社区服务地址尚未配置。", 503);
  return `${root}${path.replace(/^\/+/, "")}`;
}
export function communityConfigured() { return !!workbenchUrl("/api/community/"); }
export async function communityRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = communityRequestUrl(path);
  const writing = !!init.method && init.method !== "GET";
  let response: Response;
  try {
    response = await fetch(url, { ...init, credentials: "include", headers: init.headers, signal: init.signal ?? AbortSignal.timeout(25_000) });
  } catch {
    throw new CommunityApiError(writing ? "连接中断，提交结果未确认。请核对后用相同内容重试。" : "无法连接社区服务，请稍后重试。", 0);
  }
  let value: any = null;
  try { value = await response.json(); } catch { /* An unavailable backend may return a non-JSON error page. */ }
  if (!response.ok) throw new CommunityApiError(typeof value?.error === "string" ? value.error : `社区服务暂不可用（HTTP ${response.status}）。`, response.status, value?.code);
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new CommunityApiError(writing ? "未收到有效的提交回执，请核对后用相同内容重试。" : "社区服务返回了无效数据，请重试。", 502);
  }
  return value as T;
}
export async function communityWrite<T>(path: string, method: "POST" | "PATCH" | "DELETE", payload?: unknown): Promise<T> {
  const previous = sessionState.session;
  if (sessionState.status !== "ready") await loadCommunitySession();
  const actor = communityActorKey(sessionState.session);
  if (previous && communityActorKey(previous) !== actor) {
    throw new CommunityApiError("登录账号已切换，请确认当前身份后再操作。", 409, "SESSION_CHANGED");
  }
  const csrf = sessionState.session?.csrf ?? "";
  if (!csrf) throw new CommunityApiError("社区登录状态或 CSRF 校验已失效。请重新登录后再提交。", 401);
  const send = (token: string) => {
    const headers = new Headers({ "Content-Type": "application/json" });
    headers.set("x-community-csrf", token);
    return communityRequest<T>(path, { method, headers, ...(payload === undefined ? {} : { body: JSON.stringify(payload) }) });
  };
  try {
    return await send(csrf);
  } catch (error) {
    if (error instanceof CommunityApiError && error.status === 403 && error.code === "COMMUNITY_CSRF_MISMATCH") {
      await loadCommunitySession(true);
      const refreshedCsrf = sessionState.session?.csrf ?? "";
      if (refreshedCsrf && actor !== communityActorKey(sessionState.session)) {
        throw new CommunityApiError("登录账号已切换，请确认当前身份后再操作。", 409, "SESSION_CHANGED");
      }
      if (refreshedCsrf) return await send(refreshedCsrf);
    }
    if (error instanceof CommunityApiError && error.status === 401) {
      void loadCommunitySession(true);
    }
    throw error;
  }
}

const authNoticeMessages: Record<string, string> = {
  github_cancelled: "已取消 GitHub 授权。",
  github_not_linked: "此 GitHub 账号尚未绑定工作台成员账号。",
  identity_conflict: "此 GitHub 身份或工作台账号已绑定其他账号，请先解除原有绑定。",
  session_changed: "登录身份已变化，请确认当前账号后重试。",
  account_disabled: "绑定的工作台账号已停用。",
  not_configured: "社区服务尚未完成 GitHub 安全配置。",
  github_unavailable: "GitHub 登录暂时不可用，请稍后重试。",
};

export function consumeAuthNotice(): string {
  if (typeof window === "undefined") return "";
  const url = new URL(window.location.href);
  const code = url.searchParams.get("authNotice");
  if (!code) return "";
  url.searchParams.delete("authNotice");
  const next = `${url.pathname}${url.search}${url.hash}`;
  window.history.replaceState(null, "", next || "/");
  return Object.hasOwn(authNoticeMessages, code) ? authNoticeMessages[code] : "";
}

export function plainExcerpt(body: string, maxLength = 180): string {
  const cleaned = body
    .replace(/\r\n/g, "\n")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/\n*---\n关联作品：\[[^\]]*\]\([^)]*\)\s*$/g, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/[`*_~]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned.length > maxLength ? `${cleaned.slice(0, maxLength - 1).trimEnd()}…` : cleaned;
}
export function communityLoginUrl(returnTo: string, intent: "community" | "link" = "community") {
  const safeReturn = /^\/(?:account|feedback|profile|resources)(?:\/|\?|$)/.test(returnTo) && !returnTo.startsWith("//") ? returnTo : "/account/";
  const query = new URLSearchParams({ intent, returnTo: safeReturn });
  const root = workbenchUrl("/api/community/");
  return root ? `${root}${`auth/github/start?${query}`}` : "";
}
export function safeExternalUrl(value: string | undefined) {
  if (!value) return "";
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password ? url.href : ""; } catch { return ""; }
}
function message(error: unknown) { return error instanceof Error ? error.message : "社区服务暂不可用。"; }

export function appendUnique<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const seen = new Set(current.map(item => item.id));
  const result = [...current];
  for (const item of incoming) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

type PendingWrite<T> = { requestId: string; fingerprint: string; payload: T; uncertain: boolean };
export function readPendingWrite<T>(key: string): PendingWrite<T> | null {
  try { const value = sessionStorage.getItem(key); return value ? JSON.parse(value) as PendingWrite<T> : null; } catch { return null; }
}
export function writeRequestId<T>(key: string, payload: T, existing: PendingWrite<T> | null): PendingWrite<T> {
  const fingerprint = JSON.stringify(payload);
  if (existing?.uncertain && existing.fingerprint !== fingerprint) throw new Error("上次提交结果尚未确认。请先重试相同内容，避免重复发布。");
  const next = existing?.fingerprint === fingerprint ? existing : { requestId: crypto.randomUUID(), fingerprint, payload, uncertain: false };
  try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* In-memory pending state still prevents same-view duplicate retries. */ }
  return next;
}
export function isUnconfirmedWrite(error: unknown) {
  return !(error instanceof CommunityApiError) || error.status === 0 || error.status >= 500 ||
    error.code === "COMMUNITY_RESULT_UNCERTAIN" || error.code === "COMMUNITY_REQUEST_CONFLICT";
}

export function markWriteUncertain<T>(key: string, pending: PendingWrite<T>) {
  const next = { ...pending, uncertain: true };
  try { sessionStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the live form usable without session storage. */ }
  return next;
}
export function clearPendingWrite(key: string) { try { sessionStorage.removeItem(key); } catch { /* Storage may be unavailable. */ } }

