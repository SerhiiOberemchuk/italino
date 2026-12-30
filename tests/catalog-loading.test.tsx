import { act, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CatalogResultsFrame } from "@/app/catalog/results-boundary";
import { CatalogResultsSkeleton } from "@/app/catalog/catalog-skeletons";
import { viewerSlide } from "@/components/catalog/product-gallery-viewer";

const catalog = vi.hoisted(() => ({ isPending: true }));
vi.mock("@/app/catalog/catalog-context", () => ({ useCatalog: () => catalog }));
vi.mock("@/app/catalog/catalog-hero", () => ({ CatalogHeroFrame: () => null }));
vi.mock("next/image", () => ({
  getImageProps: () => ({ props: {
    src: "/image?w=3840", srcSet: "/image?w=640 640w, /image?w=1080 1080w, /image?w=3840 3840w",
  } }),
}));

it("mounts a smaller loading grid only on a slow transition", () => {
  vi.useFakeTimers();
  try {
    const frame = () => <CatalogResultsFrame skeleton={<CatalogResultsSkeleton />}>Каталог</CatalogResultsFrame>;
    const view = render(frame());
    act(() => { vi.advanceTimersByTime(239); });
    expect(view.container.querySelector("[data-skeleton]")).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    expect(screen.getByText("Завантажуємо товари…")).toBeTruthy();
    expect(view.container.querySelectorAll("[data-skeleton]").length).toBeLessThan(80);
    catalog.isPending = false;
    view.rerender(frame());
    expect(view.container.querySelector("[data-skeleton]")).toBeNull();
  } finally {
    catalog.isPending = true;
    vi.useRealTimers();
  }
});

it("retains mobile widths, aspect ratio and a high-resolution source for zoom", () => {
  const photo = viewerSlide({ src: "/photo.jpg", alt: "Фото" }, 2);
  expect(photo.srcSet).toEqual([
    { src: "/image?w=640", width: 640, height: 320 },
    { src: "/image?w=1080", width: 1080, height: 540 },
    { src: "/image?w=3840", width: 3840, height: 1920 },
  ]);
});
