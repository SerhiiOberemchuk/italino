import type { CartItem } from "@/lib/cart-item";

export function lineKopecks(item: CartItem) {
  return Math.round(item.price * 100) * item.quantity;
}

/** Так само, як на сервері, порівнюємо з порогом суму цілих копійок. */
export function merchandiseTotal(items: CartItem[]) {
  return items.reduce((sum, item) => sum + lineKopecks(item), 0) / 100;
}

/**
 * Стор створює нові об'єкти для редагованих рядків. Посилання на рядок лишається тим самим,
 * лише поки його не редагували, зокрема не видаляли й не додавали наново.
 */
export function reconcileLines(snapshot: CartItem[], current: CartItem[], verified: CartItem[]) {
  const submitted = new Set(snapshot);
  const bySku = new Map(verified.map((item) => [item.sku, item]));
  let changed = false;
  const items = current.flatMap((item) => {
    if (!submitted.has(item)) return [item];
    const next = bySku.get(item.sku);
    if (!next || next.price !== item.price || next.currency !== item.currency
      || next.quantity !== item.quantity || (next.maxQuantity ?? null) !== (item.maxQuantity ?? null)) {
      changed = true;
    }
    return next ? [next] : [];
  });
  return { items, changed };
}

/** До замовлення входять лише кількості, які були на момент відправлення форми. */
export function remainingLines(snapshot: CartItem[], current: CartItem[]) {
  const ordered = new Map(snapshot.map((item) => [item.sku, item]));
  return current.flatMap((item) => {
    const original = ordered.get(item.sku);
    if (!original || original.productId !== item.productId) return [item];
    if (original === item) return [];
    if (item.quantity > original.quantity) return [{ ...item, quantity: item.quantity - original.quantity }];
    return [item];
  });
}
