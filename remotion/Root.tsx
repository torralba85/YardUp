import React from "react";
import { Composition, Still } from "remotion";
import { HeroLot } from "./HeroLot";
import { EXAMPLE_REEL, EXAMPLE_SLIDE } from "./social/examples";
import { SOCIAL_FORMATS, SOCIAL_FORMAT_NAMES } from "./social/formats";
import { REEL_FPS, REEL_HEIGHT, REEL_WIDTH, SocialReel, reelMetadata } from "./social/SocialReel";
import { SocialSlideView } from "./social/SocialSlide";
import { LotFoundryDemo } from "./demo/LotFoundryDemo";
import {
  DEMO_DURATION_IN_FRAMES,
  DEMO_FPS,
  DEMO_HEIGHT,
  DEMO_WIDTH,
} from "./demo/constants";
import { KickstarterCampaign } from "./kickstarter/KickstarterCampaign";
import {
  FPS,
  HEIGHT,
  TOTAL_DURATION_IN_FRAMES,
  WIDTH,
} from "./kickstarter/constants";

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="HeroLot"
        component={HeroLot}
        durationInFrames={180}
        fps={30}
        width={1920}
        height={1080}
      />
      <Composition
        id="LotFoundryDemo"
        component={LotFoundryDemo}
        durationInFrames={DEMO_DURATION_IN_FRAMES}
        fps={DEMO_FPS}
        width={DEMO_WIDTH}
        height={DEMO_HEIGHT}
      />
      <Composition
        id="LotFoundryKickstarter"
        component={KickstarterCampaign}
        durationInFrames={TOTAL_DURATION_IN_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
      />
      {SOCIAL_FORMAT_NAMES.map((format) => (
        <Still
          key={format}
          id={`SocialSlide-${format}`}
          component={SocialSlideView}
          width={SOCIAL_FORMATS[format].width}
          height={SOCIAL_FORMATS[format].height}
          defaultProps={{ ...EXAMPLE_SLIDE, format }}
        />
      ))}
      <Composition
        id="SocialReel"
        component={SocialReel}
        fps={REEL_FPS}
        width={REEL_WIDTH}
        height={REEL_HEIGHT}
        durationInFrames={1}
        defaultProps={EXAMPLE_REEL}
        calculateMetadata={reelMetadata}
      />
    </>
  );
};
