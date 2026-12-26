import { lazy, Suspense, useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Bug, Check, ChevronLeft, GitFork, MessageCircle, Plus, Send, Sparkles } from "lucide-react";
import AccountMenu from "../components/AccountMenu";
import { Brand } from "../components/Brand";
import { AuthorLink } from "../community/AuthorBadge";
import { appendUnique, communityActorKey, communityLoginUrl, communityRequest, communityWrite, consumeAuthNotice, loadCommunitySession, plainExcerpt, type CommunityPost, type FeedbackIssue, useCommunitySession } from "../community/api";
import { usePendingComposer } from "../community/usePendingComposer";
import { sitePath } from "../site-path";
import snapshot from "../data/resources.json";
import type { ResourceItem } from "../types";
import "../styles/community.css";

// The list uses plain excerpts and should not pay for the Markdown parser.
const Markdown = lazy(() => import("../community/MarkdownText"));
function MarkdownText({ children }: { children: string }) {
  return <Suspense fallback={<div className="community-help">{children}</div>}><Markdown>{children}</Markdown></Suspense>;
}
function IssueState({ issue }: { issue: FeedbackIssue }) {
  const closed = issue.state === "closed";
  return <span className="feedback-state" data-closed={closed}>
    <span>#{issue.number}</span>{closed ? "已关闭" : "开放中"}
  </span>;
}

type FeedbackDraft = { type: "bug" | "suggestion"; title: string; body: string; resourceId: string };
type FeedbackEditDraft = { type: "bug" | "suggestion"; title: string; body: string };
const emptyDraft: FeedbackDraft = { type: "bug", title: "", body: "", resourceId: "" };
function displayDate(value: string) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? "时间未知" : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(date); }
function splitTitlePrefix(raw: string): { type: "bug" | "suggestion"; title: string } {
  const match = /^\[(问题|建议)\]\s*/.exec(raw);
  return {
    type: match?.[1] === "建议" ? "suggestion" : "bug",
    title: raw.replace(/^\[(?:问题|建议)\]\s*/, ""),
  };
}

