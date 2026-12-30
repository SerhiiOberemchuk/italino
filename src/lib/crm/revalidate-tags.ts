/**
 * Які теги кешу скидає подія вебхука CRM (рішення власника 2026-12-08: кеш
 * каталогу живе днями, свіжість дає вебхук). Подія каталогу скидає каталог і
 * товари (там ціни й наявність), а також сторінки названих моделей — ключ
 * моделі CRM той самий, що в адресі `/product/{key}`. Події, яких сайт не
 * кешує, нічого не скидають.
 */
const CATALOG_EVENTS = new Set([
  "product.created",
  "product.updated",
  "product.deleted",
  "catalog.changed",
]);

/** Чи подія каталогу і які моделі вона називає. */
function crmEventScope(body: unknown): { keys: string[]; complete: boolean } | null {
  if (!body || typeof body !== "object") return null;
  const { event, data } = body as { event?: unknown; data?: Record<string, unknown> };
  if (typeof event !== "string" || !CATALOG_EVENTS.has(event)) return null;
  const keys = new Set<string>();
  if (typeof data?.modelKey === "string" && data.modelKey.trim()) keys.add(data.modelKey);
  if (Array.isArray(data?.modelKeys) && data.truncated !== true) {
    for (const key of data.modelKeys) {
      if (typeof key !== "string" || !key.trim()) return { keys: [], complete: false };
      keys.add(key);
    }
  }
  return { keys: [...keys], complete: data?.truncated !== true && keys.size > 0 };
}

export function skuTag(sku: string): string {
  return `sku-${sku.slice(0, 120)}`;
}

export function modelTag(key: string): string {
  return `product-${key.slice(0, 180)}`;
}

// Зберігаємо зв'язок зі старою моделлю, навіть якщо CRM повідомить лише новий ключ.
// Для великих груп не перевищуємо межу Next у 128 тегів.
const LARGE_GROUP_TAG = "large-variant-groups";
function articleTag(id: string) {
  return `article-${id.slice(0, 160)}`;
}

export function articleTags(rows: readonly { id: string }[]) {
  return rows.length > 100 ? [LARGE_GROUP_TAG] : rows.map(({ id }) => articleTag(id));
}

export function tagsForCrmEvent(body: unknown): string[] {
  const scope = crmEventScope(body);
  if (!scope) return [];
  // Запаси й масові ціни не змінюють дерево категорій або логотипи.
  // Якщо поля не відомі, оновлюємо всі списки, але зберігаємо незалежні SKU.
  const { event, data } = body as { event: string; data?: { reason?: string; productId?: unknown } };
  const onlyProducts = scope.complete && event === "catalog.changed" && ["stock", "fulfillment_sync", "bulk_pricing"].includes(data?.reason ?? "");
  const tags = [...(onlyProducts ? [] : ["catalog"]), "products", ...(scope.complete ? scope.keys.map(modelTag) : ["product-all"])];
  if (scope.complete && (event === "product.updated" || event === "product.deleted")
    && typeof data?.productId === "string" && data.productId.trim()) {
    tags.push(articleTag(data.productId), LARGE_GROUP_TAG);
  }
  return tags;
}

