import { describe, expect, it } from "vitest";
import { buildLlmsTxt } from "./build-text";
import { dynamic as llmsDynamic, GET as getLlmsTxt } from "./route";
import {
  ADU_CITIES,
  ADU_COST_PAGES,
  calculatorUrl,
  cityUrl,
  costPageUrl,
  hubUrl,
  permitStudyCsvUrl,
  permitStudyUrl,
  rentCsvUrl,
  rentUrl,
  stateCostUrl,
} from "@/lib/adu/content";
import { GOOGLE_PLAY_URL } from "@/lib/app-store-links";
import { CERTIFICATE_PRICE_CENTS } from "@/lib/certificate-pricing";
import { landingDemos } from "@/lib/landing-demo";
import { DIRECTORY_LINKS, SOCIAL_LINKS } from "@/lib/social-links";

describe("buildLlmsTxt", () => {
  it("lists every shipped jurisdiction, so the file cannot go stale when a city ships", () => {
    const text = buildLlmsTxt();

    expect(ADU_CITIES.length).toBeGreaterThan(0);
    for (const city of ADU_CITIES) {
      expect(text).toContain(cityUrl(city));
      expect(text).toContain(city.city);
    }
  });

  it("lists every cost page with its fee as-of date", () => {
    const text = buildLlmsTxt();

    expect(ADU_COST_PAGES.length).toBeGreaterThan(0);
    for (const cost of ADU_COST_PAGES) {
      expect(text).toContain(costPageUrl(cost));
      expect(text).toContain(`(fees as of ${cost.asOf})`);
    }
  });

  it("lists the rent and permit data pages with their CSV downloads", () => {
    const text = buildLlmsTxt();

    expect(text).toContain(rentUrl());
    expect(text).toContain(rentCsvUrl());
    expect(text).toContain("(figures verified 2026-10-28;");
    expect(text).toContain(permitStudyUrl());
    expect(text).toContain(permitStudyCsvUrl());
    expect(text.match(/free to reuse under CC BY 4\.0 with a link/g)).toHaveLength(2);
  });

  it("dates every jurisdiction so a model quoting it can say how current the rules are", () => {
    const text = buildLlmsTxt();

    for (const city of ADU_CITIES) {
      expect(text).toContain(`(rules as of ${city.asOf})`);
    }
  });

  it("reuses each city's reviewed meta description rather than restating ordinance facts", () => {
    const text = buildLlmsTxt();

    for (const city of ADU_CITIES) {
      if (city.metaDescription) {
        expect(text).toContain(city.metaDescription);
      }
    }
  });

  it("carries the hub, the cost calculator, the studio, the account-free demo, the Play listing, and social profiles", () => {
    const text = buildLlmsTxt();

    expect(text).toContain(hubUrl());
    expect(text).toContain(stateCostUrl());
    expect(text).toContain(calculatorUrl());
    expect(text).toContain("https://lotfoundry.net/studio");
    expect(text).toContain("https://lotfoundry.net/studio?parcel=oak-street");
    expect(text).toContain(GOOGLE_PLAY_URL);
    expect(text).toContain(SOCIAL_LINKS.youtube);
    expect(text).toContain(SOCIAL_LINKS.instagram);
    expect(text).toContain(SOCIAL_LINKS.facebook);
    expect(text).toContain(SOCIAL_LINKS.x);
    expect(text).toContain(DIRECTORY_LINKS.crunchbase);
  });

  it("lists every demo lot from the landing registry", () => {
    const text = buildLlmsTxt();

    for (const demo of Object.values(landingDemos)) {
      expect(text).toContain(`[${demo.name}, ${demo.city}](https://lotfoundry.net/studio?parcel=${demo.parcelId})`);
    }
  });

  it("claims no more about setbacks than the code models", () => {
    const text = buildLlmsTxt().replace(/\s+/g, " ");

    // Live-record defaults differ from the preset values shown on demo and
    // fallback parcels, so neither set should be described as universal.
    expect(text).not.toMatch(/real setbacks/i);
    expect(text).toContain("Live parcel records without zoning setbacks use rough defaults (20 ft front, 20 ft rear, 5 ft side)");
    expect(text).toContain("Demo and no-record fallback parcels use their preset-specific setbacks instead");
    expect(text).toContain("Portland 18/20/6 ft and Austin 15/15/5 ft");
    expect(text).toContain("California's 4 ft cap");
  });

  it("states the certificate price checkout bills, so assistants do not call the product free-only", () => {
    const text = buildLlmsTxt();

    expect(text).toContain(`USD ${CERTIFICATE_PRICE_CENTS / 100} one-time on the web`);
    expect(text).toContain("https://lotfoundry.net/sample-certificate/san-diego");
  });

  it("states the planning-aid limitation, because this text is read verbatim by assistants", () => {
    const text = buildLlmsTxt();

    expect(text).toContain("not a permit, a quote, or an appraisal");
  });

  it("opens with the H1 and blockquote summary the llms.txt convention expects", () => {
    const lines = buildLlmsTxt().split("\n");

    expect(lines[0]).toBe("# LotFoundry");
    expect(lines[2].startsWith("> ")).toBe(true);
  });

  it("gives assistants a contact route and the second spelling of the name", () => {
    const text = buildLlmsTxt();

    expect(text).toContain("support@lotfoundry.net");
    expect(text).toContain("Privacy requests: support@lotfoundry.net");
    expect(text).toContain('"Lot Foundry"');
  });

  it("names the operator exactly as the IRS EIN notice does", () => {
    const text = buildLlmsTxt();

    expect(text).toContain("operated by VeriShare LLC.");
    expect(text).not.toMatch(/Veri-share/i);
    expect(text).not.toMatch(/\ba\s+fee and permit checks\b/i);
  });

  it("serves /llms.txt statically with a public cache header", async () => {
    expect(llmsDynamic).toBe("force-static");
    const response = getLlmsTxt();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600");
    expect(await response.text()).toContain("# LotFoundry");
  });
});
