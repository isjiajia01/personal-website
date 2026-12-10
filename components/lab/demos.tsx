import type { ComponentType } from "react";
import { DitherDemo } from "./dither-demo";
import { ToastDemo } from "./toast-demo";
import { EmbedDemo } from "./embed-demo";
import { BookshelfDemo } from "./bookshelf-demo";
import { AsciiSkyDemo } from "./ascii-sky-demo";
import { LivingAsciiDemo } from "./living-ascii-demo";

const embed = (src: string, title: string, poster?: React.ReactNode) =>
  function Embedded({ paused, near }: LabDemoProps) {
    return <EmbedDemo src={src} title={title} tile={paused !== undefined} paused={paused} near={near} poster={poster} />;
  };

// Still card for the Wrapped study tile, in its own palette, until the live page plays.
const wrappedPoster = (
  <div className="flex h-full w-full flex-col justify-between bg-[#141414] p-4 text-[#9d8cff]">
    <span className="font-mono text-[10px] uppercase tracking-widest opacity-70">Design study</span>
    <span className="text-[clamp(1.5rem,6vw,2.75rem)] font-black leading-[0.9] tracking-tight">
      Wrapped
      <br />
      <span className="text-[#c9f27a]">’26</span>
    </span>
  </div>
);

// paused is undefined on a detail page (always live, interactive). In a collage tile it is a
// boolean: true while the tile is not in play. near says the tile is close to the screen, so a
// demo that is costly to start can mount then and sit on a still frame until it plays.
export type LabDemoProps = { paused?: boolean; near?: boolean };

export const labDemos: Record<string, ComponentType<LabDemoProps>> = {
  "living-ascii": LivingAsciiDemo,
  "ascii-sky": AsciiSkyDemo,
  bookshelf: BookshelfDemo,
  "dither-clouds": DitherDemo,
  "ascii-ocean": embed("/lab-embed/ascii-ocean.html", "ASCII ocean"),
  "painterly-sky": embed("/lab-embed/painterly-sky.html", "Painterly sky"),
  "stacked-toasts": ToastDemo,
  "wrapped-study": embed("https://wrapped.dhaiwat.com/", "Wrapped ’26 study", wrappedPoster),
  "dot-matrix": embed("/lab-embed/canopy/index.html", "Dot-matrix film"),
};
