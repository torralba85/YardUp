import type { SocialFormat } from "./formats";

/** A stretch of text; `strong` sets it in ink at a heavier weight. */
export type Run = { text: string; strong?: boolean };

export type HeadlineLine = { text: string; highlight?: boolean };

export type Block =
  | { type: "eyebrow"; runs: Run[] }
  | { type: "headline"; lines: HeadlineLine[]; size?: "xl" | "l" | "m" }
  | { type: "stat"; value: string; label?: string }
  | { type: "body"; runs: Run[]; size?: "l" | "m" }
  | { type: "bars"; rows: { label: string; value: number; display?: string }[]; highlight?: number }
  | { type: "figures"; items: { value: string; label: string }[] }
  | { type: "callout"; lead: string; text: string }
  | { type: "cta"; lead: string; text?: string; url?: string }
  | { type: "spacer" };

export type SocialSlide = {
  id: string;
  /** Sizes this slide renders in. Defaults to portrait only. */
  formats?: SocialFormat[];
  tag?: string;
  source?: string;
  blocks: Block[];
};

/** One post: the file the render script reads. */
export type SocialPost = {
  slug: string;
  tag: string;
  source: string;
  url?: string;
  slides: SocialSlide[];
  reel?: SocialReelProps;
};

export type SlideProps = {
  slide: SocialSlide;
  tag: string;
  source: string;
  url: string;
  format: SocialFormat;
  page?: { index: number; total: number };
};

export type ReelClip = {
  /** A file in the post folder (served as the bundle's public dir) or an https URL. */
  src: string;
  seconds: number;
  /** Seconds to skip at the start of the file. */
  trimStart?: number;
};

export type ReelCaption = { start: number; end: number; text: string };

export type SocialReelProps = {
  hook: HeadlineLine[];
  hookSeconds?: number;
  clips?: ReelClip[];
  captions?: ReelCaption[];
  audio?: string;
  outro: { lead: string; text?: string; url?: string };
  outroSeconds?: number;
  tag?: string;
  source?: string;
};
