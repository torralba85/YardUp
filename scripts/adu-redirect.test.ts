import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { aduIndexRedirectLocation } = require("../functions/adu-redirect");

describe("aduIndexRedirectLocation", () => {
  it("redirects /adu/ directly to /adu/ca", () => {
    expect(aduIndexRedirectLocation({ path: "/adu/", url: "/adu/" })).toBe(
      "/adu/ca",
    );
  });

  it("preserves the raw query string on /adu/ redirects", () => {
    expect(
      aduIndexRedirectLocation({
        path: "/adu/",
        url: "/adu/?utm_source=linkedin&utm_medium=organic_social",
      }),
    ).toBe("/adu/ca?utm_source=linkedin&utm_medium=organic_social");
  });

  it("does not corrupt Location when the raw request path is percent-encoded", () => {
    expect(
      aduIndexRedirectLocation({
        path: "/adu/",
        url: "/%61du/?utm_source=test",
      }),
    ).toBe("/adu/ca?utm_source=test");

    expect(
      aduIndexRedirectLocation({
        path: "/adu/",
        url: "/%61%64%75/",
      }),
    ).toBe("/adu/ca");
  });

  it("ignores non-matching paths", () => {
    expect(aduIndexRedirectLocation({ path: "/adu", url: "/adu" })).toBeNull();
    expect(
      aduIndexRedirectLocation({ path: "/adu/ca", url: "/adu/ca" }),
    ).toBeNull();
    expect(
      aduIndexRedirectLocation({ path: "/adu/ca/", url: "/adu/ca/" }),
    ).toBeNull();
    expect(aduIndexRedirectLocation(null)).toBeNull();
  });
});
