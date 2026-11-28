# remotion/social

## Overview

The LotFoundry social render kit: A LOT MORE cards, carousel slides and reels rendered from one
`post.json` per post. Colours come from `design/tokens.json` through `lib/design-tokens`, and type is
Space Grotesk and Manrope through `@remotion/google-fonts`, so a token change reaches every post.

## Interface

- [`SocialSlide.tsx`](./SocialSlide.tsx): `SocialSlideView`, `Headline`, `ParcelMark`
- [`SocialReel.tsx`](./SocialReel.tsx): `SocialReel`, `reelMetadata`, `REEL_FPS`, `REEL_WIDTH`, `REEL_HEIGHT`
- [`formats.ts`](./formats.ts): `SOCIAL_FORMATS`, `SOCIAL_FORMAT_NAMES`, `formatScale`
- [`types.ts`](./types.ts): `SocialPost`, `SocialSlide`, `Block`, `SocialReelProps`
- [`fonts.ts`](./fonts.ts): `DISPLAY_FONT`, `BODY_FONT`
- [`examples.ts`](./examples.ts): Studio preview defaults only

Compositions registered in `remotion/Root.tsx`: `SocialSlide-portrait` (1080 x 1350), `SocialSlide-square`
(1080 x 1080), `SocialSlide-landscape` (1600 x 900, X), `SocialSlide-story` (1080 x 1920) and `SocialReel`
(1080 x 1920, 30 fps, length from its props).

## Rendering a post

```bash
node scripts/social/render-post.mjs <post folder>/post.json            # every slide in its sizes, plus the reel
node scripts/social/render-post.mjs <post folder>/post.json --only 01-cover
node scripts/social/render-post.mjs <post folder>/post.json --no-reel --out <dir>
npx remotion studio remotion/index.ts                                   # preview and tweak props in a browser
```

Output goes to `<post folder>/upload/<slide id>-<format>.png` and `<slug>-reel.mp4`. The post folder is the
bundle's public dir, so a reel names its clips and voiceover by file name.

## post.json

`slug`, `tag` (top-right label), `source` (footer line), optional `url` (defaults to lotfoundry.net),
`slides` and an optional `reel`. Each slide has an `id`, optional `formats` (default `["portrait"]`) and
`blocks`, drawn top to bottom:

| Block | Fields | Use |
|---|---|---|
| `eyebrow` | `runs` | Uppercase kicker; `strong` runs in ink |
| `headline` | `lines`, `size` xl/l/m | Display type; a `highlight` line gets the ink box with the orange offset |
| `stat` | `value`, `label` | The big number; moves to its own right-hand column on the X card |
| `body` | `runs`, `size` l/m | Supporting copy; `\n` breaks a line |
| `bars` | `rows`, `highlight` | Values drawn to scale; the highlighted row is orange |
| `figures` | `items` | A row of numbers with labels |
| `callout` | `lead`, `text` | Caveat or definition on the surface tone |
| `cta` | `lead`, `text`, `url` | Ink block with an orange URL chip |
| `spacer` | none | Pushes the blocks after it to the bottom |

A reel takes `hook` lines, optional `clips` (`src`, `seconds`, `trimStart`), `captions` (`start`, `end`,
`text` in seconds from the start), `audio`, and an `outro`. Text stays inside x 72-850 and y 230-1440 so
Instagram and TikTok controls don't cover it.

## Invariants

- Colours only from `COLOR` tokens. The design audit counts raw colour literals in `remotion/`.
- Orange is a fill (highlight shadow, CTA chip, bars), never text on chalk.
- Facts in a post.json are checked against their source on the day the post is drafted.

## Side Effects

None at import. `scripts/social/render-post.mjs` bundles `remotion/index.ts` and writes image and video files.

## Verification

`npx eslint remotion/social remotion/Root.tsx`, `npx tsc --noEmit`, `npm run design:check`, then render a
post and look at every output.
