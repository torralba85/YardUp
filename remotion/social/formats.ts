/** Channel sizes for LotFoundry social posts. One slide renders into any of these. */
export const SOCIAL_FORMATS = {
  portrait: { width: 1080, height: 1350, label: "4:5 feed: Instagram, Facebook, LinkedIn" },
  square: { width: 1080, height: 1080, label: "1:1: YouTube Community" },
  landscape: { width: 1600, height: 900, label: "16:9: X" },
  story: { width: 1080, height: 1920, label: "9:16: Story or Reel cover" },
} as const;

export type SocialFormat = keyof typeof SOCIAL_FORMATS;

export const SOCIAL_FORMAT_NAMES = Object.keys(SOCIAL_FORMATS) as SocialFormat[];

/** Layout scale against the 1080 x 1350 design basis, so a slide keeps its proportions in every size. */
export function formatScale(format: SocialFormat): number {
  const { width, height } = SOCIAL_FORMATS[format];
  return Math.min(width / 1080, height / 1350);
}
