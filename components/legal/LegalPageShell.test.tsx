import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { LegalPageShell } from "./LegalPageShell";

describe("LegalPageShell", () => {
  it("renders the editorial masthead image eagerly with high fetch priority and an AVIF source", () => {
    const { container } = render(
      <LegalPageShell title="Test Guide" layout="editorial">
        <h2 id="s1">One</h2>
        <h2 id="s2">Two</h2>
        <h2 id="s3">Three</h2>
        <h2 id="s4">Four</h2>
      </LegalPageShell>,
    );

    const picture = container.querySelector("main picture");
    expect(picture).not.toBeNull();
    const avifSource = picture?.querySelector('source[type="image/avif"]');
    expect(avifSource?.getAttribute("srcset")).toBeTruthy();

    const img = picture?.querySelector("img");
    expect(img).not.toBeNull();
    expect(img?.getAttribute("loading")).toBe("eager");
    expect(img?.getAttribute("fetchpriority")).toBe("high");
    expect(img?.getAttribute("alt")).toBe("");
    expect(screen.getByRole("navigation", { name: "On this page" })).toBeInTheDocument();
  });

  it("omits the GuideIndex shell when showGuideIndex is false", () => {
    render(
      <LegalPageShell title="About" layout="editorial" showGuideIndex={false}>
        <p>Short editorial page.</p>
      </LegalPageShell>,
    );

    expect(screen.queryByRole("navigation", { name: "On this page" })).not.toBeInTheDocument();
  });
});
