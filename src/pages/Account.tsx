import { useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, GitFork, KeyRound, LockKeyhole, LogOut, ShieldCheck, UserRound, Unlink } from "lucide-react";
import AccountMenu from "../components/AccountMenu";
import { UserAvatar } from "../community/AuthorBadge";
import { communityConfigured, communityLoginUrl, communityRequest, communityWrite, consumeAuthNotice, loadCommunitySession, setCommunitySession, useCommunitySession, type CommunitySession } from "../community/api";
import { Brand } from "../components/Brand";
import { sitePath, workbenchUrl } from "../site-path";
import "../styles/community.css";

function currentPath() { return `${location.pathname}${location.search}`; }
export default function AccountPage() {
  const state = useCommunitySession();
  const [password, setPassword] = useState(""), [bitworkLogin, setBitworkLogin] = useState(""), [bitworkPassword, setBitworkPassword] = useState(""), [busy, setBusy] = useState(false), [message, setMessage] = useState(""), [noticeError, setNoticeError] = useState("");
  const user = state.session?.user, internal = state.session?.internal;
  const isBound = !!user && !!internal?.canEnterWorkbench;
  const workbenchLogin = workbenchUrl("/login") || "https://work.bitwork.top/login";
  const workbenchAccount = workbenchUrl("/account") || "https://work.bitwork.top/account";
  const apiConfigured = communityConfigured();
  const githubLogin = communityLoginUrl(typeof location === "undefined" ? "/account/" : currentPath());
  useEffect(() => { const notice = consumeAuthNotice(); if (notice) setNoticeError(notice); }, []);
  async function loginBitwork(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage(""); setNoticeError("");
    try {
      const next = await communityRequest<CommunitySession>("auth/bitwork", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ login: bitworkLogin.trim(), password: bitworkPassword }),
      });
      setBitworkPassword("");
      setCommunitySession(next);
      setMessage(next.user ? "已验证工作台内部身份并同步 GitHub 绑定状态。" : "已登录工作台内部社区会话。");
    } catch (error) { setNoticeError(error instanceof Error ? error.message : "内部账号验证失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function unlink(event: FormEvent) {
    event.preventDefault(); if (busy) return; setBusy(true); setMessage(""); setNoticeError("");
    try { await communityWrite("binding", "DELETE", { password }); setPassword(""); await loadCommunitySession(true); setMessage("已解除绑定；工作台账号与翻译权限保留。"); }
    catch (error) { setNoticeError(error instanceof Error ? error.message : "解除绑定失败，请重试。"); }
    finally { setBusy(false); }
  }
  async function logout() {
    setBusy(true); setMessage(""); setNoticeError("");
    try { await communityWrite("logout", "POST"); setCommunitySession(null); location.assign(sitePath("account/")); }
    catch (error) { setNoticeError(error instanceof Error ? error.message : "退出失败，请重试。"); setBusy(false); }
  }
  const enabled = !busy && !!state.session;
  const bitworkForm = <details className="community-inline-details"><summary>在此页验证内部账号（用于已退出社区或无法访问 GitHub 时管理绑定）</summary><form className="community-form" onSubmit={loginBitwork}><label>Bitwork 登录名<input autoComplete="username" required maxLength={40} value={bitworkLogin} onChange={event => setBitworkLogin(event.target.value)} disabled={busy}/></label><label>Bitwork 密码<input type="password" autoComplete="current-password" required maxLength={128} value={bitworkPassword} onChange={event => setBitworkPassword(event.target.value)} disabled={busy}/></label><button className="button secondary community-button" disabled={busy || !bitworkLogin.trim() || !bitworkPassword}>{busy ? "正在验证…" : "验证内部身份"}</button></form></details>;
  return <main className="community-page">
    <header className="community-header"><Brand/><div className="community-header-actions"><a href={sitePath("feedback/")}>意见反馈</a><AccountMenu/></div></header>
    <section className="community-heading"><p className="community-kicker">THE NEW BIT · COMMUNITY</p><h1>账号与社区</h1><p>社区参与使用 GitHub 身份；内部翻译权限由管理员单独管理。</p></section>
    {state.status === "loading" && <div className="community-notice" role="status">正在读取登录状态…</div>}
    {state.status === "error" && <div className="community-notice is-error" role="alert">{state.error}<button className="community-button secondary" type="button" onClick={() => void loadCommunitySession(true)}>重试</button></div>}
    {noticeError && <p className="community-notice is-error" role="alert">{noticeError}</p>}
    {user || internal ? <div className="community-account-grid">
      {user ? <section className="community-card community-identity-card">
        <div className="community-profile-summary"><UserAvatar user={user} size={72}/><div><span className="community-kicker">GITHUB 身份</span><h2>{user.name || user.login}</h2><a href={user.url} target="_blank" rel="noopener noreferrer">@{user.login}<ArrowUpRight size={14}/></a></div></div>
        <div className="community-account-links"><a className="community-button secondary" href={`${sitePath("profile/")}?id=${encodeURIComponent(user.id)}`}><UserRound size={17}/>查看公开主页</a><a className="community-button secondary" href={workbenchLogin}><LockKeyhole size={17}/>内部成员工作台登录</a></div>
        <p className="community-help">GitHub 登录只开通社区身份，不会自动创建内部账号或获得翻译权限。内部 Bitwork 账号由管理员创建。</p>
      </section> : <section className="community-card community-identity-card"><span className="community-kicker">BITWORK 内部身份</span><h2>{internal?.name}</h2><p className="community-help">当前仅有内部账号会话；完成 GitHub 授权绑定后，两个登录入口才会对应同一个账号。</p></section>}
      <section className="community-card">
        <h2><ShieldCheck size={19}/>内部账号绑定</h2>
        {isBound ? <div className="community-status"><p><strong>{internal?.name}</strong> 已绑定，登录任一身份都对应同一内部账号与权限。</p><a className="community-button primary" href={workbenchUrl("/workspace") || undefined}>进入工作台<ArrowUpRight size={16}/></a><a className="community-button secondary" href={communityLoginUrl(currentPath(), "community")}>重新授权 GitHub</a></div> : <><p className="community-help">已有内部账号？先用 Bitwork 登录，再在工作台「账户设置」绑定 GitHub。普通社区用户不必绑定。</p><a className="community-button secondary" href={workbenchAccount}>去工作台绑定 GitHub<ArrowUpRight size={16}/></a>{!internal && bitworkForm}</>}
        {isBound && <form className="community-form community-unlink-form" onSubmit={unlink}><label>Bitwork 密码<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required maxLength={128}/></label><button className="community-button secondary" disabled={!enabled || !password}><Unlink size={16}/>解除绑定</button><small>仅解除身份与授权关联；不删除内部账号、权限或译文。</small></form>}
      </section>
      <section className="community-card community-future-card" aria-disabled="true"><h2><KeyRound size={19}/>译者申请</h2><p>申请入口暂未开放。公开 GitHub 账号不会因此获得译文访问权。</p><button className="community-button secondary" disabled>暂未开放</button></section>
      <section className="community-card community-session-card"><h2>社区会话</h2><p>{user ? "当前以 GitHub 身份参与社区。" : "当前只有 Bitwork 内部会话。"}退出社区不会退出工作台或改变翻译权限。</p><button className="community-button secondary" type="button" disabled={busy} onClick={() => void logout()}><LogOut size={16}/>退出社区</button></section>
    </div> : <div className="community-account-grid">
      <section className="community-card community-login-card"><h2><GitFork size={21}/>GitHub 社区登录</h2><p>首次使用 GitHub 登录会创建社区账号，可评论、提交反馈和查看个人主页，不会创建 Bitwork 内部账号。</p>{githubLogin ? <a className="community-button primary" href={githubLogin}><GitFork size={18}/>GitHub 登录 / 注册</a> : <button className="community-button primary" type="button" disabled>社区服务尚未配置</button>}</section>
      <section className="community-card community-login-card"><h2><LockKeyhole size={20}/>Bitwork 内部账号</h2><p>仅管理员创建的内部成员账号可以进入翻译工作台。登录后可在工作台的「账户设置」完成 GitHub 绑定。</p><a className="community-button secondary" href={workbenchLogin}>内部成员登录<ArrowUpRight size={16}/></a>{bitworkForm}</section>
      <section className="community-card community-future-card" aria-disabled="true"><h2><KeyRound size={19}/>译者申请</h2><p>申请入口暂未开放。公开 GitHub 账号不会因此获得译文访问权。</p><button className="community-button secondary" disabled>暂未开放</button></section>
    </div>}
    {!apiConfigured && <p className="community-notice is-error" role="status">社区 API 尚未配置，当前无法登录、绑定或发布内容。</p>}
    {message && <p className="community-notice" role="status">{message}</p>}
    <footer className="community-footer"><Brand/><a href={sitePath("resources/")}>汉化资源</a></footer>
  </main>;
}
