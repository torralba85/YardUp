export const dynamic = "force-static";

const BASE_URL = "https://lotfoundry.net";

/**
 * Render robots.txt with AI Content-Signal preferences, explicit vendor
 * model-training disallows, and both sitemaps.
 *
 * Search and user-directed retrieval bots (`OAI-SearchBot`, `PerplexityBot`,
 * `Claude-SearchBot`, `Claude-User`, `Googlebot`) inherit `User-Agent: *`
 * (`Allow: /`), while dedicated model-training crawlers (`GPTBot`, `ClaudeBot`,
 * `Google-Extended`) are explicitly disallowed so `ai-train=no` is enforced
 * per vendor documentation.
 */
function buildRobotsTxt(): string {
  return [
    "User-Agent: *",
    "Allow: /",
    "Disallow: /api/",
    "Content-Signal: search=yes, ai-input=yes, ai-train=no",
    "",
    "User-Agent: GPTBot",
    "Disallow: /",
    "",
    "User-Agent: ClaudeBot",
    "Disallow: /",
    "",
    "User-Agent: Google-Extended",
    "Disallow: /",
    "",
    `Sitemap: ${BASE_URL}/sitemap.xml`,
    `Sitemap: ${BASE_URL}/sitemap-adu.xml`,
    "",
  ].join("\n");
}

export function GET(): Response {
  return new Response(buildRobotsTxt(), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
}
