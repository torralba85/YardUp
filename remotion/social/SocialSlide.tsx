import React from "react";
import { AbsoluteFill } from "remotion";
import { COLOR } from "../../lib/design-tokens";
import { BODY_FONT, DISPLAY_FONT } from "./fonts";
import { SOCIAL_FORMATS, formatScale } from "./formats";
import type { Block, HeadlineLine, Run, SlideProps } from "./types";

const CHALK = COLOR["lot-chalk"];
const INK = COLOR["lot-ink"];
const ORANGE = COLOR["lot-orange"];
const STONE = COLOR["lot-stone"];
const STONE_ON_DARK = COLOR["lot-stone-on-dark"];
const LINE = COLOR["lot-line"];
const SURFACE = COLOR["lot-surface"];

type Px = (n: number) => number;

/** The A LOT MORE parcel mark: an open lot corner with the signal-orange pin. */
export const ParcelMark: React.FC<{ size: number; ink?: string }> = ({ size, ink = INK }) => (
  <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true">
    <path d="M27 9H9v30h30V21M24 24 39 9M28 9h11v11" fill="none" stroke={ink} strokeWidth={4} />
    <circle cx={39} cy={9} r={3} fill={ORANGE} />
  </svg>
);

const Runs: React.FC<{ runs: Run[]; weight: number; strongWeight: number }> = ({ runs, weight, strongWeight }) => (
  <>
    {runs.map((run, i) => (
      <span
        key={i}
        style={{
          fontWeight: run.strong ? strongWeight : weight,
          color: run.strong ? INK : STONE,
        }}
      >
        {run.text}
      </span>
    ))}
  </>
);

const HEADLINE_SIZE = { xl: 104, l: 84, m: 66 } as const;

export const Headline: React.FC<{ lines: HeadlineLine[]; size: number; px: Px; onDark?: boolean }> = ({
  lines,
  size,
  px,
  onDark = false,
}) => (
  <div
    style={{
      fontFamily: DISPLAY_FONT,
      fontWeight: 600,
      fontSize: px(size),
      lineHeight: 0.98,
      letterSpacing: "-0.055em",
      display: "flex",
      flexDirection: "column",
      alignItems: "flex-start",
      gap: px(size * 0.14),
      color: onDark ? CHALK : INK,
    }}
  >
    {lines.map((line, i) =>
      line.highlight ? (
        <span
          key={i}
          style={{
            background: onDark ? CHALK : INK,
            color: onDark ? INK : CHALK,
            padding: `${px(size * 0.04)}px ${px(size * 0.14)}px ${px(size * 0.1)}px`,
            marginLeft: -px(size * 0.14),
            boxShadow: `${px(10)}px ${px(10)}px 0 ${ORANGE}`,
          }}
        >
          {line.text}
        </span>
      ) : (
        <span key={i}>{line.text}</span>
      ),
    )}
  </div>
);

