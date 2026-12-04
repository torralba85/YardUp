import { describe, expect, it } from "vitest";
import { toE164US } from "./phone-e164";

describe("toE164US", () => {
  it.each([
    ["(419) 669-6663", "+14196696663"],
    ["419.669.6663", "+14196696663"],
    ["1 419 669 6663", "+14196696663"],
    ["+1 (419) 669-6663", "+14196696663"],
    ["  4196696663 ", "+14196696663"],
  ])("normalizes %s", (input, expected) => {
    expect(toE164US(input)).toBe(expected);
  });

  it.each(["", "669-6663", "+44 20 7946 0958", "(019) 669-6663", "(419) 169-6663", "41966966631"])(
    "rejects %s",
    (input) => {
      expect(toE164US(input)).toBeNull();
    },
  );
});
