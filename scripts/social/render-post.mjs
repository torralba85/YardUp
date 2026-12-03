#!/usr/bin/env node
// Renders one social post from its post.json into every channel size it asks for.
//
//   node scripts/social/render-post.mjs <path/to/post.json> [--out <dir>] [--only <slide-id>] [--no-reel]
//
// The post folder doubles as the bundle's public dir, so a reel's clips and voiceover can be
// named by file name. Output defaults to <post folder>/upload. See remotion/social/README.md.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { renderMedia, renderStill, selectComposition } from "@remotion/renderer";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FORMATS = ["portrait", "square", "landscape", "story"];

function parseArgs(argv) {
  const args = { post: null, out: null, only: null, reel: true };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--out") args.out = argv[++i];
    else if (arg === "--only") args.only = argv[++i];
    else if (arg === "--no-reel") args.reel = false;
    else if (!args.post) args.post = arg;
    else throw new Error(`Unexpected argument: ${arg}`);
  }
  if (!args.post) throw new Error("Usage: node scripts/social/render-post.mjs <post.json> [--out <dir>] [--only <slide-id>] [--no-reel]");
  return args;
}

function validate(post) {
  const problems = [];
  if (!post.slug) problems.push("slug is missing");
  if (!post.tag) problems.push("tag is missing");
  if (!post.source) problems.push("source is missing");
  const ids = new Set();
  for (const slide of post.slides ?? []) {
    if (!slide.id) problems.push("a slide has no id");
    if (ids.has(slide.id)) problems.push(`slide id ${slide.id} is used twice`);
    ids.add(slide.id);
    for (const format of slide.formats ?? ["portrait"]) {
      if (!FORMATS.includes(format)) problems.push(`slide ${slide.id}: unknown format ${format}`);
    }
  }
  if (problems.length) throw new Error(`post.json problems:\n- ${problems.join("\n- ")}`);
}

const args = parseArgs(process.argv.slice(2));
const postPath = resolve(args.post);
const postDir = dirname(postPath);
const post = JSON.parse(readFileSync(postPath, "utf8"));
validate(post);
const outDir = resolve(args.out ?? join(postDir, "upload"));
mkdirSync(outDir, { recursive: true });

console.log(`Bundling remotion/index.ts with public dir ${postDir}`);
const serveUrl = await bundle({ entryPoint: join(repoRoot, "remotion", "index.ts"), publicDir: postDir });

const slides = (post.slides ?? []).filter((slide) => !args.only || slide.id === args.only);
const written = [];
for (const [index, slide] of slides.entries()) {
  for (const format of slide.formats ?? ["portrait"]) {
    const inputProps = {
      slide,
      tag: post.tag,
      source: post.source,
      url: post.url ?? "lotfoundry.net",
      format,
      page: { index: (post.slides ?? []).indexOf(slide) + 1, total: (post.slides ?? []).length },
    };
    const id = `SocialSlide-${format}`;
    const composition = await selectComposition({ serveUrl, id, inputProps });
    const output = join(outDir, `${slide.id}-${format}.png`);
    await renderStill({ composition, serveUrl, output, inputProps, imageFormat: "png", overwrite: true });
    written.push(output);
    console.log(`  ${index + 1}/${slides.length} ${slide.id} ${format} -> ${output}`);
  }
}

if (post.reel && args.reel && !args.only) {
  for (const clip of post.reel.clips ?? []) {
    if (!/^https?:\/\//.test(clip.src) && !existsSync(join(postDir, clip.src))) throw new Error(`Reel clip not found: ${clip.src}`);
  }
  const composition = await selectComposition({ serveUrl, id: "SocialReel", inputProps: post.reel });
  const output = join(outDir, `${post.slug}-reel.mp4`);
  await renderMedia({ composition, serveUrl, codec: "h264", output, inputProps: post.reel, overwrite: true });
  written.push(output);
  console.log(`  reel -> ${output}`);
}

console.log(`Done: ${written.length} file(s) in ${outDir}`);
