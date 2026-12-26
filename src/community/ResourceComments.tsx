import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { ArrowUpRight, Send, Trash2 } from "lucide-react";
import { AuthorLink } from "./AuthorBadge";
import MarkdownText from "./MarkdownText";
import { appendUnique, communityActorKey, communityRequest, communityWrite, safeExternalUrl, type CommunityPost, type ResourceCommentsReply, useCommunitySession } from "./api";
import { usePendingComposer } from "./usePendingComposer";
import { sitePath } from "../site-path";

function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? "时间未知" : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(parsed); }
type PostAction = (post: CommunityPost, body: string, requestId: string) => Promise<void>;
type DeleteAction = (post: CommunityPost) => Promise<void>;

function updatePostTree(items: CommunityPost[], updated: CommunityPost): CommunityPost[] {
  return items.map(item => {
    if (item.id === updated.id) return { ...item, ...updated, replies: item.replies, repliesNextCursor: item.repliesNextCursor };
    if (item.replies?.some(reply => reply.id === updated.id)) {
      return { ...item, replies: item.replies.map(reply => reply.id === updated.id ? { ...reply, ...updated } : reply) };
    }
    return item;
  });
}

function removeFromPostTree(items: CommunityPost[], deletedId: string): CommunityPost[] {
  return items.filter(item => item.id !== deletedId).map(item => (
    item.replies?.length ? { ...item, replies: item.replies.filter(reply => reply.id !== deletedId) } : item
  ));
}

function CommentEditForm({ actorKey, post, busy, onEdit, onCancel }: { actorKey: string; post: CommunityPost; busy: boolean; onEdit: PostAction; onCancel: () => void }) {
  const [error, setError] = useState("");
  const composer = usePendingComposer<{ body: string }>(`bw-community:discussion-edit:${actorKey}:${post.id}`, { body: post.body });
  async function save(event: FormEvent) {
    event.preventDefault(); setError("");
    let intent;
    try { intent = composer.prepare({ body: composer.draft.body.trim() }); await onEdit(post, intent.payload.body, intent.requestId); composer.complete({ body: intent.payload.body }); onCancel(); }
    catch (reason) { if (intent) composer.failed(intent, reason); setError(reason instanceof Error ? reason.message : "修改未确认；内容已保留。相同内容重试会复用请求编号。"); }
  }
  return <form className="community-form" onSubmit={save}>
    <label>修改评论<textarea value={composer.draft.body} onChange={event => composer.setDraft({ body: event.target.value })} rows={5} maxLength={10000} required disabled={busy || composer.locked}/></label>
    {composer.locked && <small>上次结果未确认。请保持相同内容重试，避免重复修改。</small>}
    {error && <small role="alert">{error}</small>}
    <div className="community-inline-actions">
      <button className="community-button primary" disabled={busy || !composer.ready || !composer.draft.body.trim()}><Send size={15}/>保存修改</button>
      <button className="community-button secondary" type="button" disabled={busy} onClick={onCancel}>取消</button>
      {composer.locked && <button className="community-text-button" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的修改并关闭编辑框吗？")) { composer.discard({ body: post.body }); onCancel(); } }}>放弃重试</button>}
    </div>
  </form>;
}

function DiscussionPost({ post, resourceId, rootId, depth, actorId, actorKey, busy, canReply, onReply, onEdit, onDelete, onLoadMoreReplies }: { post: CommunityPost; resourceId: string; rootId: string; depth: number; actorId: string; actorKey: string; busy: boolean; canReply: boolean; onReply: (rootCommentId: string, targetAuthorLogin: string, isNestedReply: boolean) => void; onEdit: PostAction; onDelete: DeleteAction; onLoadMoreReplies: (parentId: string, cursor: string) => Promise<void> }) {
  const [editing, setEditing] = useState(false), [error, setError] = useState(""), [repliesLoading, setRepliesLoading] = useState(false);
  const replies = post.replies ?? [];
  const repliesCursor = post.repliesNextCursor ?? null;
  const mine = !!actorId && post.author.id === actorId;
  async function loadMoreReplies() {
    if (!repliesCursor || repliesLoading) return;
    setRepliesLoading(true); setError("");
    try { await onLoadMoreReplies(post.id, repliesCursor); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "无法载入更多回复。"); }
    finally { setRepliesLoading(false); }
  }
  async function remove() {
    if (!confirm("确定删除这条评论吗？")) return;
    try { await onDelete(post); } catch (reason) { setError(reason instanceof Error ? reason.message : "删除未确认。再次检查原帖后重试。"); }
  }
  return <article className="community-card community-post community-discussion-post" style={{ "--discussion-indent": `${Math.min(depth, 4) * 14}px` } as CSSProperties}>
    <p className="community-byline"><AuthorLink user={post.author} avatarSize={28}/><time>{date(post.createdAt)}</time></p>
    {editing ? <CommentEditForm actorKey={actorKey} post={post} busy={busy} onEdit={onEdit} onCancel={() => setEditing(false)}/> : <MarkdownText>{post.body}</MarkdownText>}
    {error && !editing && <p className="community-help" role="alert">{error}</p>}
    <div className="community-inline-actions">{canReply && <button className="community-text-button" type="button" onClick={() => onReply(rootId, post.author.login, depth > 0)}>回复</button>}{mine && !editing && <button className="community-text-button" type="button" disabled={busy} onClick={() => setEditing(true)}>编辑</button>}{mine && <button className="community-text-button" type="button" disabled={busy} onClick={() => void remove()}><Trash2 size={14}/>删除</button>}</div>
    {!!replies.length && <div className="community-replies">{replies.map(reply => <DiscussionPost key={reply.id} post={reply} resourceId={resourceId} rootId={rootId} depth={depth + 1} actorId={actorId} actorKey={actorKey} busy={busy} canReply={canReply} onReply={onReply} onEdit={onEdit} onDelete={onDelete} onLoadMoreReplies={onLoadMoreReplies}/>)}</div>}
    {repliesCursor !== null && <button className="community-button secondary community-load-more" type="button" disabled={repliesLoading} onClick={() => void loadMoreReplies()}>{repliesLoading ? "正在读取回复…" : "加载更多回复"}</button>}
  </article>;
}

