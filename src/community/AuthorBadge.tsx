import { useState } from "react";
import { sitePath } from "../site-path";
import type { GitHubUser } from "./api";

export function UserAvatar({ user, size = 28 }: { user: Pick<GitHubUser, "login" | "name" | "avatarUrl">; size?: number }) {
  const [broken, setBroken] = useState(false);
  const label = (user.name || user.login || "?").trim().slice(0, 1).toUpperCase() || "?";
  if (!user.avatarUrl || broken) {
    return <span className="community-avatar-fallback" style={{ width: size, height: size, fontSize: `${Math.max(11, Math.round(size * 0.42))}px` }} aria-hidden="true">{label}</span>;
  }
  return <img src={user.avatarUrl} alt="" width={size} height={size} onError={() => setBroken(true)} />;
}

export function AuthorLink({ user, avatarSize = 28 }: { user: GitHubUser; avatarSize?: number }) {
  const validProfile = /^\d{1,20}$/.test(user.id) && user.login !== "ghost";
  if (!validProfile) {
    return <span className="community-author-ghost"><UserAvatar user={user} size={avatarSize} />@{user.login || "ghost"}</span>;
  }
  return <a href={`${sitePath("profile/")}?id=${encodeURIComponent(user.id)}`}><UserAvatar user={user} size={avatarSize} />@{user.login}</a>;
}
