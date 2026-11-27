import { useEffect, useState } from "react";
import { ArrowUpRight, GitFork, MessageCircle, UserRound } from "lucide-react";
import AccountMenu from "../components/AccountMenu";
import { Brand } from "../components/Brand";
import { UserAvatar } from "../community/AuthorBadge";
import MarkdownText from "../community/MarkdownText";
import { communityRequest, plainExcerpt, type CommunityPost, type FeedbackIssue, type GitHubUser } from "../community/api";
import { sitePath } from "../site-path";
import "../styles/community.css";

type Profile = { user: GitHubUser; feedback: FeedbackIssue[]; comments: CommunityPost[]; nextCursor?: string | null };
function date(value: string) { const parsed = new Date(value); return Number.isNaN(parsed.valueOf()) ? "时间未知" : new Intl.DateTimeFormat("zh-CN", { dateStyle: "medium" }).format(parsed); }
export default function ProfilePage() {
  const [id, setId] = useState(""), [profile, setProfile] = useState<Profile | null>(null), [loading, setLoading] = useState(true), [error, setError] = useState(""), [routeReady, setRouteReady] = useState(false);
  useEffect(() => { const value = new URLSearchParams(location.search).get("id") ?? ""; setId(/^\d{1,20}$/.test(value) ? value : ""); setRouteReady(true); }, []);
  useEffect(() => {
    if (!routeReady) return;
    if (!id) { setLoading(false); setError("主页地址无效。"); return; }
    let active = true; setLoading(true); setError("");
    communityRequest<Profile>(`profiles/${encodeURIComponent(id)}`).then(value => { if (active) setProfile(value); }).catch(reason => { if (active) setError(reason instanceof Error ? reason.message : "无法读取公开主页。"); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id, routeReady]);
  async function loadMore() {
    if (!id || !profile?.nextCursor || loading) return;
    setLoading(true); setError("");
    try {
      const next = await communityRequest<Profile>(`profiles/${encodeURIComponent(id)}?after=${encodeURIComponent(profile.nextCursor)}`);
      setProfile(current => current ? {
        ...current,
        feedback: [...current.feedback, ...next.feedback.filter(issue => !current.feedback.some(existing => existing.id === issue.id))],
        comments: [...current.comments, ...next.comments.filter(post => !current.comments.some(existing => existing.id === post.id))],
        nextCursor: next.nextCursor,
      } : next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "无法读取更多公开活动。"); }
    finally { setLoading(false); }
  }
  const user = profile?.user;
  return <main className="community-page">
    <header className="community-header"><Brand/><div className="community-header-actions"><a href={sitePath("feedback/")}>意见反馈</a><AccountMenu/></div></header>
    <section className="community-heading"><p className="community-kicker">COMMUNITY · PUBLIC PROFILE</p><h1>社区主页</h1></section>
    {loading && <p className="community-notice" role="status">正在读取公开资料…</p>}
    {error && <div className="community-notice is-error" role="alert">{error}<a href={sitePath("feedback/")}>返回社区</a></div>}
    {user && <>
      <section className="community-card community-public-profile"><UserAvatar user={user} size={88}/><div><p className="community-kicker">GITHUB MEMBER · #{user.id}</p><h2>{user.name || user.login}</h2><a href={user.url} target="_blank" rel="noopener noreferrer">@{user.login}<ArrowUpRight size={15}/></a>{user.bio && <p>{user.bio}</p>}</div></section>
      <div className="community-profile-columns">
        <section className="community-section"><div className="community-section-title"><h2><GitFork size={18}/>提交的反馈</h2><span>{profile.feedback.length}</span></div>
          <div className="community-issue-list">{profile.feedback.map(issue => <article className="community-card community-issue-row" key={issue.id}><div><span className="community-kicker">#{issue.number} · {issue.state}</span><a className="community-issue-title" href={`${sitePath("feedback/")}?issue=${issue.number}`}>{issue.title}</a><span className="community-issue-excerpt">{plainExcerpt(issue.body) || "无补充说明"}</span><time>{date(issue.createdAt)}</time></div><ArrowUpRight size={17}/></article>)}{!profile.feedback.length && <p className="community-empty">暂无公开反馈。</p>}</div>
        </section>
        <section className="community-section"><div className="community-section-title"><h2><MessageCircle size={18}/>参与的讨论</h2><span>{profile.comments.length}</span></div>
          <div className="community-post-list">{profile.comments.map(post => {
            const localDiscussionHref = post.resourceId ? `${sitePath(`resources/${encodeURIComponent(post.resourceId)}/`)}#comments` : "";
            return <article className="community-card community-post" key={post.id}><p className="community-byline"><time>{date(post.createdAt)}</time>{post.discussionTitle && (localDiscussionHref ? <a className="community-discussion-ref" href={localDiscussionHref} title={post.discussionTitle}>{post.discussionTitle}</a> : <span className="community-discussion-ref" title={post.discussionTitle}>{post.discussionTitle}</span>)}{post.url && <a href={post.url} target="_blank" rel="noopener noreferrer">GitHub 原帖<ArrowUpRight size={14}/></a>}</p><MarkdownText>{post.body}</MarkdownText></article>;
          })}{!profile.comments.length && <p className="community-empty">暂无公开讨论。</p>}</div>
        </section>
      </div>
      {profile.nextCursor && <div className="community-profile-more"><button className="community-button secondary" type="button" disabled={loading} onClick={() => void loadMore()}>{loading ? "正在读取…" : "加载更多参与记录"}</button></div>}
    </>}
    {!user && !loading && !error && <div className="community-card community-empty"><UserRound size={24}/><p>未找到该 GitHub 社区成员。</p></div>}
    <footer className="community-footer"><Brand/><a href={sitePath("resources/")}>汉化资源</a></footer>
  </main>;
}
