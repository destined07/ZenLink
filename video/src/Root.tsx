import React from "react";
import { AbsoluteFill, Audio, Composition, Sequence, staticFile } from "remotion";
import { FPS, H, W, C } from "./theme";
import { GlobalChrome, TIMELINE, TOTAL_FRAMES } from "./components/GlobalChrome";
import { IntroScene } from "./scenes/IntroScene";
import { ValueScene } from "./scenes/ValueScene";
import { ProblemScene } from "./scenes/ProblemScene";
import { WorkspaceScene } from "./scenes/WorkspaceScene";
import { CardsScene } from "./scenes/CardsScene";
import { TypoScene } from "./scenes/TypoScene";
import { WorkflowScene } from "./scenes/WorkflowScene";
import { DarkShowcaseScene } from "./scenes/DarkShowcaseScene";
import { EcosystemScene } from "./scenes/EcosystemScene";
import { DifferentiatorScene } from "./scenes/DifferentiatorScene";
import { ProofScene } from "./scenes/ProofScene";
import { OutroScene } from "./scenes/OutroScene";

const SCENES: Record<string, React.FC> = {
  intro: IntroScene,
  value: ValueScene,
  problem: ProblemScene,
  workspace: WorkspaceScene,
  cards: CardsScene,
  type: TypoScene,
  workflow: WorkflowScene,
  "dark-showcase": DarkShowcaseScene,
  ecosystem: EcosystemScene,
  differentiator: DifferentiatorScene,
  proof: ProofScene,
  outro: OutroScene,
};

export const ZenLinkPromo: React.FC = () => {
  return (
    <AbsoluteFill style={{ background: C.dark }}>
      <Audio src={staticFile("music.wav")} volume={0.92} />
      {TIMELINE.map(([id, start, end]) => {
        const Scene = SCENES[id];
        const from = start + 1; // one-frame overlap keeps cuts from flashing the background
        return (
          <Sequence key={id} name={id} from={from} durationInFrames={end - from} premountFor={30}>
            <Scene />
          </Sequence>
        );
      })}
      <GlobalChrome />
    </AbsoluteFill>
  );
};

/** Root renders frame 0..TOTAL_FRAMES-1; the first frame belongs to the intro directly. */
export const ZenLinkRoot: React.FC = () => {
  return (
    <>
      <Composition id="ZenLinkPromo" component={ZenLinkPromo} durationInFrames={TOTAL_FRAMES} fps={FPS} width={W} height={H} />
    </>
  );
};
