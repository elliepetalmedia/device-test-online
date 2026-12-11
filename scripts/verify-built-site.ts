import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { getCanonicalUrl, getRouteContent, getRouteDefinitionByTarget, SITE_ROUTES, SITE_URL } from "../client/src/lib/site.ts";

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

const troubleshootingCases = [
  { target: "mic", symptoms: ["Microphone permission is denied", "The meter stays flat while you speak", "The meter moves but playback is silent"], linkTarget: "fix-microphone-not-working" },
  { target: "mouse", symptoms: ["A click does not register", "One press seems to register twice", "The scroll wheel skips or reverses", "Polling rate jumps or reads lower than expected"], linkTarget: "double-click" },
] as const;
for (const { target, symptoms, linkTarget } of troubleshootingCases) {
  const route = getRouteDefinitionByTarget(target);
  const content = getRouteContent(target).troubleshooting;
  assert(content, route.path);
  const html = read(join(route.path.slice(1), "index.html"));
  const section = [...html.matchAll(/<section><h2>([^<]+)<\/h2><dl>([\s\S]*?)<\/dl><\/section>/g)]
    .find(([, title]) => title === content.title);
  assert(section, `Missing crawlable troubleshooting: ${route.path}`);
  assert.deepEqual([...section[2].matchAll(/<dt>([^<]+)<\/dt>/g)].map(([, text]) => text), [...symptoms], route.path);
  for (const label of ["What it means:", "Try this:"]) {
    assert.equal(section[2].split(`<strong>${label}</strong>`).length - 1, symptoms.length, route.path);
  }
  assert(section[2].includes(`href="${getRouteDefinitionByTarget(linkTarget).path}"`), route.path);
}

const notFound = read("404.html");
assert(/<meta name="robots" content="noindex,nofollow">/.test(notFound));
assert(!/rel=["']canonical["']/.test(notFound));
assert(!/<script\b/i.test(notFound));
console.log(`Verified sitemap, metadata for ${SITE_ROUTES.length} routes, and static 404.`);