const BlockView: React.FC<{ block: Block; px: Px; small: Px; statSize?: number }> = ({ block, px, small, statSize = 250 }) => {
  switch (block.type) {
    case "eyebrow":
      return (
        <div
          style={{
            fontFamily: BODY_FONT,
            fontSize: small(26),
            letterSpacing: "0.09em",
            textTransform: "uppercase",
          }}
        >
          <Runs runs={block.runs} weight={700} strongWeight={800} />
        </div>
      );
    case "headline":
      return <Headline lines={block.lines} size={HEADLINE_SIZE[block.size ?? "l"]} px={px} />;
    case "stat":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: px(6) }}>
          <div
            style={{
              fontFamily: DISPLAY_FONT,
              fontWeight: 600,
              fontSize: px(statSize),
              lineHeight: 0.82,
              letterSpacing: "-0.07em",
              fontVariantNumeric: "tabular-nums",
              color: INK,
            }}
          >
            {block.value}
          </div>
          {block.label ? (
            <div style={{ color: STONE, fontFamily: BODY_FONT, fontWeight: 600, fontSize: small(28) }}>{block.label}</div>
          ) : null}
        </div>
      );
    case "body":
      return (
        <div
          style={{
            fontFamily: BODY_FONT,
            fontSize: px(block.size === "m" ? 30 : 36),
            lineHeight: 1.32,
            maxWidth: px(900),
            whiteSpace: "pre-line",
          }}
        >
          <Runs runs={block.runs} weight={500} strongWeight={700} />
        </div>
      );
    case "bars": {
      const max = Math.max(...block.rows.map((row) => row.value));
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: px(22), borderTop: `${px(3)}px solid ${INK}`, paddingTop: px(22) }}>
          {block.rows.map((row, i) => (
            <div key={row.label} style={{ display: "flex", flexDirection: "column", gap: px(8) }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: px(24) }}>
                <span style={{ color: INK, fontFamily: BODY_FONT, fontWeight: 700, fontSize: px(28) }}>{row.label}</span>
                <span
                  style={{
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 600,
                    fontSize: px(36),
                    letterSpacing: "-0.04em",
                    fontVariantNumeric: "tabular-nums",
                    color: INK,
                  }}
                >
                  {row.display ?? row.value.toLocaleString("en-US")}
                </span>
              </div>
              <div style={{ background: SURFACE, height: px(18) }}>
                <div
                  style={{
                    width: `${(row.value / max) * 100}%`,
                    height: "100%",
                    background: i === (block.highlight ?? 0) ? ORANGE : INK,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      );
    }
    case "figures":
      return (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: `repeat(${block.items.length}, minmax(0, 1fr))`,
            borderTop: `${px(3)}px solid ${INK}`,
          }}
        >
          {block.items.map((item, i) => (
            <div
              key={item.label}
              style={{
                display: "flex",
                flexDirection: "column",
                gap: px(6),
                padding: `${px(20)}px ${px(18)}px 0`,
                borderLeft: i ? `${px(2)}px solid ${LINE}` : "none",
              }}
            >
              <span
                style={{
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 600,
                  fontSize: px(58),
                  letterSpacing: "-0.05em",
                  fontVariantNumeric: "tabular-nums",
                  color: INK,
                }}
              >
                {item.value}
              </span>
              <span style={{ color: STONE, fontFamily: BODY_FONT, fontWeight: 600, fontSize: small(22) }}>{item.label}</span>
            </div>
          ))}
        </div>
      );
    case "callout":
      return (
        <div
          style={{
            background: SURFACE,
            borderLeft: `${px(8)}px solid ${ORANGE}`,
            padding: `${px(26)}px ${px(32)}px`,
            fontFamily: BODY_FONT,
            fontSize: px(29),
            lineHeight: 1.35,
            color: STONE,
          }}
        >
          <span style={{ color: INK, fontWeight: 800 }}>{block.lead} </span>
          {block.text}
        </div>
      );
    case "cta":
      return (
        <div
          style={{
            background: INK,
            padding: `${px(34)}px ${px(36)}px`,
            display: "flex",
            flexDirection: "column",
            gap: px(14),
            boxShadow: `${px(10)}px ${px(10)}px 0 ${ORANGE}`,
            color: CHALK,
          }}
        >
          <span style={{ fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: px(52), letterSpacing: "-0.045em", lineHeight: 1.02 }}>
            {block.lead}
          </span>
          {block.text ? (
            <span style={{ color: STONE_ON_DARK, fontFamily: BODY_FONT, fontWeight: 500, fontSize: px(28), lineHeight: 1.35 }}>
              {block.text}
            </span>
          ) : null}
          {block.url ? (
            <span
              style={{
                alignSelf: "flex-start",
                marginTop: px(8),
                background: ORANGE,
                padding: `${px(10)}px ${px(18)}px`,
                fontFamily: DISPLAY_FONT,
                fontWeight: 600,
                fontSize: px(32),
                letterSpacing: "-0.03em",
                color: INK,
              }}
            >
              {block.url}
            </span>
          ) : null}
        </div>
      );
    case "spacer":
      return <div style={{ flex: 1 }} />;
  }
};