export default function FeedbackPage() {
  const sessionState = useCommunitySession();
  const session = sessionState.session, actorKey = communityActorKey(session), composer = usePendingComposer<FeedbackDraft>(`bw-community:new-feedback:${actorKey}`, emptyDraft);
  // The server may jump over PR-only pages. Previous must follow the actual traversal.
  const [pages, setPages] = useState([1]);
  const page = pages[pages.length - 1];
  const [readError, setReadError] = useState("");
  const [notice, setNotice] = useState("");
  const [issueNumber, setIssueNumber] = useState<number | null>(null), [items, setItems] = useState<FeedbackIssue[]>([]), [nextPage, setNextPage] = useState<number | null>(null), [detail, setDetail] = useState<{ item: FeedbackIssue; comments: CommunityPost[] } | null>(null), [nextCommentsPage, setNextCommentsPage] = useState<number | null>(null), [loading, setLoading] = useState(false), [error, setError] = useState(""), [busy, setBusy] = useState(false), [editing, setEditing] = useState(false);
  const replyComposer = usePendingComposer<{ body: string }>(`bw-community:feedback-comment:${actorKey}:${issueNumber ?? 0}`, { body: "" });
  const issueEditComposer = usePendingComposer<FeedbackEditDraft>(`bw-community:feedback-edit:${actorKey}:${issueNumber ?? 0}`, { type: "bug", title: "", body: "" });
  const [routeReady, setRouteReady] = useState(false);
  const loginHref = communityLoginUrl(routeReady ? `${location.pathname}${location.search}` : "/feedback/") || sitePath("account/");
  useEffect(() => {
    const notice = consumeAuthNotice();
    if (notice) setNotice(notice);
    const value = Number(new URLSearchParams(location.search).get("issue"));
    setIssueNumber(Number.isSafeInteger(value) && value > 0 ? value : null);
    setRouteReady(true);
  }, []);
  async function loadList(target = page) {
    setLoading(true); setReadError("");
    setItems([]); setNextPage(null);
    try { const result = await communityRequest<{ items: FeedbackIssue[]; nextPage: number | null }>(`feedback?page=${target}`); setItems(result.items); setNextPage(result.nextPage); }
    catch (reason) { setReadError(reason instanceof Error ? reason.message : "无法载入意见反馈。"); }
    finally { setLoading(false); }
  }
  async function loadDetail(number = issueNumber, commentsPage = 1, append = false) {
    if (!number) return;
    setLoading(true); setReadError("");
    try {
      const result = await communityRequest<{ item: FeedbackIssue; comments: CommunityPost[]; nextCommentsPage?: number | null }>(`feedback/${number}?commentsPage=${commentsPage}`);
      setDetail(old => {
        const previous = append ? old?.comments ?? [] : [];
        return { item: append && old ? old.item : result.item, comments: appendUnique(previous, result.comments) };
      });
      setNextCommentsPage(result.nextCommentsPage ?? null);
    }
    catch (reason) { if (!append) { setDetail(null); setNextCommentsPage(null); } setReadError(reason instanceof Error ? reason.message : "无法载入该反馈。"); }
    finally { setLoading(false); }
  }
  useEffect(() => { if (!routeReady) return; if (issueNumber === null) void loadList(); else void loadDetail(issueNumber); }, [issueNumber, page, routeReady]);
  async function createIssue(event: FormEvent) {
    event.preventDefault(); if (busy || loading || !session?.user) return; setBusy(true); setError("");
    const payload: FeedbackDraft = { type: composer.draft.type, title: composer.draft.title.trim(), body: composer.draft.body.trim(), resourceId: composer.draft.resourceId };
    let intent;
    try {
      intent = composer.prepare(payload);
      const { resourceId, ...issue } = payload;
      const res = await communityWrite<{ item: FeedbackIssue }>("feedback", "POST", { ...issue, ...(resourceId ? { resourceId } : {}), requestId: intent.requestId });
      setItems(old => [res.item, ...old.filter(existing => existing.number !== res.item.number)]);
      composer.complete(); setPages([1]); setReadError("");
      setNotice(`反馈 #${res.item.number} 已提交。`);
      document.getElementById("feedback-list")?.scrollIntoView({ block: "start" });
    } catch (reason) { if (intent) composer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "反馈提交失败；草稿已保留。可用相同内容安全重试。"); }
    finally { setBusy(false); }
  }
  async function addComment(event: FormEvent) {
    event.preventDefault(); if (busy || !session?.user || !issueNumber) return; setBusy(true); setError("");
    const payload = { body: replyComposer.draft.body.trim() };
    let intent;
    try {
      intent = replyComposer.prepare(payload);
      const res = await communityWrite<{ comment: CommunityPost }>(`feedback/${issueNumber}/comments`, "POST", { ...payload, requestId: intent.requestId });
      setDetail(old => old ? {
        ...old,
        comments: [...old.comments.filter(comment => comment.id !== res.comment.id), res.comment],
      } : old);
      replyComposer.complete();
    }
    catch (reason) { if (intent) replyComposer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "评论提交失败；草稿已保留。可用相同内容安全重试。"); }
    finally { setBusy(false); }
  }
  async function updateIssue(event: FormEvent) {
    event.preventDefault(); if (busy || !issueNumber) return; setBusy(true); setError("");
    const payload: FeedbackEditDraft = { type: issueEditComposer.draft.type, title: issueEditComposer.draft.title.trim(), body: issueEditComposer.draft.body.trim() };
    let intent;
    try {
      intent = issueEditComposer.prepare(payload);
      const res = await communityWrite<{ item: FeedbackIssue }>(`feedback/${issueNumber}`, "PATCH", { ...payload, requestId: intent.requestId });
      setDetail(old => old ? { ...old, item: res.item } : old);
      setItems(old => old.map(item => item.number === res.item.number ? res.item : item));
      issueEditComposer.complete({ type: payload.type, title: "", body: "" });
      setEditing(false);
    }
    catch (reason) { if (intent) issueEditComposer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "编辑未确认；草稿已保留，相同内容重试会复用请求编号。"); }
    finally { setBusy(false); }
  }
  async function changeComment(comment: CommunityPost, action: "PATCH" | "DELETE", body?: string, requestId?: string) {
    if (busy) return; setBusy(true); setError("");
    try {
      const res = await communityWrite<{ comment?: CommunityPost; deleted?: boolean }>(`comments/${encodeURIComponent(comment.id)}?kind=issue`, action, action === "DELETE" ? { requestId: requestId ?? crypto.randomUUID() } : { body, requestId: requestId ?? crypto.randomUUID() });
      setDetail(old => {
        if (!old) return old;
        if (action === "DELETE") return { ...old, comments: old.comments.filter(item => item.id !== comment.id) };
        if (res.comment) return { ...old, comments: old.comments.map(item => item.id === comment.id ? res.comment! : item) };
        return old;
      });
    }
    catch (reason) { setError(reason instanceof Error ? reason.message : "评论修改未确认。"); throw reason; }
    finally { setBusy(false); }
  }
  return <main className="community-page">
    <header className="community-header"><Brand/><div className="community-header-actions"><a href={sitePath("resources/")}>汉化资源</a><AccountMenu/></div></header>
    <section className="community-heading"><p className="community-kicker">COMMUNITY · GITHUB ISSUES</p><h1>意见反馈</h1><p>查看已知问题，或用 GitHub 账号提交勘误和建议。</p></section>
    {notice && <p className="community-notice" role="status">{notice}</p>}
    {error && <p className="community-notice is-error" role="alert">{error}</p>}
    {readError && <p className="community-notice is-error" role="alert">
      {readError}
      <button type="button" className="community-button secondary" disabled={busy || loading} onClick={() => {
        if (!issueNumber) void loadList();
        else void loadDetail(issueNumber, nextCommentsPage ?? 1, !!detail && nextCommentsPage !== null);
      }}>重新加载</button>
    </p>}
    {sessionState.status === "error" && <p role="alert" className="community-notice is-error">无法读取登录状态。<button type="button" className="community-text-button" onClick={() => void loadCommunitySession(true)}>重试登录检查</button></p>}
    {loading && <p className="community-notice" role="status">正在读取 GitHub 反馈…</p>}
    {issueNumber !== null ? <section className="community-section community-feedback-detail">
      <a className="community-back-link" href={sitePath("feedback/")}><ChevronLeft size={16}/>全部反馈</a>
      {detail && <>
        <article className="community-card community-issue-card"><div className="community-issue-top"><IssueState issue={detail.item}/>{session?.user?.id === detail.item.author.id && <button className="community-text-button" type="button" disabled={busy || !issueEditComposer.ready} onClick={() => { if (!editing && !issueEditComposer.pending) { const parsed = splitTitlePrefix(detail.item.title); issueEditComposer.setDraft({ type: parsed.type, title: parsed.title, body: detail.item.body }); } setEditing(value => !value); }}>{editing ? "取消编辑" : "编辑反馈"}</button>}</div>
          {editing ? <form className="community-form" onSubmit={updateIssue}>
            <div className="community-type-switch" role="group" aria-label="反馈类型"><button type="button" disabled={busy || issueEditComposer.locked} aria-pressed={issueEditComposer.draft.type === "bug"} onClick={() => issueEditComposer.setDraft(old => ({ ...old, type: "bug" }))}><Bug size={16}/>问题</button><button type="button" disabled={busy || issueEditComposer.locked} aria-pressed={issueEditComposer.draft.type === "suggestion"} onClick={() => issueEditComposer.setDraft(old => ({ ...old, type: "suggestion" }))}><Sparkles size={16}/>建议</button></div>
            <label>标题<input value={issueEditComposer.draft.title} onChange={event => issueEditComposer.setDraft(old => ({ ...old, title: event.target.value }))} maxLength={160} required disabled={busy || issueEditComposer.locked}/></label>
            <label>内容<textarea value={issueEditComposer.draft.body} onChange={event => issueEditComposer.setDraft(old => ({ ...old, body: event.target.value }))} maxLength={10000} rows={8} required disabled={busy || issueEditComposer.locked}/></label>
            {issueEditComposer.locked && <small>上次结果未确认。保持相同内容重试会复用请求编号。</small>}
            <div className="community-inline-actions">
              <button className="community-button primary" disabled={busy || !issueEditComposer.ready}><Check size={16}/>保存修改</button>
              {issueEditComposer.locked && <button className="community-button secondary" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的修改记录吗？")) { issueEditComposer.discard({ type: "bug", title: "", body: "" }); setEditing(false); } }}>放弃重试</button>}
            </div>
          </form> : <><h2>{detail.item.title}</h2><p className="community-byline"><AuthorLink user={detail.item.author} avatarSize={28}/><time>{displayDate(detail.item.createdAt)}</time><a href={detail.item.url} target="_blank" rel="noopener noreferrer">GitHub 原帖<ArrowRight size={14}/></a></p><MarkdownText>{detail.item.body}</MarkdownText></>}
          {!!detail.item.labels.length && <div className="community-labels">{detail.item.labels.map(label => <span key={label}>{label}</span>)}</div>}
        </article>
        <section className="community-section"><div className="community-section-title"><h2><MessageCircle size={19}/>讨论</h2><span>{detail.comments.length}</span></div>
          <div className="community-post-list">{detail.comments.map(comment => <FeedbackComment key={comment.id} comment={comment} actorId={session?.user?.id ?? ""} actorKey={actorKey} busy={busy} onChange={changeComment}/>)}{!detail.comments.length && !nextCommentsPage && <p className="community-empty">还没有讨论，欢迎补充。</p>}</div>
          {nextCommentsPage !== null && !readError && <button className="community-button secondary community-load-more" type="button" disabled={busy || loading} onClick={() => void loadDetail(issueNumber, nextCommentsPage, true)}>{loading ? "正在读取…" : "加载更多讨论"}</button>}
          {session?.user ? <form className="community-card community-form" onSubmit={addComment}><label>发表评论<textarea value={replyComposer.draft.body} onChange={event => replyComposer.setDraft({ body: event.target.value })} maxLength={10000} rows={4} required disabled={busy || replyComposer.locked}/></label>{replyComposer.locked && <small>上次提交结果未确认，重试会复用同一请求编号。</small>}<div className="community-inline-actions"><button className="community-button primary" disabled={busy || !replyComposer.ready}><Send size={16}/>{busy ? "正在提交…" : replyComposer.locked ? "用相同内容重试" : "发表评论"}</button>{replyComposer.locked && <button className="community-button secondary" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的提交记录并清空吗？")) replyComposer.discard(); }}>放弃重试</button>}</div></form> : <p className="community-notice">请先 <a href={loginHref}>使用 GitHub 登录</a> 后参与讨论。</p>}
        </section>
      </>}
    </section> : <div className="community-feedback-layout">
      <section id="feedback-list" className="community-section"><div className="community-section-title"><h2>最新反馈</h2><span>{loading ? "…" : `${items.length} 条`}</span></div>
        <div className="community-issue-list">{items.map(issue => <article className="community-card community-issue-row" key={issue.id}><div><IssueState issue={issue}/><a className="community-issue-title" href={`${sitePath("feedback/")}?issue=${issue.number}`}>{issue.title}</a><span className="community-issue-excerpt">{plainExcerpt(issue.body) || "无补充说明"}</span><span className="community-byline"><AuthorLink user={issue.author} avatarSize={24}/><time>{displayDate(issue.createdAt)}</time></span></div><MessageCircle size={18} aria-label="讨论"/></article>)}{!items.length && routeReady && !loading && !readError && <p className="community-empty">{nextPage ? "本页只有代码合并请求，请继续翻页。" : page === 1 ? "还没有公开反馈。" : "已到最后一页。"}</p>}</div>
        <nav className="community-pagination" aria-label="反馈分页"><button className="community-button secondary" disabled={pages.length <= 1 || loading || busy} onClick={() => setPages(old => old.slice(0, -1))}><ArrowLeft size={16}/>上一页</button><span>第 {pages.length} 页</span><button className="community-button secondary" disabled={!nextPage || loading || busy} onClick={() => { if (nextPage) setPages(old => [...old, nextPage]); }}>下一页<ArrowRight size={16}/></button></nav>
      </section>
      <section className="community-section"><div className="community-section-title"><h2><Plus size={19}/>提交反馈</h2><span>直接创建 GitHub Issue</span></div>
        {session?.user ? <form className="community-card community-form" onSubmit={createIssue}>
          <div className="community-type-switch" role="group" aria-label="反馈类型"><button type="button" disabled={busy || composer.locked} aria-pressed={composer.draft.type === "bug"} onClick={() => composer.setDraft(old => ({ ...old, type: "bug" }))}><Bug size={16}/>问题</button><button type="button" disabled={busy || composer.locked} aria-pressed={composer.draft.type === "suggestion"} onClick={() => composer.setDraft(old => ({ ...old, type: "suggestion" }))}><Sparkles size={16}/>建议</button></div>
          <label>标题<input value={composer.draft.title} onChange={event => composer.setDraft(old => ({ ...old, title: event.target.value }))} maxLength={160} required disabled={busy || composer.locked}/></label>
          <label>关联作品<select value={composer.draft.resourceId} onChange={event => composer.setDraft(old => ({ ...old, resourceId: event.target.value }))} disabled={busy || composer.locked}><option value="">不关联作品</option>{(snapshot.items as ResourceItem[]).map(resource => <option value={resource.id} key={resource.id}>{resource.title}</option>)}</select></label>
          <label>详细说明<textarea value={composer.draft.body} onChange={event => composer.setDraft(old => ({ ...old, body: event.target.value }))} maxLength={10000} rows={7} required disabled={busy || composer.locked}/></label>
          <p className="community-help">提交后会公开同步到 GitHub。支持安全 Markdown 文本，不执行 HTML；请勿填写密码、令牌或私人译文。</p>
          {composer.locked && <p className="community-notice">上次提交结果未确认；保持相同内容重试会复用请求编号，防止重复创建。</p>}
          <div className="community-inline-actions">
            <button className="community-button primary" disabled={busy || loading || !composer.ready || !composer.draft.title.trim() || !composer.draft.body.trim()}><Send size={16}/>{busy ? "正在提交…" : composer.locked ? "用相同内容重试" : "提交到 GitHub"}</button>
            {composer.locked && <button className="community-button secondary" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的提交记录并清空吗？")) composer.discard(); }}>放弃重试</button>}
          </div>
        </form> : <div className="community-card community-empty"><p>使用 GitHub 身份提交反馈，作者名会对应真实的 GitHub 用户。内容会公开同步到 GitHub，请勿填写密码、令牌或私人译文。</p><a className="community-button primary" href={loginHref}><GitFork size={18}/>登录后提交</a></div>}
      </section>
    </div>}
    <footer className="community-footer"><Brand/><a href={sitePath("resources/")}>汉化资源</a></footer>
  </main>;
}

function FeedbackCommentEditForm({ comment, actorKey, busy, onSave, onCancel }: { comment: CommunityPost; actorKey: string; busy: boolean; onSave: (body: string, requestId: string) => Promise<void>; onCancel: () => void }) {
  const [error, setError] = useState("");
  const composer = usePendingComposer<{ body: string }>(`bw-community:feedback-edit-comment:${actorKey}:${comment.id}`, { body: comment.body });
  async function save(event: FormEvent) {
    event.preventDefault(); setError(""); let intent;
    try { intent = composer.prepare({ body: composer.draft.body.trim() }); await onSave(intent.payload.body, intent.requestId); composer.complete({ body: intent.payload.body }); onCancel(); }
    catch (reason) { if (intent) composer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "修改未确认；内容已保留，可安全重试。"); }
  }
  return <form className="community-form" onSubmit={save}>
    <textarea value={composer.draft.body} onChange={event => composer.setDraft({ body: event.target.value })} rows={5} maxLength={10000} required disabled={busy || composer.locked}/>
    {composer.locked && <small>上次结果未确认；保持相同内容重试会复用请求编号。</small>}
    {error && <small role="alert">{error}</small>}
    <div className="community-inline-actions">
      <button className="community-button primary" disabled={busy || !composer.ready}>保存</button>
      <button className="community-button secondary" type="button" disabled={busy} onClick={onCancel}>取消</button>
      {composer.locked && <button className="community-text-button" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的修改记录吗？")) { composer.discard({ body: comment.body }); onCancel(); } }}>放弃重试</button>}
    </div>
  </form>;
}

function FeedbackComment({ comment, actorId, actorKey, busy, onChange }: { comment: CommunityPost; actorId: string; actorKey: string; busy: boolean; onChange: (comment: CommunityPost, action: "PATCH" | "DELETE", body?: string, requestId?: string) => Promise<void> }) {
  const [edit, setEdit] = useState(false), [error, setError] = useState("");
  return <article className="community-card community-post"><p className="community-byline"><AuthorLink user={comment.author} avatarSize={28}/><time>{displayDate(comment.createdAt)}</time></p>
    {edit ? <FeedbackCommentEditForm comment={comment} actorKey={actorKey} busy={busy} onSave={(body, requestId) => onChange(comment, "PATCH", body, requestId)} onCancel={() => setEdit(false)}/> : <MarkdownText>{comment.body}</MarkdownText>}
    {!edit && error && <p className="community-help" role="alert">{error}</p>}
    {actorId && comment.author.id === actorId && <div className="community-inline-actions">{!edit && <button className="community-text-button" type="button" disabled={busy} onClick={() => setEdit(true)}>编辑</button>}<button className="community-text-button" type="button" disabled={busy} onClick={() => { if (confirm("确定删除这条评论吗？")) void onChange(comment, "DELETE").catch(reason => setError(reason instanceof Error ? reason.message : "删除未确认。")); }}>删除</button></div>}
  </article>;
}
