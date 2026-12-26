// A PR checkout has no approved media or publication marker. Exercise the real
// build and regression gates in a disposable copy, never in the deploy tree.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const root = fileURLToPath(new URL("../", import.meta.url));
const test = await mkdtemp(path.join(tmpdir(), "bitwork-pr-"));
const hash = bytes => createHash("sha256").update(bytes).digest("hex");

async function fixtureImage(id, kind, index) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) throw new Error("Invalid fixture id");
  const width = kind === "cover" ? 800 : 1024;
  const height = kind === "cover" ? 600 : 576;
  const color = ["#843728", "#315274", "#845826"][index % 3];
  const png = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <rect width="100%" height="100%" fill="${color}"/><circle cx="52%" cy="35%" r="140" fill="#f2cca1"/>
    <path fill="#182232" d="M0 460 L240 185 395 360 590 210 ${width} 535 V600 H0Z"/>
  </svg>`)).png().toBuffer();
  const filename = `${id}-${kind}-${hash(png).slice(0, 16)}.png`;
  await writeFile(path.join(test, "public/media", filename), png);
  return "/media/" + filename;
}

try {
  for (const entry of [".github", "cloudflare", "scripts", "src", "public", "account", "profile", "feedback",
    "resources/index.html", "index.html", "package.json", "tsconfig.json", "vite.config.ts"]) {
    await cp(path.join(root, entry), path.join(test, entry), {
      recursive: true,
      filter: source => !["public/media", "public/publication.json", "public/community-manifest.json", "src/data/images.json"]
        .includes(path.relative(root, source).split(path.sep).join("/")),
    });
  }
  await symlink(path.join(root, "node_modules"), path.join(test, "node_modules"), "junction");
  await mkdir(path.join(test, "public/media"));
  const data = path.join(test, "src/data/resources.json");
  const snapshot = JSON.parse(await readFile(data, "utf8"));
  for (const [index, item] of snapshot.items.entries()) {
    if (item.coverUrl) item.coverUrl = await fixtureImage(item.id, "cover", index);
    for (const [i, shot] of item.screenshots.entries()) {
      shot.url = await fixtureImage(item.id, "shot-" + (i + 1), index + i);
    }
  }
  const payload = JSON.stringify(snapshot);
  await writeFile(data, payload);
  await writeFile(path.join(test, "public/publication.json"), JSON.stringify({
    publishId: hash("offline-test"), publishedAt: "2000-01-01T00:00:00Z", publicRevision: hash(payload),
  }));
  console.log("Checking isolated fixture only. No live publication or network snapshot.");
  for (const script of ["publish:build", "check:regression"]) {
    execFileSync(process.execPath, [process.env.npm_execpath, "run", script], {
      cwd: test, stdio: "inherit",
      env: { VITE_WORKBENCH_HOST: "https://work.bitwork.top", PAGES_BASE_PATH: "/", ...process.env },
    });
  }
} finally {
  await rm(test, { recursive: true, force: true });
}