/** One social card or carousel slide, laid out for the requested channel size. */
export const SocialSlideView: React.FC<SlideProps> = ({ slide, tag, source, url, format, page }) => {
  const scale = formatScale(format);
  const px: Px = (n) => Math.round(n * scale);
  // Small print keeps a floor so source lines stay legible on the wide X card.
  const small: Px = (n) => Math.round(n * Math.max(scale, 0.82));
  const story = format === "story";
  const { width } = SOCIAL_FORMATS[format];
  const pageLabel = page && page.total > 1 ? `${page.index}/${page.total}` : null;
  const splitStat = format === "landscape" && slide.blocks.some((block) => block.type === "stat");

  return (
    <AbsoluteFill
      style={{
        background: CHALK,
        color: INK,
        fontFamily: BODY_FONT,
        paddingTop: story ? 250 : px(64),
        paddingBottom: story ? 280 : px(56),
        paddingLeft: px(72),
        paddingRight: px(72),
        display: "flex",
        flexDirection: "column",
      }}
    >
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: px(24), paddingBottom: px(26) }}>
        <div style={{ display: "flex", alignItems: "center", gap: px(14) }}>
          <ParcelMark size={px(50)} />
          <span style={{ color: INK, fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: px(34), letterSpacing: "-0.045em" }}>
            LotFoundry
          </span>
        </div>
        <span
          style={{
            fontFamily: BODY_FONT,
            fontWeight: 700,
            fontSize: small(22),
            letterSpacing: "0.06em",
            textTransform: "uppercase",
            textAlign: "right",
            maxWidth: width * 0.5,
            color: STONE,
          }}
        >
          {slide.tag ?? tag}
          {pageLabel ? ` · ${pageLabel}` : ""}
        </span>
      </header>
      <div style={{ background: LINE, height: Math.max(1, px(2)) }} />
      <main
        style={{
          flex: 1,
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          justifyContent: story ? "center" : "flex-start",
          gap: px(30),
          paddingTop: px(38),
          paddingBottom: px(30),
        }}
      >
        {splitStat ? (
          // Wide cards put the headline number in its own right-hand column instead of leaving half the frame empty.
          <div style={{ flex: 1, display: "grid", gridTemplateColumns: "minmax(0, 1.15fr) minmax(0, 1fr)", gap: px(56) }}>
            <div style={{ display: "flex", flexDirection: "column", gap: px(30), minWidth: 0 }}>
              {slide.blocks
                .filter((block) => block.type !== "stat")
                .map((block, i) => (
                  <BlockView key={i} block={block} px={px} small={small} />
                ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "flex-end", minWidth: 0 }}>
              {slide.blocks
                .filter((block) => block.type === "stat")
                .map((block, i) => (
                  <BlockView key={i} block={block} px={px} small={small} statSize={430} />
                ))}
            </div>
          </div>
        ) : (
          slide.blocks.map((block, i) => <BlockView key={i} block={block} px={px} small={small} />)
        )}
      </main>
      <footer
        style={{
          borderTop: `${Math.max(2, px(3))}px solid ${INK}`,
          paddingTop: px(22),
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: px(36),
        }}
      >
        <span style={{ color: INK, fontFamily: DISPLAY_FONT, fontWeight: 600, fontSize: small(28), letterSpacing: "-0.03em", whiteSpace: "nowrap" }}>
          {url}
        </span>
        <span style={{ color: STONE, fontFamily: BODY_FONT, fontWeight: 500, fontSize: small(20), lineHeight: 1.4, textAlign: "right" }}>
          {slide.source ?? source}
        </span>
      </footer>
    </AbsoluteFill>
  );
};
