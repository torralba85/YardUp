import type { SlideProps, SocialReelProps } from "./types";

/**
 * Studio preview defaults. Real posts live in their own post.json files and are
 * rendered with scripts/social/render-post.mjs; these only give `remotion studio` something to show.
 * Figures: City of San Diego permit data, Jan 1, 2023 to Oct 27, 2026 (lotfoundry.net/adu/ca/san-diego/permits).
 */
export const EXAMPLE_SLIDE: Omit<SlideProps, "format"> = {
  tag: "City of San Diego permits",
  source: "City of San Diego permit data, Jan 1, 2023 to Oct 27, 2026. Permits, not finished units.",
  url: "lotfoundry.net",
  slide: {
    id: "example",
    blocks: [
      { type: "eyebrow", runs: [{ text: "San Diego", strong: true }, { text: " · ADU permits by neighborhood" }] },
      { type: "stat", value: "843" },
      {
        type: "headline",
        size: "m",
        lines: [{ text: "backyard homes permitted" }, { text: "in Clairemont Mesa" }, { text: "since 2023.", highlight: true }],
      },
      { type: "body", runs: [{ text: "7,510 across the City of San Diego. " }, { text: "Where does your neighborhood rank?", strong: true }] },
    ],
  },
};

export const EXAMPLE_REEL: SocialReelProps = {
  hook: [{ text: "Most of the Studio is free." }, { text: "Here's what $29 adds.", highlight: true }],
  outro: {
    lead: "Check your lot.",
    text: "Free to explore. Search up to three addresses without an account.",
    url: "lotfoundry.net",
  },
  source: "Early planning estimates, not a permit, survey or builder quote.",
};
