import { getProductVariants, getStandaloneById, getStoreProductBySku } from "@/lib/crm/catalog";
import { hasStoreModelKey, keyHint, rememberKey } from "@/lib/crm/model-keys";
import { validSku } from "@/lib/crm/products";
import { allowRequest } from "@/lib/rate-limit";

function settled<T>(request: Promise<T>) {
  return request.then((value) => ({ value }), (error: unknown) => ({ error }));
}

function startSku(key: string) {
  return settled(getStoreProductBySku(key));
}

async function fallback(key: string, lookup = startSku(key), checkId = true) {
  if (checkId) {
    const standalone = await getStandaloneById(key);
    if (standalone.length) return { variants: standalone, skuPage: false };
  }
  const result = await lookup;
  if ("error" in result) throw result.error;
  return result.value ? { variants: [result.value], skuPage: true } : null;
}

/** Пріоритет старих URL зберігається навіть при збігу ключів різних товарів. */
export async function resolveStoreProduct(key: string) {
  if (!key.trim() || key.length > 120 || key === "." || key === "..") return null;
  const variants = await getProductVariants(key);
  if (variants.length) return { variants, skuPage: false };

  // Лише для ключа без групи. Збій резервного SKU не заважає відкрити товар за id.
  return fallback(key);
}

/** Відома модель і швидке додавання залишаються на шляху з одним GET.
 * Для прямих переходів без підказки обмежуємо додаткові читання за хвилину.
 * При збої перевірки ключа повертаємося до звичайного порядку пошуку. */
export async function resolveProductPage(key: string) {
  const hint = keyHint(key);
  if (hint === "model" || !validSku(key) ||
    (!hint && !allowRequest("product:parallel", 12))) return resolveStoreProduct(key);

  const sku = startSku(key);
  const present = hasStoreModelKey(key).catch(() => null);
  if (hint === "sku" && await present === false) return fallback(key, sku, false);
  const variants = await getProductVariants(key);
  if (variants.length) {
    rememberKey(key, "model");
    return { variants, skuPage: false };
  }
  return fallback(key, sku, await present !== false);
}
