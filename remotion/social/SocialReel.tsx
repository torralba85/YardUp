import React from "react";
import {
  AbsoluteFill,
  Audio,
  type CalculateMetadataFunction,
  OffthreadVideo,
  Sequence,
  interpolate,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { COLOR } from "../../lib/design-tokens";
import { BODY_FONT, DISPLAY_FONT } from "./fonts";
import { Headline, ParcelMark } from "./SocialSlide";
import type { SocialReelProps } from "./types";

export const REEL_FPS = 30;
export const REEL_WIDTH = 1080;
export const REEL_HEIGHT = 1920;

const CHALK = COLOR["lot-chalk"];
const INK = COLOR["lot-ink"];
const ORANGE = COLOR["lot-orange"];
const STONE = COLOR["lot-stone"];
const STONE_ON_DARK = COLOR["lot-stone-on-dark"];

// Instagram and TikTok draw their own controls over the bottom and right of a reel.
// Text stays inside x 72-850 and y 230-1440 so nothing important sits under them.
const SAFE = { left: 72, right: 230, top: 230, bottom: 480 } as const;

const media = (src: string) => (/^https?:\/\//.test(src) ? src : staticFile(src));

function seconds(props: SocialReelProps) {
  const hook = props.hookSeconds ?? 2.5;
  const clips = (props.clips ?? []).reduce((sum, clip) => sum + clip.seconds, 0);
  const outro = props.outroSeconds ?? 3;
  return { hook, clips, outro, total: hook + clips + outro };
}

export const reelMetadata: CalculateMetadataFunction<SocialReelProps> = ({ props }) => ({
  durationInFrames: Math.max(1, Math.round(seconds(props).total * REEL_FPS)),
});

const Lockup: React.FC<{ onDark?: boolean }> = ({ onDark = false }) => (
  <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
    <ParcelMark size={50} ink={onDark ? CHALK : INK} />
    <span
      style={{
        color: onDark ? CHALK : INK,
        fontFamily: DISPLAY_FONT,
        fontWeight: 600,
        fontSize: 34,
        letterSpacing: "-0.045em",
      }}
    >
      LotFoundry
    </span>
  </div>
);

const FadeIn: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(frame, [0, 8], [0, 1], { extrapolateRight: "clamp" });
  const lift = interpolate(frame, [0, 10], [24, 0], { extrapolateRight: "clamp" });
  return <div style={{ opacity, transform: `translateY(${lift}px)` }}>{children}</div>;
};

/**
 * A vertical reel: a hook card, the screen captures with timed captions, and a closing card.
 * Voiceover runs under the whole reel when `audio` is set. Caption times are seconds from the start.
 */
export const SocialReel: React.FC<SocialReelProps> = (props) => {
  const frame = useCurrentFrame();
  const t = seconds(props);
  const hookFrames = Math.round(t.hook * REEL_FPS);
  const clipFrames = Math.round(t.clips * REEL_FPS);
  const outroFrames = Math.round(t.outro * REEL_FPS);
  const now = frame / REEL_FPS;
  const caption = (props.captions ?? []).find((c) => now >= c.start && now < c.end);
  const clips = (props.clips ?? []).map((clip) => ({ clip, length: Math.round(clip.seconds * REEL_FPS) }));
  const clipStarts = clips.map((_, i) => hookFrames + clips.slice(0, i).reduce((sum, c) => sum + c.length, 0));

  return (
    <AbsoluteFill style={{ background: CHALK, fontFamily: BODY_FONT }}>
      {props.audio ? <Audio src={media(props.audio)} /> : null}

      <Sequence durationInFrames={hookFrames} name="Hook">
        <AbsoluteFill
          style={{
            paddingTop: SAFE.top,
            paddingLeft: SAFE.left,
            paddingRight: SAFE.right,
            paddingBottom: SAFE.bottom,
            display: "flex",
            flexDirection: "column",
            gap: 64,
          }}
        >
          <Lockup />
          <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "center" }}>
            <FadeIn>
              <Headline lines={props.hook} size={96} px={(n) => Math.round(n)} />
            </FadeIn>
          </div>
        </AbsoluteFill>
      </Sequence>

      {clips.map(({ clip, length }, i) => {
        return (
          <Sequence key={`${clip.src}-${i}`} from={clipStarts[i]} durationInFrames={length} name={`Clip ${i + 1}`}>
            <AbsoluteFill style={{ background: INK }}>
              <OffthreadVideo
                src={media(clip.src)}
                trimBefore={Math.round((clip.trimStart ?? 0) * REEL_FPS)}
                muted
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </AbsoluteFill>
          </Sequence>
        );
      })}

      <Sequence from={hookFrames + clipFrames} durationInFrames={outroFrames} name="Outro">
        <AbsoluteFill
          style={{
            background: INK,
            paddingTop: SAFE.top,
            paddingLeft: SAFE.left,
            paddingRight: SAFE.right,
            paddingBottom: SAFE.bottom,
            display: "flex",
            flexDirection: "column",
            gap: 48,
          }}
        >
          <Lockup onDark />
          <div style={{ flex: 1 }} />
          <FadeIn>
            <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
              <span
                style={{
                  color: CHALK,
                  fontFamily: DISPLAY_FONT,
                  fontWeight: 600,
                  fontSize: 84,
                  lineHeight: 1,
                  letterSpacing: "-0.055em",
                }}
              >
                {props.outro.lead}
              </span>
              {props.outro.text ? (
                <span style={{ color: STONE_ON_DARK, fontSize: 34, fontWeight: 500, lineHeight: 1.35 }}>{props.outro.text}</span>
              ) : null}
              {props.outro.url ? (
                <span
                  style={{
                    color: INK,
                    alignSelf: "flex-start",
                    background: ORANGE,
                    padding: "12px 22px",
                    fontFamily: DISPLAY_FONT,
                    fontWeight: 600,
                    fontSize: 40,
                    letterSpacing: "-0.03em",
                  }}
                >
                  {props.outro.url}
                </span>
              ) : null}
            </div>
          </FadeIn>
          <div style={{ flex: 1 }} />
          {props.source ? (
            <span style={{ color: STONE_ON_DARK, fontSize: 24, fontWeight: 500, lineHeight: 1.4 }}>{props.source}</span>
          ) : null}
        </AbsoluteFill>
      </Sequence>

      {caption ? (
        <AbsoluteFill style={{ justifyContent: "flex-end", paddingLeft: SAFE.left, paddingRight: SAFE.right, paddingBottom: SAFE.bottom }}>
          <span
            style={{
              color: CHALK,
              alignSelf: "flex-start",
              background: INK,
              padding: "14px 22px",
              fontFamily: DISPLAY_FONT,
              fontWeight: 600,
              fontSize: 54,
              lineHeight: 1.12,
              letterSpacing: "-0.035em",
              boxShadow: `8px 8px 0 ${ORANGE}`,
            }}
          >
            {caption.text}
          </span>
        </AbsoluteFill>
      ) : null}

      {props.tag && frame < hookFrames ? (
        <AbsoluteFill style={{ justifyContent: "flex-end", paddingLeft: SAFE.left, paddingBottom: SAFE.bottom }}>
          <span
            style={{
              color: STONE,
              fontWeight: 700,
              fontSize: 24,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            {props.tag}
          </span>
        </AbsoluteFill>
      ) : null}
    </AbsoluteFill>
  );
};
