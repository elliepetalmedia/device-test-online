import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getCanonicalUrl, SITE_ROUTES, SITE_URL } from "../client/src/lib/site.ts";

const dist = join(import.meta.dirname, "..", "dist", "public");
const read = (path: string) => readFileSync(join(dist, path), "utf8");
const sitemap = read("sitemap.xml");
const entries = [...sitemap.matchAll(/<url>\s*([\s\S]*?)\s*<\/url>/g)];
const urls = entries.map(([, entry]) => {
  const match = /^<loc>(https:\/\/[^<&]+)<\/loc>(?:\s*<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>)?(?:\s*<changefreq>(?:always|hourly|daily|weekly|monthly|yearly|never)<\/changefreq>)?(?:\s*<priority>(?:0(?:\.\d+)?|1(?:\.0+)?)<\/priority>)?\s*$/.exec(entry);
  assert(match, `Invalid sitemap entry or element order: ${entry}`);
  return match[1];
});
const expected = SITE_ROUTES.filter((route) => route.indexable)
  .map((route) => getCanonicalUrl(route.path)).sort();
assert.deepEqual(urls.sort(), expected, "Built sitemap must list each indexable canonical once");
assert(read("robots.txt").split(/\r?\n/).includes(`Sitemap: ${SITE_URL}/sitemap.xml`));

for (const route of SITE_ROUTES) {
  const html = read(join(route.path.slice(1), "index.html"));
  if (route.path !== "/") {
    assert.equal([...html.matchAll(/<h1\b/gi)].length, 1, `Expected one tool or guide H1: ${route.path}`);
  }
  const canonical = getCanonicalUrl(route.path);
  const robots = route.indexable ? "index,follow" : "noindex,nofollow";
  assert(html.includes(`<link rel="canonical" href="${canonical}"`), route.path);
  assert(html.includes(`<meta property="og:url" content="${canonical}"`), route.path);
  assert(html.includes(`<meta name="robots" content="${robots}"`), route.path);
  const scripts = [...html.matchAll(/<script type="application\/ld\+json" data-schema-id="route-schema">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1, `Expected one route schema: ${route.path}`);
  assert.equal(JSON.parse(scripts[0][1]).url, canonical, route.path);
}

const notFound = read("404.html");
assert(/<meta name="robots" content="noindex,nofollow">/.test(notFound));
assert(!/rel=["']canonical["']/.test(notFound));
assert(!/<script\b/i.test(notFound));
console.log(`Verified sitemap, metadata for ${SITE_ROUTES.length} routes, and static 404.`);
