import type { StoreVariant } from "./store-variant";
import { formatRestockDate } from "@/lib/format";
import { sortSizes } from "@/lib/catalog/product-cards";

/**
 * Варіанти моделі (головне правило пояснює `ProductCard`: CRM віддає плоский
 * каталог, один рядок = один артикул «колір × розмір»). Тут — чисті
 * функції для сторінки товару: які осі вибору показати, який рядок обрати,
 * яку галерею й ціну малювати. Жодного React — усе легко перевірити окремо.
 */

const UNAVAILABLE_STATUSES = ["out_of_stock", "discontinued"];

/** Скільки одиниць лишилось, щоб показати «Залишилось N шт.». */
export const LOW_STOCK_THRESHOLD = 5;

/**
 * Скільки одиниць можна продати: `availableQuantity` (залишок мінус резерв,
 * не менше 0); для старішої CRM без цього поля — `stock`; null — облік не ведеться.
 */
export function sellableQuantity(product: Pick<StoreVariant, "stock" | "availableQuantity">): number | null {
  if (typeof product.availableQuantity === "number") return Math.max(0, product.availableQuantity);
  if (typeof product.stock === "number") return Math.max(0, product.stock);
  return null;
}

/** Той самий критерій «можна додати в кошик», що й у BuyBox. */
export function isPurchasable(product: StoreVariant): boolean {
  return Boolean(
    product.sku
    && product.price !== null
    && sellableLeft(product)
    && !UNAVAILABLE_STATUSES.includes(product.availability),
  );
}

function sellableLeft(product: StoreVariant): boolean {
  const sellable = sellableQuantity(product);
  return sellable === null || sellable > 0;
}

/** Підпис наявності на сторінці товару. */
export function availabilityLabel(product: StoreVariant): string {
  if (!isPurchasable(product)) {
    return product.expectedRestockDate
      ? `Немає в наявності · очікується ${formatRestockDate(product.expectedRestockDate)}`
      : "Немає в наявності";
  }
  if (product.availability === "preorder") return "Передзамовлення";
  if (product.availability === "on_order") return "Під замовлення";
  const sellable = sellableQuantity(product);
  if (sellable !== null && sellable <= LOW_STOCK_THRESHOLD) return `Залишилось ${sellable} шт.`;
  return "В наявності";
}

export type VariantAxes = {
  colors: { name: string; imageUrl: string | null; available: boolean }[];
  hasSizes: boolean;
};

/**
 * Осі вибору моделі: унікальні кольори (у порядку появи в CRM) і чи взагалі
 * є розмір. `available` кольору — чи є в ньому хоч один придатний до купівлі
 * артикул (решта показуються тьмяними, але не заблокованими — фото й розміри
 * все одно варто побачити).
 */
export function variantAxes(variants: readonly StoreVariant[]): VariantAxes {
  const colors: VariantAxes["colors"] = [];
  const seen = new Set<string>();

  for (const variant of variants) {
    const name = variant.color?.trim();
    if (!name || seen.has(name)) continue;
    seen.add(name);

    const sameColor = variants.filter((row) => row.color === variant.color);
    colors.push({
      name,
      imageUrl: variant.images[0]?.url ?? null,
      available: sameColor.some(isPurchasable),
    });
  }

  return { colors, hasSizes: variants.some((variant) => Boolean(variant.size)) };
}

/**
 * Розміри для обраного кольору, у порядку носіння (`sortSizes`).
 * `color: null` — колірної осі в моделі немає, беремо розміри з усіх рядків.
 * `sku` — артикул, який відповідає розміру (для не-придатних береться перший
 * знайдений — обрати його однаково не можна, а показати розмір потрібно).
 */
export function sizesForColor(
  variants: readonly StoreVariant[],
  color: string | null,
): { size: string; sku: string; available: boolean }[] {
  const bySize = new Map<string, StoreVariant[]>();

  for (const variant of variants) {
    if (!variant.size) continue;
    if (color !== null && variant.color !== color) continue;
    const rows = bySize.get(variant.size);
    if (rows) rows.push(variant);
    else bySize.set(variant.size, [variant]);
  }

  return sortSizes(bySize.keys()).map((size) => {
    const rows = bySize.get(size) as StoreVariant[];
    const purchasableRow = rows.find(isPurchasable);
    const chosen = purchasableRow ?? rows[0];
    return { size, sku: chosen.sku ?? "", available: Boolean(purchasableRow) };
  });
}

/**
 * Обирає артикул моделі за наміром покупця. Порядок правил:
 * 1. точний збіг `sku`;
 * 2. той самий колір + той самий розмір;
 * 3. перший ПРИДАТНИЙ до купівлі артикул того кольору;
 * 4. будь-який артикул того кольору;
 * 5. перший придатний артикул моделі;
 * 6. перший рядок узагалі.
 * Без колірної осі (`color` не передано або `null`) кроки 2–4 працюють на
 * всіх варіантах моделі — так само обирається розмір, коли кольору не існує.
 */
export function pickVariant(
  variants: readonly StoreVariant[],
  selection: { sku?: string | null; color?: string | null; size?: string | null },
): StoreVariant {
  if (selection.sku) {
    const bySku = variants.find((variant) => variant.sku === selection.sku);
    if (bySku) return bySku;
  }

  const hasColor = selection.color !== undefined && selection.color !== null;
  const scoped = hasColor ? variants.filter((variant) => variant.color === selection.color) : variants;

  if (selection.size) {
    const exact = scoped.find((variant) => variant.size === selection.size);
    if (exact) return exact;
  }

  if (hasColor) {
    const purchasableInColor = scoped.find(isPurchasable);
    if (purchasableInColor) return purchasableInColor;
    if (scoped.length) return scoped[0];
  }

  return variants.find(isPurchasable) ?? variants[0];
}

/**
 * Галерея для обраного артикула: власні фото → фото іншого розміру того
 * самого кольору → об'єднання фото всіх варіантів (щоб картка не лишилась
 * зовсім без фото через прогалину в даних постачальника).
 */
export function galleryFor(variants: readonly StoreVariant[], selected: StoreVariant): string[] {
  const own = selected.images.map((image) => image.url);
  if (own.length) return own;

  if (selected.color) {
    const sibling = variants.find((variant) => variant.color === selected.color && variant.images.length > 0);
    if (sibling) return sibling.images.map((image) => image.url);
  }

  return [...new Set(variants.flatMap((variant) => variant.images.map((image) => image.url)))];
}