export default function ResourceComments({ resourceId }: { resourceId: string }) {
  const session = useCommunitySession().session, actorKey = communityActorKey(session), actorId = session?.user?.id ?? "";
  const composer = usePendingComposer<{ body: string; replyTo: string | null }>(`bw-community:resource-comment:${actorKey}:${resourceId}`, { body: "", replyTo: null });
  const [items, setItems] = useState<CommunityPost[]>([]), [cursor, setCursor] = useState<string | null>(null), [discussionUrl, setDiscussionUrl] = useState(""), [loading, setLoading] = useState(true), [busy, setBusy] = useState(false), [error, setError] = useState(""), [replyTargetLogin, setReplyTargetLogin] = useState("");
  const [readError, setReadError] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  async function load(after?: string | null, append = false) {
    setLoading(true); setReadError("");
    try {
      const query = after ? `?after=${encodeURIComponent(after)}` : "";
      const result = await communityRequest<ResourceCommentsReply>(`resources/${encodeURIComponent(resourceId)}/comments${query}`);
      setItems(old => append ? appendUnique(old, result.items) : result.items);
      setCursor(result.nextCursor); if (result.discussionUrl) setDiscussionUrl(safeExternalUrl(result.discussionUrl));
    } catch (reason) { setReadError(reason instanceof Error ? reason.message : "评论暂时无法载入。"); }
    finally { setLoading(false); }
  }
  useEffect(() => { void load(); }, [resourceId]);
  function startReply(rootCommentId: string, targetAuthorLogin: string, isNestedReply: boolean) {
    setReplyTargetLogin(targetAuthorLogin);
    composer.setDraft(old => {
      const mention = isNestedReply && targetAuthorLogin && targetAuthorLogin !== "ghost" ? `@${targetAuthorLogin} ` : "";
      const nextBody = mention && !old.body.startsWith(mention) ? `${mention}${old.body}` : old.body;
      return { body: nextBody, replyTo: rootCommentId };
    });
    inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    inputRef.current?.focus();
  }
  async function loadMoreReplies(parentId: string, repliesCursor: string) {
    const result = await communityRequest<{ items: CommunityPost[]; nextCursor: string | null }>(`resources/${encodeURIComponent(resourceId)}/comments/${encodeURIComponent(parentId)}/replies?after=${encodeURIComponent(repliesCursor)}`);
    setItems(old => old.map(item => item.id === parentId ? {
      ...item,
      replies: appendUnique(item.replies ?? [], result.items),
      repliesNextCursor: result.nextCursor,
    } : item));
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy || loading || (readError && !cursor) || !session?.user) return; setBusy(true); setError("");
    const payload = { body: composer.draft.body.trim(), replyTo: composer.draft.replyTo };
    let intent;
    try {
      intent = composer.prepare(payload);
      const res = await communityWrite<{ comment: CommunityPost; discussionUrl?: string }>(`resources/${encodeURIComponent(resourceId)}/comments`, "POST", { body: payload.body, requestId: intent.requestId, ...(payload.replyTo ? { replyTo: payload.replyTo } : {}) });
      if (res.discussionUrl) setDiscussionUrl(safeExternalUrl(res.discussionUrl));
      const parentId = res.comment.replyTo ?? payload.replyTo;
      if (parentId) {
        setItems(old => old.map(item => item.id === parentId ? {
          ...item,
          replies: [...(item.replies ?? []).filter(reply => reply.id !== res.comment.id), res.comment],
        } : item));
      } else {
        setItems(old => [...old.filter(item => item.id !== res.comment.id), res.comment]);
      }
      composer.complete({ body: "", replyTo: null });
      setReplyTargetLogin("");
    } catch (reason) {
      if (intent) composer.failed(intent, reason);
      setError(reason instanceof Error ? reason.message : "评论提交失败；草稿已保留。可安全重试。");
    } finally { setBusy(false); }
  }
  async function edit(post: CommunityPost, body: string, requestId: string) {
    setBusy(true); setError("");
    try {
      const res = await communityWrite<{ comment: CommunityPost }>(`comments/${encodeURIComponent(post.id)}?kind=discussion`, "PATCH", { body, requestId });
      setItems(old => updatePostTree(old, res.comment));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "评论修改未确认；草稿已保留。"); throw reason; }
    finally { setBusy(false); }
  }
  async function remove(post: CommunityPost) {
    setBusy(true); setError("");
    try {
      await communityWrite(`comments/${encodeURIComponent(post.id)}?kind=discussion`, "DELETE", { requestId: crypto.randomUUID() });
      setItems(old => removeFromPostTree(old, post.id));
    } catch (reason) { setError(reason instanceof Error ? reason.message : "评论删除未确认。"); throw reason; }
    finally { setBusy(false); }
  }
  return <div className="community-comments-body">
    {discussionUrl && <a className="community-source-link" href={discussionUrl} target="_blank" rel="noopener noreferrer">在 GitHub 查看完整讨论<ArrowUpRight size={14}/></a>}
    {error && <p className="community-notice is-error" role="alert">{error}</p>}
    {readError && <p className="community-notice is-error" role="alert">{readError}<button className="community-text-button" type="button" disabled={busy} onClick={() => void load(cursor, !!cursor)}>重新加载</button></p>}
    <div className="community-post-list">{items.map(post => <DiscussionPost key={post.id} post={post} resourceId={resourceId} rootId={post.id} depth={0} actorId={actorId} actorKey={actorKey} busy={busy} canReply={!!session?.user && !busy && !composer.locked} onReply={startReply} onEdit={edit} onDelete={remove} onLoadMoreReplies={loadMoreReplies}/>)}{!items.length && !loading && !readError && <p className="community-empty">还没有讨论，欢迎留下第一条评论。</p>}</div>
    {loading && <p className="community-help" role="status">正在载入评论…</p>}
    {cursor && !loading && !readError && <button className="community-button secondary community-load-more" type="button" onClick={() => void load(cursor, true)}>加载更多</button>}
    {session?.user ? <form className="community-card community-form community-comment-form" onSubmit={submit}>
      {composer.draft.replyTo && <div className="community-reply-banner"><span>正在回复 {replyTargetLogin && replyTargetLogin !== "ghost" ? `@${replyTargetLogin}` : "一条讨论"}</span><button className="community-text-button" type="button" disabled={busy || composer.locked} onClick={() => { composer.setDraft(old => ({ ...old, replyTo: null })); setReplyTargetLogin(""); }}>取消回复</button></div>}
      <label>{composer.draft.replyTo ? "回复评论" : "参与讨论"}<textarea ref={inputRef} value={composer.draft.body} onChange={event => composer.setDraft(old => ({ ...old, body: event.target.value }))} rows={4} maxLength={10000} required disabled={busy || composer.locked}/></label>
      <small>评论会公开同步到 GitHub；请勿填写密码、令牌或私人译文。</small>
      {composer.locked && <small>上次提交结果未确认；相同内容重试会复用请求编号。</small>}
      <div className="community-inline-actions">
        <button className="community-button primary" disabled={loading || (!!readError && !cursor) || busy || !composer.ready || !composer.draft.body.trim()}><Send size={16}/>{busy ? "正在提交…" : composer.locked ? "用相同内容重试" : "发表评论"}</button>
        {composer.locked && <button className="community-button secondary" type="button" disabled={busy} onClick={() => { if (confirm("确定放弃上次未确认的提交记录并清空输入吗？")) { composer.discard({ body: "", replyTo: null }); setReplyTargetLogin(""); } }}>放弃重试并清空</button>}
      </div>
    </form> : <p className="community-notice">请先 <a href={sitePath("account/")}>使用 GitHub 登录</a> 后参与讨论。</p>}
  </div>;
}
