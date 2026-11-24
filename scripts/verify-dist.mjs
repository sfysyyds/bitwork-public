import { isExternalImage } from "./snapshot-public-resources.mjs";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const manifest = JSON.parse(await readFile(path.join(root, "src", "data", "resources.json"), "utf8"));
const publication = JSON.parse(await readFile(path.join(root, "public", "publication.json"), "utf8"));
const images = JSON.parse(await readFile(path.join(root, "src/data/images.json"), "utf8"));
if (Object.keys(publication).sort().join(",") !== "publicRevision,publishId,publishedAt" || !publication.publishId || !Number.isFinite(Date.parse(publication.publishedAt)) || !/^[a-f0-9]{64}$/i.test(publication.publicRevision || "")) throw new Error("Static output must include a verifiable publication marker with only public fields.");
const allowed = /^(?:CNAME|404\.html|index\.html|robots\.txt|sitemap\.xml|favicon\.svg|favicon-96\.png|publication\.json|community-manifest\.json|(?:account|feedback|profile)\/index\.html|resources\/(?:index\.html|[a-f0-9-]+\/index\.html)|assets\/(?:[A-Za-z0-9._-]+|community\/(?:join|group|sponsor)\.(?:svg|png))|fonts\/HarmonyOS-Sans-LICENSE\.txt|media\/[a-f0-9-]+-(?:cover|shot-\d+)(?:-[a-f0-9]{16})?(?:-(?:w\d+|full)-[a-f0-9]{12})?\.(?:jpg|png|webp|gif|avif))$/i;
const files = [];
async function walk(directory, prefix = "") {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) await walk(path.join(directory, entry.name), relative);
    else if (entry.isFile()) files.push(relative);
  }
}
await walk(dist);
if (!files.length || files.some(file => !allowed.test(file))) throw new Error("Static output contains an unexpected file or directory.");
if ((await readFile(path.join(dist, "CNAME"), "utf8")).trim() !== "bitwork.top") throw new Error("Static output must publish only the approved bitwork.top custom domain.");
if (files.some(file => file.toLowerCase().endsWith(".rpy"))) throw new Error("Static output must never contain Ren'Py source files.");
const published = new Set(manifest.items.flatMap(item => [
  `resources/${item.id}/index.html`,
  ...[item.coverUrl, ...(item.screenshots || []).map(shot => shot.url)].filter(url => url && !isExternalImage(url)).map(url => url.replace(/^\//, "")),
]));
for (const [url, image] of Object.entries(images)) {
  if (!published.has(url.replace(/^\//, ""))) throw new Error("Image variants must belong to an approved original.");
  const derivatives = [...image.variants.map(variant => variant.url), ...(image.fullUrl ? [image.fullUrl] : [])];
  for (const derivative of derivatives) {
    const stem = url.replace(/\.[^.]+$/, "");
    if (!derivative.startsWith(`${stem}-`) || !/^\/media\/[a-f0-9-]+-(?:cover|shot-\d+)-[a-f0-9]{16}-(?:w\d+|full)-[a-f0-9]{12}\.webp$/i.test(derivative)) throw new Error("Invalid generated image path.");
    published.add(derivative.slice(1));
  }
}
if (files.some(file => /^(?:media\/|resources\/[^/]+\/)/.test(file) && !published.has(file))) throw new Error("Static output contains an unpublished resource route or media file.");
for (const item of manifest.items) {
  const route = `resources/${item.id}/index.html`;
  if (!files.includes(route)) throw new Error(`Missing direct static detail route: ${route}`);
}
for (const route of ["account/index.html", "feedback/index.html", "profile/index.html"]) if (!files.includes(route)) throw new Error(`Missing approved community route: ${route}`);
if (files.includes("community-manifest.json")) {
  const community = JSON.parse(await readFile(path.join(dist, "community-manifest.json"), "utf8"));
  if (Object.keys(community).sort().join(",") !== "generatedAt,repository,resources,version" || community.version !== 1 || community.repository !== "sfysyyds/bitwork-public" || !Number.isFinite(Date.parse(community.generatedAt)) || !community.resources || typeof community.resources !== "object" || Array.isArray(community.resources)) throw new Error("Community manifest must contain only its approved public fields.");
  const allowedIds = new Set(manifest.items.map(item => item.id.toLowerCase()));
  for (const [id, entry] of Object.entries(community.resources)) {
    if (!allowedIds.has(id.toLowerCase()) || !entry || Object.keys(entry).sort().join(",") !== "discussionId,number,title,url" || typeof entry.discussionId !== "string" || !entry.discussionId || entry.discussionId.length > 200 || !Number.isSafeInteger(entry.number) || entry.number < 1 || typeof entry.title !== "string" || entry.title.length > 300) throw new Error("Community manifest contains an unexpected public discussion entry.");
    const url = new URL(entry.url);
    if (url.protocol !== "https:" || url.hostname !== "github.com" || url.username || url.password || !new RegExp(`^/sfysyyds/bitwork-public/discussions/${entry.number}/?$`).test(url.pathname)) throw new Error("Community discussion URL must target the approved public repository.");
  }
}
const externalImages = manifest.items.flatMap(item => [item.coverUrl, ...(item.screenshots || []).map(shot => shot.url)]).filter(isExternalImage);
for (const file of files.filter(file => /\.(?:html|js|css|svg|txt|json|xml)$/i.test(file))) {
  const content = await readFile(path.join(dist, file), "utf8");
  const withoutExternalImages = externalImages.reduce((text, url) => text.split(url).join("").split(url.replace(/&/g, "&amp;")).join(""), content);
  if (/\/api\/(?:resources|resource-media)/i.test(withoutExternalImages)) throw new Error(`Static output still references the live API: ${file}`);
  if (/(?:^|[=:])HOST(?:$|[\s"'`])/m.test(content)) throw new Error(`Unconfigured HOST placeholder found in output: ${file}`);
}
const totalBytes = (await Promise.all(files.map(file => stat(path.join(dist, file))))).reduce((sum, file) => sum + file.size, 0);
console.log(`Static output verified: ${files.length} files, ${totalBytes} bytes, ${manifest.items.length} direct resource route(s), no backend API or private source.`);
