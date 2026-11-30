import type { TextStyle, ViewStyle } from "react-native";
import { COLOR } from "../../lib/design-tokens";

/**
 * A LOT MORE native Android theme, sourced directly from `design/tokens.json`
 * (`lib/design-tokens.ts`) and enforcing `docs/design/design-system.md`.
 *
 * Contrast & semantic invariants:
 * - Primary ground is Chalk (`#F5F5F0`); never pure `#FFFFFF` on screens.
 * - Signal Orange (`#E56330`) is NEVER used for text on Chalk — use
 *   `orangeInk` (`#B34316`, 5.15:1) for text/links on Chalk.
 * - Stone (`#65655F`) is Chalk-only; inverted Carbon surfaces use
 *   `stoneOnDark` (`#B7B7AE`, 8.96:1).
 * - Money is typographic, never green (`money` matches primary ink). Green is
 *   reserved exclusively for eligible/verified status with label + icon.
 * - Radii are strictly `0` (surfaces), `3` (interactive controls), `9999` (dots).
 * - No blurred card shadows: elevation uses hard-offset borders/frames.
 */

export const LOT_COLORS = COLOR;

export const SURFACE_THEME = {
  chalk: {
    ground: COLOR["lot-chalk"],
    surface: COLOR["lot-surface"],
    paper: COLOR["lot-paper"],
    paperShadow: COLOR["lot-paper-shadow"],
    ink: COLOR["lot-ink"],
    muted: COLOR["lot-stone"],
    line: COLOR["lot-line"],
    accentFill: COLOR["lot-orange"],
    accentFillPressed: COLOR["lot-orange-hover"],
    accentInkOnFill: COLOR["lot-ink"],
    accentText: COLOR["lot-orange-ink"],
    accentEdge: COLOR["lot-orange-edge"],
    focusRing: COLOR["lot-orange-ink"],
    money: COLOR["lot-ink"],
    status: {
      eligible: COLOR["status-eligible"],
      eligibleSoft: COLOR["status-eligible-soft"],
      review: COLOR["status-review"],
      reviewSoft: COLOR["status-review-soft"],
      blocked: COLOR["status-blocked"],
      blockedSoft: COLOR["status-blocked-soft"],
    },
  },
  carbon: {
    ground: COLOR["lot-ground-dark"],
    surface: COLOR["lot-surface-dark"],
    surfaceHover: COLOR["lot-surface-dark-hover"],
    ink: COLOR["lot-chalk"],
    muted: COLOR["lot-stone-on-dark"],
    line: COLOR["lot-line-dark"],
    accentFill: COLOR["lot-orange"],
    accentFillPressed: COLOR["lot-orange-hover"],
    accentInkOnFill: COLOR["lot-ink"],
    accentText: COLOR["lot-orange"],
    accentEdge: COLOR["lot-orange"],
    focusRing: COLOR["lot-chalk"],
    money: COLOR["lot-chalk"],
    status: {
      eligible: COLOR["status-eligible-on-dark"],
      eligibleSoft: COLOR["status-eligible-soft"],
      review: COLOR["status-review-on-dark"],
      reviewSoft: COLOR["status-review-soft"],
      blocked: COLOR["status-blocked-on-dark"],
      blockedSoft: COLOR["status-blocked-soft"],
    },
  },
} as const;

export const RADII = {
  surface: 0,
  control: 3,
  indicator: 9999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 9,
  md: 15,
  lg: 20,
  xl: 28,
  section: 42,
} as const;

/** Minimum Android/TalkBack touch target in density-independent pixels. */
export const MIN_TOUCH_TARGET_DP = 48;

/**
 * Family names registered by the `expo-font` plugin in `app.config.ts`
 * (`BRAND_FONT_FAMILIES`). Space Grotesk carries display roles at 500/600;
 * Manrope carries body roles at 400/600. Keep each role's `fontWeight` to a
 * weight its family bundles.
 */
export const FONT_FAMILY = {
  display: "SpaceGrotesk",
  body: "Manrope",
} as const;

export const TYPOGRAPHY: Record<
  "display" | "heading" | "title" | "body" | "label" | "metric" | "micro",
  TextStyle
> = {
  display: {
    fontFamily: FONT_FAMILY.display,
    fontSize: 34,
    lineHeight: 38,
    fontWeight: "600",
    letterSpacing: -1.3,
    fontVariant: ["tabular-nums"],
  },
  heading: {
    fontFamily: FONT_FAMILY.display,
    fontSize: 26,
    lineHeight: 30,
    fontWeight: "500",
    letterSpacing: -0.9,
    fontVariant: ["tabular-nums"],
  },
  title: {
    fontFamily: FONT_FAMILY.display,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: "500",
    letterSpacing: -0.5,
  },
  body: {
    fontFamily: FONT_FAMILY.body,
    fontSize: 16,
    lineHeight: 24,
    fontWeight: "400",
  },
  label: {
    fontFamily: FONT_FAMILY.body,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    letterSpacing: 0.4,
  },
  metric: {
    fontFamily: FONT_FAMILY.display,
    fontSize: 30,
    lineHeight: 34,
    fontWeight: "600",
    letterSpacing: -0.8,
    fontVariant: ["tabular-nums"],
  },
  micro: {
    fontFamily: FONT_FAMILY.body,
    fontSize: 12,
    lineHeight: 16,
    fontWeight: "400",
  },
};

export const HARD_ELEVATION = {
  paperFrame: {
    borderWidth: 1,
    borderColor: COLOR["lot-line"],
    borderRadius: RADII.surface,
    backgroundColor: COLOR["lot-paper"],
  } satisfies ViewStyle,
  controlOutline: {
    borderWidth: 1,
    borderColor: COLOR["lot-stone"],
    borderRadius: RADII.control,
    minHeight: MIN_TOUCH_TARGET_DP,
  } satisfies ViewStyle,
} as const;

export const THEME = {
  colors: LOT_COLORS,
  surfaces: SURFACE_THEME,
  radii: RADII,
  spacing: SPACING,
  minTouchTargetDp: MIN_TOUCH_TARGET_DP,
  typography: TYPOGRAPHY,
  elevation: HARD_ELEVATION,
} as const;
