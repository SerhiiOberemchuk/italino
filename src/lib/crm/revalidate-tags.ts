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
  "review.created",
  "review.updated",
  "review.deleted",
]);

/** Чи подія каталогу і які моделі вона називає. */
function crmEventScope(body: unknown): { keys: string[]; complete: boolean } | null {
  if (!body || typeof body !== "object") return null;
  const { event, data } = body as { event?: unknown; data?: Record<string, unknown> };
  if (typeof event !== "string" || !CATALOG_EVENTS.has(event)) return null;
  const keys = new Set<string>();
  if (typeof data?.modelKey === "string") keys.add(data.modelKey);
  if (Array.isArray(data?.modelKeys) && data.truncated !== true) {
    for (const key of data.modelKeys) if (typeof key === "string") keys.add(key);
  }
  return { keys: [...keys], complete: data?.truncated !== true && keys.size > 0 };
}

export function tagsForCrmEvent(body: unknown): string[] {
  const scope = crmEventScope(body);
  if (!scope) return [];
  return ["catalog", "products", ...(scope.complete ? scope.keys.map((key) => `product-${key.slice(0, 180)}`) : ["product-all"])];
}

