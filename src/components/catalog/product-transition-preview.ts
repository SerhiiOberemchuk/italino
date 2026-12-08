"use client";

// Тимчасова копія лише останньої натиснутої картки, без запису персональних даних.
type Preview = { key: string; image: string };
let preview: Preview | null = null;
const listeners = new Set<() => void>();

export function rememberProductPreview(key: string, image: string | null) {
  preview = image ? { key, image } : null;
  listeners.forEach((listener) => listener());
}
export function clearProductPreview(key: string) {
  if (preview?.key === key) {
    preview = null;
    listeners.forEach((listener) => listener());
  }
}
export function getProductPreview() { return preview; }
export function subscribeProductPreview(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
export function getServerProductPreview() { return null; }
