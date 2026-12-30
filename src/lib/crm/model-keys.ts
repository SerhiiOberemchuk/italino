import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { crmGet, CrmError } from "./client";
import { modelTag } from "./revalidate-tags";
import type { CrmModelList } from "./types";

// Ці підказки керують тільки порядком запитів. Навіть після зміни типу
// адреси остаточне рішення завжди приймаємо за даними тегованого кешу CRM.
const hints = new Map<string, "model" | "sku">();

export function rememberKey(key: string, type: "model" | "sku") {
  hints.delete(key);
  if (hints.size >= 4096) hints.delete(hints.keys().next().value!);
  hints.set(key, type);
}

export function keyHint(key: string) {
  return hints.get(key);
}

/** У /models ключем є productGroupId або ID окремого товару.
 * Лише точний порожній результат виключає відразу обидва варіанти.
 * Не фільтруємо за ціною або залишками на складі. */
export async function hasStoreModelKey(key: string) {
  "use cache: remote";
  const { data, pagination } = await crmGet<CrmModelList>("models", {
    keys: key, status: "active", storefrontVisibility: "visible", page: 1, perPage: 1,
  });
  if (!Array.isArray(data) || pagination?.page !== 1 || pagination.total !== data.length
    || data.length > 1 || (data.length === 1 && data[0].key !== key)) {
    throw new CrmError("INVALID_MODEL_LOOKUP");
  }
  cacheTag("product-all", modelTag(key));
  cacheLife("minutes");
  return data.length !== 0;
}
