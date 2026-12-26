import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");

async function loadTsxModule(relPath) {
  const result = await build({
    entryPoints: [path.join(root, relPath)],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
    jsx: "automatic",
    define: {
      "import.meta.env.BASE_URL": '"/"',
      "import.meta.env.VITE_WORKBENCH_HOST": '"https://work.bitwork.top"',
    },
  });
  const mod = { exports: {} };
  new Function("require", "module", "exports", result.outputFiles[0].text)(require, mod, mod.exports);
  return mod.exports;
}

const api = await loadTsxModule("src/community/api.ts");
const badge = await loadTsxModule("src/community/AuthorBadge.tsx");
const commentsModule = await loadTsxModule("src/community/ResourceComments.tsx");

// 1. plainExcerpt strips internal request comments, resource backlinks, and Markdown formatting.
const rawBody = "# 标题测试\n![图片](https://example.com/a.png)\n详见 [说明链接](https://bitwork.top/) **加粗** `代码`\n\n---\n关联作品：[测试作品](https://github.com/sfysyyds/bitwork-public/discussions/1)\n\n<!-- bitwork-request:11111111-1111-4111-8111-111111111111 -->";
const excerpt = api.plainExcerpt(rawBody, 180);
assert.equal(excerpt.includes("bitwork-request"), false);
assert.equal(excerpt.includes("关联作品"), false);
assert.equal(excerpt.includes("https://example.com/a.png"), false);
assert.equal(excerpt.includes("https://bitwork.top/"), false);
assert.ok(excerpt.includes("标题测试") && excerpt.includes("说明链接") && excerpt.includes("加粗") && excerpt.includes("代码"));
const clipped = api.plainExcerpt("a".repeat(50), 10);
assert.equal(clipped, "aaaaaaaaa…");

// 2. consumeAuthNotice maps code and removes only authNotice from URL.
const originalWindow = globalThis.window;
let replacedUrl = null;
try {
  globalThis.window = {
    location: { href: "https://bitwork.top/account/?authNotice=github_not_linked&keep=1#comments" },
    history: {
      replaceState(_state, _title, nextUrl) {
        replacedUrl = nextUrl;
      },
    },
  };
  const notice = api.consumeAuthNotice();
  assert.equal(notice, "此 GitHub 账号尚未绑定工作台成员账号。");
  assert.equal(replacedUrl, "/account/?keep=1#comments");
} finally {
  if (originalWindow === undefined) delete globalThis.window;
  else globalThis.window = originalWindow;
}

// 3. communityWrite refreshes CSRF on 403 COMMUNITY_CSRF_MISMATCH and retries once.
const originalFetch = globalThis.fetch;
try {
  let sessionFetches = 0;
  const postHeaders = [];
  globalThis.fetch = async (url, init = {}) => {
    const target = String(url);
    if (target.endsWith("/api/community/session")) {
      sessionFetches++;
      const csrf = sessionFetches === 1 ? "stale-csrf" : "fresh-csrf";
      return Response.json({
        user: { id: "1", login: "tester", name: "Tester", avatarUrl: "", url: "https://github.com/tester", bio: "" },
        internal: null,
        csrf,
        provider: "github",
        capabilities: { githubLogin: true, translatorApplications: false },
      });
    }
    if (target.endsWith("/api/community/feedback/7/comments")) {
      const headers = new Headers(init.headers);
      const token = headers.get("x-community-csrf");
      postHeaders.push(token);
      if (token === "stale-csrf") {
        return Response.json({ error: "CSRF mismatch", code: "COMMUNITY_CSRF_MISMATCH" }, { status: 403 });
      }
      return Response.json({ comment: { id: "100" } }, { status: 201 });
    }
    throw new Error(`Unexpected fetch URL in check-community-ui: ${target}`);
  };
  const result = await api.communityWrite("feedback/7/comments", "POST", { requestId: "11111111-1111-4111-8111-111111111111", body: "hi" });
  assert.equal(result.comment.id, "100");
  assert.deepEqual(postHeaders, ["stale-csrf", "fresh-csrf"]);
  assert.equal(sessionFetches, 2);
} finally {
  globalThis.fetch = originalFetch;
}

