import { describe, expect, test } from "@jest/globals";
import { COLOR } from "../../lib/design-tokens";
import { THEME } from "../lib/theme";

describe("A LOT MORE native theme invariants", () => {
  test("uses calibrated chalk, carbon, and orange tokens from design/tokens.json", () => {
    expect(THEME.surfaces.chalk.ground).toBe("#F5F5F0");
    expect(THEME.surfaces.chalk.ink).toBe("#161616");
    expect(THEME.surfaces.chalk.accentFill).toBe("#E56330");
    expect(THEME.surfaces.chalk.accentFillPressed).toBe("#DA5A28");
  });

  test("enforces contrast rules: no raw signal orange text on chalk and no chalk stone on carbon", () => {
    expect(THEME.surfaces.chalk.accentText).toBe(COLOR["lot-orange-ink"]);
    expect(THEME.surfaces.chalk.accentText).not.toBe(COLOR["lot-orange"]);
    expect(THEME.surfaces.chalk.accentInkOnFill).toBe(COLOR["lot-ink"]);
    expect(THEME.surfaces.carbon.muted).toBe(COLOR["lot-stone-on-dark"]);
    expect(THEME.surfaces.carbon.muted).not.toBe(COLOR["lot-stone"]);
  });

  test("keeps money typographic (never status green)", () => {
    expect(THEME.surfaces.chalk.money).toBe(COLOR["lot-ink"]);
    expect(THEME.surfaces.chalk.money).not.toBe(COLOR["status-eligible"]);
    expect(THEME.surfaces.carbon.money).toBe(COLOR["lot-chalk"]);
    expect(THEME.surfaces.carbon.money).not.toBe(COLOR["status-eligible-on-dark"]);
    expect(THEME.typography.metric.fontVariant).toEqual(["tabular-nums"]);
  });

  test("pins A LOT MORE radii and Android TalkBack minimum touch target", () => {
    expect(THEME.radii).toEqual({
      surface: 0,
      control: 3,
      indicator: 9999,
    });
    expect(THEME.minTouchTargetDp).toBeGreaterThanOrEqual(48);
  });
});
