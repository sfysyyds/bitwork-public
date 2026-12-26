import assert from "node:assert/strict";
import { build } from "esbuild";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outfile = path.join(root, ".vite-cache/routes.mjs");
await build({
  entryPoints: [path.join(root, "src/App.tsx")], outfile, bundle: true,
  platform: "node", format: "esm", jsx: "automatic", packages: "external",
  loader: { ".css": "empty", ".ttf": "file" },
  define: { "import.meta.env.BASE_URL": '"/"', "import.meta.env.VITE_WORKBENCH_HOST": '"https://work.bitwork.top"', __SITE_UPDATED_AT__: '"2026-10-22T00:00:00Z"' },
});
const { default: App } = await import(pathToFileURL(outfile).href);
const markdownOut = path.join(root, ".vite-cache/community-markdown.mjs");
await build({ entryPoints: [path.join(root, "src/community/MarkdownText.tsx")], outfile: markdownOut, bundle: true, platform: "node", format: "esm", jsx: "automatic", packages: "external", define: { "import.meta.env.BASE_URL": '"/"', "import.meta.env.VITE_WORKBENCH_HOST": '"https://work.bitwork.top"' } });
const { default: MarkdownText } = await import(pathToFileURL(markdownOut).href + `?test=${Date.now()}`);
const { items } = JSON.parse(await readFile(path.join(root, "src/data/resources.json"), "utf8"));
for (const pathname of ["/", "/resources", "/resources/", "/account/", "/feedback/", "/profile/", "/not-found", "/resources/%E0%A4%A/", "/resources/not-a-real-id/", ...items.map(item => `/resources/${item.id}/`)]) {
  const html = renderToStaticMarkup(createElement(App, { pathname }));
  const catalog = /^\/resources\/?$/.test(pathname);
  const missing = ["/not-found", "/resources/%E0%A4%A/", "/resources/not-a-real-id/"].includes(pathname);
  assert.equal(html.includes('class="resources-list-heading"'), catalog, pathname);
  assert.equal(html.includes("未找到这项资源"), missing, pathname);
  if (catalog && items.length) {
    assert.match(html, /type="search"/);
    assert.match(html, /aria-label="列表视图"/);
    assert.equal((html.match(/class="resources-card"/g) ?? []).length, items.length);
    assert.doesNotMatch(html, /resource-cover-pixels/, "listing should not render extra filtered cover copies");
  }
  if (["/account/", "/feedback/", "/profile/"].includes(pathname)) assert.match(html, /class="community-heading"/);
}
const markdown = renderToStaticMarkup(createElement(MarkdownText, { children: "![tracker](https://tracker.example/pixel.png)\n\n<img src=\"https://tracker.example/raw.png\">" }));
assert.doesNotMatch(markdown, /<img\b/i, "Community markdown must never auto-load user-controlled remote images or render raw HTML.");
assert.match(markdown, /community-markdown-image-link/, "HTTPS image references must be rendered as deliberate links, not auto-loaded images.");
assert.match(markdown, /&lt;img/, "Raw HTML stays escaped in Markdown content.");
console.log(JSON.stringify({ routes: "PASS", validDetails: items.length, malformedAndUnknown: "not-found" }));