// 4. UserAvatar and AuthorLink safely handle ghost/missing avatars and numeric IDs.
const ghostHtml = renderToStaticMarkup(React.createElement(badge.AuthorLink, {
  user: { id: "", login: "ghost", name: "ghost", avatarUrl: "", url: "", bio: "" },
}));
assert.ok(ghostHtml.includes("community-author-ghost"));
assert.ok(ghostHtml.includes("community-avatar-fallback"));
assert.equal(ghostHtml.includes("<img"), false);
assert.equal(ghostHtml.includes("/profile/?id="), false);

const userHtml = renderToStaticMarkup(React.createElement(badge.AuthorLink, {
  user: { id: "123", login: "alice", name: "Alice", avatarUrl: "", url: "https://github.com/alice", bio: "" },
}));
assert.ok(userHtml.includes('href="/profile/?id=123"'));
assert.ok(userHtml.includes("community-avatar-fallback"));
assert.ok(userHtml.includes(">A<"));
assert.equal(userHtml.includes("<img"), false);

// 5. ResourceComments mounts edit composer lazily (0 sessionStorage writes on mount).
const originalStorage = globalThis.sessionStorage;
let storageWrites = 0;
try {
  globalThis.sessionStorage = {
    getItem() { return null; },
    setItem() { storageWrites++; },
    removeItem() {},
  };
  const commentsHtml = renderToStaticMarkup(React.createElement(commentsModule.default, {
    resourceId: "77777777-7777-4777-8777-777777777777",
  }));
  assert.ok(commentsHtml.includes("community-comments"));
  assert.equal(storageWrites, 0, "mounting ResourceComments must not write pending/draft entries to sessionStorage");
} finally {
  if (originalStorage === undefined) delete globalThis.sessionStorage;
  else globalThis.sessionStorage = originalStorage;
}

// Ambiguous responses retain identity and payload. Never retry a stale write as another user.
assert.deepEqual(api.appendUnique([{ id: "1" }], [{ id: "1" }, { id: "2" }, { id: "2" }]), [{ id: "1" }, { id: "2" }]);
assert.ok(api.isUnconfirmedWrite(new api.CommunityApiError("still pending", 409, "COMMUNITY_RESULT_UNCERTAIN")));
assert.equal(api.isUnconfirmedWrite(new api.CommunityApiError("invalid", 422)), false);
const draft = { body: "draft" };
const intent = api.markWriteUncertain("test", api.writeRequestId("test", draft, null));
assert.equal(api.writeRequestId("test", draft, intent).requestId, intent.requestId);
assert.throws(() => api.writeRequestId("test", { body: "changed" }, intent));
try {
  let writes = 0;
  globalThis.fetch = async url => {
    if (String(url).endsWith("/session")) return Response.json({ user: { id: "2" }, csrf: "new-actor" });
    writes++;
    return Response.json({ code: "COMMUNITY_CSRF_MISMATCH" }, { status: 403 });
  };
  await assert.rejects(api.communityWrite("feedback", "POST", draft), error => error.code === "SESSION_CHANGED");
  assert.equal(writes, 1);
  globalThis.fetch = async () => new Response("<html>proxy page</html>");
  await assert.rejects(api.communityWrite("feedback", "POST", draft), error => error.status === 502 && api.isUnconfirmedWrite(error));
  let release;
  globalThis.fetch = () => new Promise(resolve => { release = resolve; });
  const slow = api.loadCommunitySession(true);
  api.setCommunitySession({ user: { id: "3" }, csrf: "current" });
  release(Response.json({ user: { id: "2" }, csrf: "stale" }));
  await slow;
  globalThis.fetch = async (_, init) => {
    assert.equal(new Headers(init.headers).get("x-community-csrf"), "current");
    return Response.json({ ok: true });
  };
  await api.communityWrite("feedback", "POST", draft);
} finally {
  globalThis.fetch = originalFetch;
}

const commentsSrc = readFileSync(path.join(root, "src/community/ResourceComments.tsx"), "utf8");
assert.match(commentsSrc, /\{editing\s*\?\s*<CommentEditForm\b/);

console.log(JSON.stringify({
  plainExcerptClean: true,
  consumeAuthNotice: true,
  csrfAutoRetry: true,
  ghostAvatarSafe: true,
  lazyEditComposer: true,
  uncertainWriteAndSessionRaces: true,
}));
