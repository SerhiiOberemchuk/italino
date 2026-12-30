"use client";

import { getImageProps } from "next/image";
import Lightbox, { type Labels } from "yet-another-react-lightbox";
import Counter from "yet-another-react-lightbox/plugins/counter";
import Zoom from "yet-another-react-lightbox/plugins/zoom";
import "yet-another-react-lightbox/styles.css";
import "yet-another-react-lightbox/plugins/counter.css";
import styles from "./product-gallery.module.css";

type Photo = { src: string; alt: string };

/** Zoom сам добирає джерело за розміром екрана, щільністю пікселів і збільшенням. */
export function viewerSlide({ src, alt }: Photo, ratio = 1) {
  const { props } = getImageProps({ src, alt, fill: true, sizes: "100vw", quality: 85 });
  const srcSet = props.srcSet?.split(", ").flatMap((entry) => {
    const match = /^(.+) (\d+)w$/.exec(entry);
    if (!match) return [];
    const width = Number(match[2]);
    return [{ src: match[1], width, height: Math.round(width / ratio) }];
  });
  return { src: props.src, alt, srcSet };
}

type Props = {
  ratios: Map<string, number>;
  slides: Photo[];
  index: number;
  labels: Labels;
  onIndex: (index: number) => void;
  close: () => void;
};

export default function ProductViewer({ ratios, slides, index, labels, onIndex, close }: Props) {
  const single = slides.length < 2;
  return (
    <Lightbox
      open
      close={close}
      index={index}
      slides={slides.map((slide) => viewerSlide(slide, ratios.get(slide.src)))}
      on={{ view: ({ index: next }) => onIndex(next) }}
      plugins={[Zoom, Counter]}
      carousel={{ finite: single, preload: 1 }}
      controller={{ closeOnBackdropClick: true, closeOnPullDown: true }}
      labels={labels}
      counter={{ separator: "з" }}
      className={styles.viewer}
      render={single ? { buttonPrev: () => null, buttonNext: () => null } : {}}
    />
  );
}
