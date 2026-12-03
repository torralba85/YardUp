import { describe, expect, it } from "vitest";
import { GET } from "./robots.txt/route";

/** Parse `robots.txt` into per-User-Agent rule lists. */
function parseRobotsGroups(body: string): Map<string, string[]> {
  const groups = new Map<string, string[]>();
  let currentAgent: string | null = null;
  for (const rawLine of body.split("\n")) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    if (/^user-agent:/i.test(line)) {
      currentAgent = line.replace(/^user-agent:/i, "").trim();
      if (!groups.has(currentAgent)) groups.set(currentAgent, []);
    } else if (currentAgent && /^disallow:/i.test(line)) {
      groups.get(currentAgent)!.push(line.replace(/^disallow:/i, "").trim());
    }
  }
  return groups;
}

describe("robots.txt", () => {
  it("advertises the core and segmented ADU sitemaps and Content-Signal preferences", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    const body = await response.text();
    expect(body).toContain("User-Agent: *");
    expect(body).toContain("Allow: /");
    expect(body).toContain("Disallow: /api/");
    expect(body).toContain("Content-Signal: search=yes, ai-input=yes, ai-train=no");
    expect(body).toContain("Sitemap: https://lotfoundry.net/sitemap.xml");
    expect(body).toContain("Sitemap: https://lotfoundry.net/sitemap-adu.xml");
  });

  it("leaves noindex member pages crawlable under User-Agent: * so crawlers can read their noindex", async () => {
    const groups = parseRobotsGroups(await GET().text());
    const defaultDisallows = groups.get("*") ?? [];
    for (const path of ["/builder", "/settings", "/delete-account"]) {
      expect(defaultDisallows.some((rule) => path.startsWith(rule))).toBe(false);
    }
  });

  it("blocks dedicated AI training crawlers while keeping AI search bots allowed", async () => {
    const groups = parseRobotsGroups(await GET().text());
    for (const trainingBot of ["GPTBot", "ClaudeBot", "Google-Extended"]) {
      expect(groups.get(trainingBot)).toContain("/");
    }
    for (const searchBot of ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "Claude-User"]) {
      expect(groups.has(searchBot)).toBe(false);
    }
  });
});
