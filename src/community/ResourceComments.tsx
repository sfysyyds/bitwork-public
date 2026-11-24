import { useEffect, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowUpRight, Send, Trash2 } from "lucide-react";
import MarkdownText from "./MarkdownText";
import { communityActorKey, communityRequest, communityWrite, safeExternalUrl, type CommunityPost, type ResourceCommentsReply, useCommunitySession } from "./api";
import { usePendingComposer } from "./usePendingComposer";
import { sitePath } from "../site-path";

function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? "时间未知" : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(parsed); }
type PostAction = (post: CommunityPost, body: string, requestId: string) => Promise<void>;
type DeleteAction = (post: CommunityPost) => Promise<void>;

function DiscussionPost({ post, resourceId, depth, actorId, actorKey, busy, canReply, onReply, onEdit, onDelete }: { post: CommunityPost; resourceId: string; depth: number; actorId: string; actorKey: string; busy: boolean; canReply: boolean; onReply: (post: CommunityPost) => void; onEdit: PostAction; onDelete: DeleteAction }) {
  const [editing, setEditing] = useState(false), [error, setError] = useState(""), [replies, setReplies] = useState<CommunityPost[]>(post.replies ?? []), [repliesCursor, setRepliesCursor] = useState<string | null>(post.repliesNextCursor ?? null), [repliesLoading, setRepliesLoading] = useState(false);
  const composer = usePendingComposer<{ body: string }>(`bw-community:discussion-edit:${actorKey}:${post.id}`, { body: post.body });
  const mine = !!actorId && post.author.id === actorId;
  async function loadMoreReplies() {
    if (!repliesCursor || repliesLoading) return;
    setRepliesLoading(true); setError("");
    try {
      const result = await communityRequest<{ items: CommunityPost[]; nextCursor: string | null }>(`resources/${encodeURIComponent(resourceId)}/comments/${encodeURIComponent(post.id)}/replies?after=${encodeURIComponent(repliesCursor)}`);
      setReplies(old => [...old, ...result.items.filter(reply => !old.some(existing => existing.id === reply.id))]);
      setRepliesCursor(result.nextCursor);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "无法载入更多回复。"); }
    finally { setRepliesLoading(false); }
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    let intent;
    try { intent = composer.prepare({ body: composer.draft.body.trim() }); await onEdit(post, intent.payload.body, intent.requestId); composer.complete({ body: post.body }); setEditing(false); }
    catch (reason) { if (intent) composer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "修改未确认；内容已保留。相同内容重试会复用请求编号。"); }
  }
  async function remove() {
    if (!confirm("确定删除这条评论吗？")) return;
    try { await onDelete(post); } catch (reason) { setError(reason instanceof Error ? reason.message : "删除未确认。再次检查原帖后重试。"); }
  }
  return <article className="community-card community-post community-discussion-post" style={{ "--discussion-indent": `${Math.min(depth, 4) * 14}px` } as CSSProperties}>
    <p className="community-byline"><a href={`${sitePath("profile/")}?id=${encodeURIComponent(post.author.id)}`}><img src={post.author.avatarUrl} alt="" width={28} height={28}/>@{post.author.login}</a><time>{date(post.createdAt)}</time></p>
    {editing ? <form className="community-form" onSubmit={save}><label>修改评论<textarea value={composer.draft.body} onChange={event => composer.setDraft({ body: event.target.value })} rows={5} maxLength={10000} required disabled={composer.locked}/></label>{composer.locked && <small>上次结果未确认。请保持相同内容重试，避免重复修改。</small>}{error && <small role="alert">{error}</small>}<div className="community-inline-actions"><button className="community-button primary" disabled={busy || !composer.ready}><Send size={15}/>保存修改</button><button className="community-button secondary" type="button" disabled={busy} onClick={() => setEditing(false)}>取消</button></div></form> : <MarkdownText>{post.body}</MarkdownText>}
    {error && !editing && <p className="community-help" role="alert">{error}</p>}
    <div className="community-inline-actions">{canReply && <button className="community-text-button" type="button" onClick={() => onReply(post)}>回复</button>}{mine && !editing && <button className="community-text-button" type="button" disabled={busy || !composer.ready} onClick={() => { composer.setDraft({ body: post.body }); setEditing(true); }}>编辑</button>}{mine && <button className="community-text-button" type="button" disabled={busy} onClick={() => void remove()}><Trash2 size={14}/>删除</button>}</div>
    {!!replies.length && <div className="community-replies">{replies.map(reply => <DiscussionPost key={reply.id} post={reply} resourceId={resourceId} depth={depth + 1} actorId={actorId} actorKey={actorKey} busy={busy} canReply={canReply} onReply={onReply} onEdit={onEdit} onDelete={onDelete}/>)}</div>}
    {repliesCursor !== null && <button className="community-button secondary community-load-more" type="button" disabled={repliesLoading} onClick={() => void loadMoreReplies()}>{repliesLoading ? "正在读取回复…" : "加载更多回复"}</button>}
  </article>;
}

