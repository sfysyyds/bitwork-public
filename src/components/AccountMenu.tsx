import { useState } from "react";
import { GitFork, LogOut, UserRound } from "lucide-react";
import { communityWrite, setCommunitySession, useCommunitySession } from "../community/api";
import { UserAvatar } from "../community/AuthorBadge";
import { sitePath } from "../site-path";

export default function AccountMenu() {
  const state = useCommunitySession();
  const [error, setError] = useState("");
  const user = state.session?.user;
  if (!user) return <a className="community-account-link" href={sitePath("account/")} aria-label="账号与社区"><UserRound size={17}/><span>账号</span></a>;
  const profile = `${sitePath("profile/")}?id=${encodeURIComponent(user.id)}`;
  async function logout() {
    setError("");
    try { await communityWrite("logout", "POST"); setCommunitySession(null); location.assign(sitePath("account/")); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "退出失败，请重试。"); }
  }
  return <details className="community-account-menu">
    <summary aria-label={`账号菜单：${user.login}`}><UserAvatar user={user} size={32}/><span className="community-account-login">{user.login}</span></summary>
    <div className="community-account-popover"><strong>{user.name || user.login}</strong><a href={profile}><UserRound size={16}/>个人主页</a><a href={sitePath("account/")}><GitFork size={16}/>账号与绑定</a><button type="button" onClick={() => void logout()}><LogOut size={16}/>退出社区</button>{error && <small role="alert">{error}</small>}</div>
  </details>;
}
