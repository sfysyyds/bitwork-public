export function pageRoute(pathname: string) {
  const base = import.meta.env.BASE_URL;
  let path = pathname === base.slice(0, -1) ? "/" : pathname.startsWith(base) ? `/${pathname.slice(base.length)}` : pathname;
  path = path.replace(/\/{2,}/g, "/");
  if (path === "/" || path === "") return { kind: "home" as const, home: true, id: undefined };
  if (["/resources", "/resources/"].includes(path)) return { kind: "resources" as const, home: false, id: undefined };
  if (["/account", "/account/"].includes(path)) return { kind: "account" as const, home: false, id: undefined };
  if (["/feedback", "/feedback/"].includes(path)) return { kind: "feedback" as const, home: false, id: undefined };
  if (["/profile", "/profile/"].includes(path)) return { kind: "profile" as const, home: false, id: undefined };
  const match = /^\/resources\/([^/]+)\/?$/.exec(path);
  let id = "";
  try { id = match ? decodeURIComponent(match[1]) : ""; } catch { /* Invalid paths keep the not-found view. */ }
  return { kind: "resource-detail" as const, home: false, id };
}
