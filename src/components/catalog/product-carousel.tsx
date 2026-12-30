"use client";

import Image from "next/image";
import type { MouseEventHandler, PointerEventHandler } from "react";
import Lightbox, { type Labels } from "yet-another-react-lightbox";
import Inline from "yet-another-react-lightbox/plugins/inline";
import "yet-another-react-lightbox/styles.css";
import styles from "./product-gallery.module.css";

type Props = {
  slides: { src: string; alt: string }[];
  index: number;
  labels: Labels;
  sizes: string;
  onIndex: (index: number) => void;
  onPointerDown: PointerEventHandler<HTMLButtonElement>;
  open: MouseEventHandler<HTMLButtonElement>;
};

export default function ProductCarousel({ slides, index, labels, sizes, onIndex, onPointerDown, open }: Props) {
  return (
    <Lightbox
      plugins={[Inline]}
      inline={{ className: styles.carousel }}
      slides={slides}
      index={index}
      on={{ view: ({ index: next }) => onIndex(next) }}
      carousel={{ padding: 0, spacing: 0, imageFit: "contain", preload: 1 }}
      labels={labels}
      render={{
        slide: ({ slide, offset }) => (
          <button type="button" className={styles.open} aria-label={`Відкрити на весь екран: ${slide.alt}`}
            onPointerDown={onPointerDown} onClick={open}>
            <Image src={slide.src} alt={slide.alt ?? ""} fill sizes={sizes} className={styles.image}
              loading={offset === 0 ? "eager" : "lazy"} draggable={false} />
          </button>
        ),
      }}
    />
  );
}
