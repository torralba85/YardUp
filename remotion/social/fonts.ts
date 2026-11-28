import { loadFont as loadManrope } from "@remotion/google-fonts/Manrope";
import { loadFont as loadSpaceGrotesk } from "@remotion/google-fonts/SpaceGrotesk";

// A LOT MORE uses two families only: Space Grotesk for display, Manrope for body.
const display = loadSpaceGrotesk("normal", { weights: ["500", "600", "700"], subsets: ["latin"] });
const body = loadManrope("normal", { weights: ["400", "500", "600", "700", "800"], subsets: ["latin"] });

export const DISPLAY_FONT = `${display.fontFamily}, sans-serif`;
export const BODY_FONT = `${body.fontFamily}, sans-serif`;
