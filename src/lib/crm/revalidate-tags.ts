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

type CrmEventScope = { keys: string[]; allModels: boolean };

/** Чи подія каталогу і які моделі вона називає; `allModels` — коли не називає або список обрізано. */
function crmEventScope(body: unknown): CrmEventScope | null {
  if (!body || typeof body !== "object") return null;
  const { event, data } = body as { event?: unknown; data?: Record<string, unknown> };
  if (typeof event !== "string" || !CATALOG_EVENTS.has(event)) return null;
  const keys = new Set<string>();
  if (typeof data?.modelKey === "string") keys.add(data.modelKey);
  if (Array.isArray(data?.modelKeys) && data.truncated !== true) {
    for (const key of data.modelKeys) if (typeof key === "string") keys.add(key);
  }
  return { keys: [...keys], allModels: keys.size === 0 };
}

export function tagsForCrmEvent(body: unknown): string[] {
  const scope = crmEventScope(body);
  if (!scope) return [];
  return ["catalog", "products", ...scope.keys.map((key) => `product-${key.slice(0, 180)}`)];
}

/**
 * Які сторінки товарів скинути за шляхом. Закешована сторінка товару не несе
 * тегів даних, які в неї вписано (перевірено 2026-12-08: після вебхука
 * головна й каталог перебудувались, а сторінка моделі лишилась зі старою
 * ціною), тож її скидаємо за адресою. Сторінки артикулів `/product/sku/…`
 * подія не називає (у ній немає артикулів), тож їх скидаємо всі; без названих
 * моделей — і всі сторінки моделей. Значення — аргументи `revalidatePath`.
 */
export function pathsForCrmEvent(body: unknown): Array<[string, "page"?]> {
  const scope = crmEventScope(body);
  if (!scope) return [];
  const models: Array<[string, "page"?]> = scope.allModels
    ? [["/product/[slug]", "page"]]
    : scope.keys.map((key) => [`/product/${encodeURIComponent(key)}`]);
  return [...models, ["/product/sku/[sku]", "page"]];
}
