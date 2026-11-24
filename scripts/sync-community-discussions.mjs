import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repositoryName = "sfysyyds/bitwork-public";
const categoryName = "作品评论";
const markerPrefix = "<!-- bitwork-resource:";
function trustedAuthor(author) {
  const login = String(author?.login ?? "").toLowerCase();
  return login === "sfysyyds" || author?.__typename === "Bot" && (login === "github-actions" || login === "github-actions[bot]");
}
const maxPages = 10;

export async function syncCommunityDiscussions({ owner, repo, catalog, graphql }) {
  assert.equal(`${owner}/${repo}`, repositoryName, "Refusing to sync outside the approved public repository");
  assert.ok(Array.isArray(catalog) && catalog.length <= 500, "Approved resource catalog is invalid or too large");
  assert.equal(typeof graphql, "function");
  const resources = catalog.map(item => {
    assert.match(item.id, /^[a-f0-9-]{36}$/i, "Resource ID is invalid");
    assert.equal(typeof item.title, "string");
    assert.ok(item.title.trim().length > 0 && item.title.trim().length <= 200, "Resource title is invalid");
    return { id: item.id.toLowerCase(), title: item.title.trim() };
  });
  assert.equal(new Set(resources.map(item => item.id)).size, resources.length, "Resource IDs must be unique");

  const repositoryData = await graphql(`query($owner:String!, $name:String!) {
    repository(owner:$owner, name:$name) {
      id
      discussionCategories(first:100) { nodes { id name } }
    }
  }`, { owner, name: repo });
  const repository = repositoryData.repository;
  assert.ok(repository?.id, "Target repository is unavailable");
  const category = repository.discussionCategories.nodes.find(item => item.name === categoryName);
  assert.ok(category?.id, `Required Discussions category '${categoryName}' was not found`);

  const discussions = [];
  let after = null;
  for (let page = 0; page < maxPages; page++) {
    const result = await graphql(`query($owner:String!, $name:String!, $categoryId:ID!, $after:String) {
      repository(owner:$owner, name:$name) {
        discussions(first:100, after:$after, categoryId:$categoryId, orderBy:{field:CREATED_AT, direction:DESC}) {
          nodes { id number title body url author { __typename login } category { id name } }
          pageInfo { hasNextPage endCursor }
        }
      }
    }`, { owner, name: repo, categoryId: category.id, after });
    const connection = result.repository?.discussions;
    assert.ok(connection, "Target Discussions category is unavailable");
    discussions.push(...connection.nodes);
    if (!connection.pageInfo.hasNextPage) break;
    after = connection.pageInfo.endCursor;
    assert.ok(after, "Discussion pagination cursor is missing");
    if (page === maxPages - 1) throw new Error("Discussion scan exceeded the bounded 1,000-item safety limit");
  }

  const known = new Set(resources.map(resource => resource.id));
  const byResource = new Map();
  for (const discussion of discussions) {
    const match = discussion.body?.match(/<!-- bitwork-resource:([a-f0-9-]{36}) -->/i);
    if (!match || !trustedAuthor(discussion.author)) continue;
    const id = match[1].toLowerCase();
    if (!known.has(id)) continue;
    assert.equal(discussion.category?.id, category.id, `Existing resource discussion ${discussion.number} is outside the '${categoryName}' category`);
    assert.ok(!byResource.has(id), `Duplicate trusted resource discussion marker for ${id}`);
    byResource.set(id, discussion);
  }

  const manifest = { version: 1, generatedAt: new Date().toISOString(), repository: repositoryName, resources: {} };
  let created = 0, updated = 0;
  for (const resource of resources) {
    const title = `作品讨论：${resource.title}`;
    const body = `欢迎围绕「${resource.title}」讨论译文、体验与建议。\n\n[查看作品详情](https://bitwork.top/resources/${resource.id}/)\n\n${markerPrefix}${resource.id} -->`;
    const existing = byResource.get(resource.id);
    let discussion = existing;
    if (!discussion) {
      const result = await graphql(`mutation($repositoryId:ID!, $categoryId:ID!, $title:String!, $body:String!) {
        createDiscussion(input:{repositoryId:$repositoryId, categoryId:$categoryId, title:$title, body:$body}) {
          discussion { id number title body url author { __typename login } category { id name } }
        }
      }`, { repositoryId: repository.id, categoryId: category.id, title, body });
      discussion = result.createDiscussion?.discussion;
      assert.ok(discussion?.id && discussion.number && discussion.url, "GitHub did not return the created discussion");
      assert.ok(trustedAuthor(discussion.author), "Created discussion has an unexpected author");
      assert.equal(discussion.category?.id, category.id, "Created discussion was not placed in the approved category");
      created++;
    } else if (discussion.title !== title || discussion.body !== body) {
      assert.equal(discussion.category?.id, category.id, "Refusing to update a discussion outside the approved category");
      const result = await graphql(`mutation($discussionId:ID!, $title:String!, $body:String!) {
        updateDiscussion(input:{discussionId:$discussionId, title:$title, body:$body}) {
          discussion { id number title body url author { __typename login } category { id name } }
        }
      }`, { discussionId: discussion.id, title, body });
      discussion = result.updateDiscussion?.discussion;
      assert.ok(discussion?.id && discussion.number && discussion.url, "GitHub did not return the updated discussion");
      assert.equal(discussion.category?.id, category.id, "Updated discussion is not in the approved category");
      updated++;
    }
    manifest.resources[resource.id] = { discussionId: discussion.id, number: discussion.number, url: discussion.url, title };
  }
  return { manifest, counts: { resources: resources.length, matched: byResource.size, created, updated } };
}

async function githubGraphql(query, variables, token) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", "X-GitHub-Api-Version": "2026-03-10", "User-Agent": "Bitwork-Community-Sync" },
    body: JSON.stringify({ query, variables }), redirect: "manual", signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub GraphQL returned HTTP ${response.status}`);
  const result = await response.json();
  if (result.errors?.length || !result.data) throw new Error("GitHub GraphQL operation failed");
  return result.data;
}

async function main() {
  const owner = process.env.GITHUB_REPOSITORY_OWNER ?? "";
  const repo = process.env.GITHUB_REPOSITORY?.split("/")[1] ?? "";
  const token = process.env.GITHUB_TOKEN ?? "";
  assert.equal(`${owner}/${repo}`, repositoryName, "Refusing to sync outside the approved public repository");
  assert.ok(token, "GITHUB_TOKEN is required");
  const catalog = JSON.parse(fs.readFileSync(path.join(root, "src/data/resources.json"), "utf8"));
  const { manifest, counts } = await syncCommunityDiscussions({ owner, repo, catalog: catalog.items, graphql: (query, variables) => githubGraphql(query, variables, token) });
  const manifestPath = path.join(root, "public/community-manifest.json");
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(JSON.stringify({ repository: manifest.repository, ...counts, manifest: "public/community-manifest.json" }));
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch(error => { console.error(error instanceof Error ? error.message : "Community discussion sync failed"); process.exitCode = 1; });
}