export default function ResourceComments({ resourceId }: { resourceId: string }) {
  const session = useCommunitySession().session, actorKey = communityActorKey(session), actorId = session?.user?.id ?? "";
  const composer = usePendingComposer<{ body: string; replyTo: string | null }>(`bw-community:resource-comment:${actorKey}:${resourceId}`, { body: "", replyTo: null });
  const [items, setItems] = useState<CommunityPost[]>([]), [cursor, setCursor] = useState<string | null>(null), [discussionUrl, setDiscussionUrl] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState("");
  async function load(after?: string | null, append = false) {
    setLoading(true); setError("");
    try {
      const query = after ? `?after=${encodeURIComponent(after)}` : "";
      const result = await communityRequest<ResourceCommentsReply>(`resources/${encodeURIComponent(resourceId)}/comments${query}`);
      setItems(old => append ? [...old, ...result.items.filter(post => !old.some(existing => existing.id === post.id))] : result.items);
      setCursor(result.nextCursor); if (result.discussionUrl) setDiscussionUrl(safeExternalUrl(result.discussionUrl));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "评论暂时无法载入。"); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [resourceId]);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || !session?.user) return; setBusy(true); setError("");
    const payload = { body: composer.draft.body.trim(), replyTo: composer.draft.replyTo };
    let intent;
    try { intent = composer.prepare(payload); await communityWrite(`resources/${encodeURIComponent(resourceId)}/comments`, "POST", { body: payload.body, requestId: intent.requestId, ...(payload.replyTo ? { replyTo: payload.replyTo } : {}) }); composer.complete({ body: "", replyTo: null }); await load(); }
    catch (reason) { if (intent) composer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "评论提交失败；草稿已保留。可安全重试。"); }
    finally { setBusy(false); }
  }
  async function edit(post: CommunityPost, body: string, requestId: string) {
    setBusy(true); setError("");
    try { await communityWrite(`comments/${encodeURIComponent(post.id)}?kind=discussion`, "PATCH", { body, requestId }); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "评论修改未确认；草稿已保留。"); throw reason; }
    finally { setBusy(false); }
  }
  async function remove(post: CommunityPost) {
    setBusy(true); setError("");
    try { await communityWrite(`comments/${encodeURIComponent(post.id)}?kind=discussion`, "DELETE", { requestId: crypto.randomUUID() }); await load(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "评论删除未确认。"); throw reason; }
    finally { setBusy(false); }
  }
  return <div className="community-comments-body">
    {discussionUrl && <a className="community-source-link" href={discussionUrl} target="_blank" rel="noopener noreferrer">在 GitHub 查看完整讨论<ArrowUpRight size={14}/></a>}
    {error && <p className="community-notice is-error" role="alert">{error}<button className="community-text-button" type="button" onClick={() => void load()}>重试</button></p>}
    <div className="community-post-list">{items.map(post => <DiscussionPost key={post.id} post={post} resourceId={resourceId} depth={0} actorId={actorId} actorKey={actorKey} busy={busy} canReply={!!session?.user && !composer.locked} onReply={target => composer.setDraft(old => ({ ...old, replyTo: target.id }))} onEdit={edit} onDelete={remove}/>)}{!items.length && !loading && <p className="community-empty">还没有讨论，欢迎留下第一条评论。</p>}</div>
    {loading && <p className="community-help" role="status">正在载入评论…</p>}
    {cursor && !loading && <button className="community-button secondary community-load-more" type="button" onClick={() => void load(cursor, true)}>加载更多</button>}
    {session?.user ? <form className="community-card community-form community-comment-form" onSubmit={submit}>
      {composer.draft.replyTo && <p className="community-help">正在回复一条讨论<button className="community-text-button" type="button" disabled={composer.locked} onClick={() => composer.setDraft(old => ({ ...old, replyTo: null }))}>取消回复</button></p>}
      <label>{composer.draft.replyTo ? "回复评论" : "参与讨论"}<textarea value={composer.draft.body} onChange={event => composer.setDraft(old => ({ ...old, body: event.target.value }))} rows={4} maxLength={10000} required disabled={composer.locked}/></label>
      <small>评论会公开同步到 GitHub；请勿填写密码、令牌或私人译文。</small>
      {composer.locked && <small>上次提交结果未确认；相同内容重试会复用请求编号。</small>}
      <button className="community-button primary" disabled={busy || !composer.ready}><Send size={16}/>{busy ? "正在提交…" : composer.locked ? "用相同内容重试" : "发表评论"}</button>
    </form> : <p className="community-notice">请先 <a href={sitePath("account/")}>使用 GitHub 登录</a> 后参与讨论。</p>}
  </div>;
}
