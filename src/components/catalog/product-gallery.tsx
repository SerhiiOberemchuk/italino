"use client";

import Image from "next/image";
import { lazy, Suspense, ViewTransition, useEffect, useRef, useState, useSyncExternalStore, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useParams } from "next/navigation";
import { clearProductPreview, getProductPreview, getServerProductPreview, subscribeProductPreview } from "@/components/catalog/product-transition-preview";
import { productTransitionName } from "@/lib/catalog/transition-name";
import type { Labels } from "yet-another-react-lightbox";
import { Skeleton } from "@/components/ui/skeleton";
import { useVariantSelection } from "@/components/catalog/variant-selection";
import { galleryFor } from "@/lib/catalog/variants";
import styles from "./product-gallery.module.css";

const STAGE_SIZES = "(min-width: 1024px) 50vw, 100vw";
const ProductViewer = lazy(() => import("./product-gallery-viewer"));
const ProductCarousel = lazy(() => import("./product-carousel"));
/** Вказівник зсунувся далі — це був свайп каруселі, а не клік по фото. */
const CLICK_SLOP_PX = 8;

const LABELS: Labels = {
  Previous: "Попереднє фото",
  Next: "Наступне фото",
  Close: "Закрити перегляд",
  Lightbox: "Перегляд фото товару",
  Carousel: "карусель",
  Slide: "фото",
  "Photo gallery": "Фото товару",
  "{index} of {total}": "{index} з {total}",
  "Zoom in": "Збільшити",
  "Zoom out": "Зменшити",
};

/**
 * Галерея обраного артикула: карусель на сторінці й повноекранний перегляд
 * із зумом (yet-another-react-lightbox). Обидві ділять один індекс, тож
 * перегляд відкривається на тому фото, яке видно, і повертає на те, де закрили.
 * Фото залежить від вибору в BuyBox через спільний `VariantSelectionProvider`.
 */
export function ProductGallery() {
  const { variants, selected } = useVariantSelection();
  const params = useParams<{ slug?: string; sku?: string }>();
  const transitionKey = params.slug ?? params.sku;
  useEffect(() => {
    if (transitionKey) clearProductPreview(transitionKey);
  }, [transitionKey]);
  const images = galleryFor(variants, selected);
  const [index, setIndex] = useState(0);
  const [viewerRatios, setViewerRatios] = useState<Map<string, number> | null>(null);
  const imageRatios = useRef(new Map<string, number>());
  const pointerStart = useRef<{ x: number; y: number } | null>(null);

  // Новий варіант — нова галерея; попередній індекс міг вказувати за її межі.
  // Скидаємо синхронно під час рендеру (без ефекту), як радять React docs для
  // «adjusting state when a prop changes».
  const [trackedVariantId, setTrackedVariantId] = useState(selected.id);
  if (trackedVariantId !== selected.id) {
    setTrackedVariantId(selected.id);
    setIndex(0);
    setViewerRatios(null);
  }

  if (!images.length) return null;

  const current = Math.min(index, images.length - 1);
  const single = images.length < 2;
  const alt = (position: number) => `${selected.name}${position ? ` — фото ${position + 1}` : ""}`;
  const slides = images.map((src, position) => ({ src, alt: alt(position) }));

  function rememberRatio(src: string, image: HTMLImageElement) {
    if (image.naturalWidth && image.naturalHeight) imageRatios.current.set(src, image.naturalWidth / image.naturalHeight);
  }

  function rememberPointer(event: ReactPointerEvent) {
    pointerStart.current = { x: event.clientX, y: event.clientY };
  }

  function openViewer(event: ReactMouseEvent) {
    const start = pointerStart.current;
    pointerStart.current = null;
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > CLICK_SLOP_PX) return;
    setViewerRatios(new Map(imageRatios.current));
  }

  const openPoster = (
    <button type="button" className={styles.open} aria-label={`Відкрити на весь екран: ${alt(current)}`}
      onPointerDown={rememberPointer} onClick={openViewer} />
  );

  return (
    <div className={styles.gallery}>
      <ViewTransition name={transitionKey ? productTransitionName(transitionKey) : undefined} share="product-morph" default="none">
      <div className={styles.stage}>
        {/* Постер: поточне фото вже в HTML, до гідрації й вимірювання каруселі. Альт — у слайдів. */}
        <Image
          src={images[current]}
          alt={single ? alt(current) : ""}
          aria-hidden={!single || undefined}
          fill
          sizes={STAGE_SIZES}
          className={styles.image}
          loading="eager"
          fetchPriority="high"
          onLoad={(event) => rememberRatio(images[current], event.currentTarget)}
        />
        {single ? openPoster : (
          <Suspense fallback={openPoster}>
            <ProductCarousel slides={slides} index={current} labels={LABELS} sizes={STAGE_SIZES}
              onIndex={setIndex} onPointerDown={rememberPointer} open={openViewer} />
          </Suspense>
        )}
      </div>
      </ViewTransition>

      {single ? null : (
        <div className={styles.thumbs} role="group" aria-label="Мініатюри фото">
          {images.map((src, position) => (
            <button
              type="button"
              key={`${src}-${position}`}
              className={position === current ? `${styles.thumb} ${styles.thumbActive}` : styles.thumb}
              aria-label={`Фото ${position + 1} з ${images.length}`}
              aria-current={position === current}
              onClick={() => setIndex(position)}
            >
              <Image src={src} alt="" fill sizes="72px" onLoad={(event) => rememberRatio(src, event.currentTarget)} />
            </button>
          ))}
        </div>
      )}

      {viewerRatios && (
        <Suspense fallback={<span className="sr-only" role="status">Відкриваємо фото…</span>}>
          <ProductViewer
            ratios={viewerRatios}
            slides={slides}
            index={current}
            labels={LABELS}
            onIndex={setIndex}
            close={() => setViewerRatios(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Скелетон галереї: головне фото є завжди, мініатюри — не в кожної моделі. */
export function ProductGallerySkeleton() {
  const preview = useSyncExternalStore(subscribeProductPreview, getProductPreview, getServerProductPreview);
  const image = preview?.image ?? null;
  const key = preview?.key;
  return (
    <div className={styles.gallery} aria-hidden="true">
      <ViewTransition name={image && key ? productTransitionName(key) : undefined} share="product-morph" default="none">
        <div className={styles.stage}>
          {image ? <Image src={image} alt="" fill sizes={STAGE_SIZES} className={styles.image} /> : <Skeleton variant="block" className={styles.skeleton} />}
        </div>
      </ViewTransition>
    </div>
  );
}
