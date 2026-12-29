import { continueRender, delayRender, staticFile } from "remotion";

/** Loads the ZenLink brand fonts from public/fonts before the first frame paints. */
const handle = delayRender("Loading ZenLink fonts");
const faces = [
  new FontFace("Geist", `url(${staticFile("fonts/geist.woff2")}) format("woff2")`, {
    weight: "100 900",
    style: "normal",
  }),
  new FontFace("Geist Mono", `url(${staticFile("fonts/geist-mono.woff2")}) format("woff2")`, {
    weight: "100 900",
    style: "normal",
  }),
  new FontFace("Playfair Display", `url(${staticFile("fonts/playfair-italic.woff2")}) format("woff2")`, {
    weight: "400 900",
    style: "italic",
  }),
  new FontFace("Playfair Display", `url(${staticFile("fonts/playfair.woff2")}) format("woff2")`, {
    weight: "400 900",
    style: "normal",
  }),
];

Promise.all(
  faces.map((face) =>
    face.load().then((loaded) => (document.fonts as unknown as { add: (f: FontFace) => void }).add(loaded)),
  ),
)
  .then(() => continueRender(handle))
  .catch((error) => {
    console.error("font load failed", error);
    continueRender(handle);
  });
