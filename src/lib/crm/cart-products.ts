import "server-only";
import { crmGet, CrmError } from "./client";
import { getStoreProductBySku, readProductsBySku, validSku } from "./products";
import type { CrmProduct } from "./types";

export type CartLookup = { sku: string; href?: unknown; weight?: unknown };
type CartProduct = Pick<CrmProduct, "id" | "sku" | "productGroupId" | "status" | "images" | "name"
  | "color" | "size" | "price" | "currency" | "availability" | "availableQuantity" | "stock" | "weight">;
type ModelVariant = Omit<CartProduct, "price" | "currency" | "weight"> &
  Pick<CrmProduct, "prices" | "storefrontVisible">;
type Result = { data: { key: string; variants?: ModelVariant[] }[] };

function modelHint(href: unknown) {
  return typeof href === "string" ? /^\/product\/([a-z0-9._-]{1,120})(?:\?|$)/i.exec(href)?.[1] : undefined;
}

// /models не повертає вагу. Локальний знімок придатний лише для оцінки.
// На оформленні getLiveProductsBySkus повторно читає вагу без даних клієнта.
function estimatedWeight(value: unknown): CrmProduct["weight"] {
  const hint = value as Partial<NonNullable<CrmProduct["weight"]>> | null;
  if (!hint || typeof hint.value !== "number" || !Number.isFinite(hint.value) || hint.value <= 0) return null;
  if (hint.unit !== null && !["g", "kg", "lb", "oz"].includes(hint.unit ?? "")) return null;
  return { value: hint.value, unit: hint.unit ?? null };
}

export async function getCartProducts(lines: readonly CartLookup[]): Promise<Map<string, CartProduct>> {
  const products = new Map<string, CartProduct>();
  const bySku = new Map(lines.filter(({ sku }) => validSku(sku)).map((row) => [row.sku, row]));
  const keys = new Set<string>();
  if (bySku.size > 1) {
    for (const row of bySku.values()) {
      const key = modelHint(row.href);
      if (key) keys.add(key);
    }
  }

  // Короткі порції також обмежують довжину URL і розмір відповіді для одягу.
  const groups = [...keys];
  for (let i = 0; i < groups.length;) {
    const chunk: string[] = [];
    let length = 0;
    while (i < groups.length && chunk.length < 25 && length + groups[i].length < 1500) {
      length += groups[i].length + 3;
      chunk.push(groups[i++]);
    }
    const result = await crmGet<Result>("models", {
      keys: chunk.join(","), variants: true, status: "active", storefrontVisibility: "visible",
      page: 1, perPage: chunk.length,
    });
    if (!Array.isArray(result?.data)) throw new CrmError("INVALID_MODEL_LIST");
    for (const model of result.data) {
      if (!chunk.includes(model.key) || !Array.isArray(model.variants)) continue;
      for (const variant of model.variants) {
        const row = variant.sku && bySku.get(variant.sku);
        if (!row || modelHint(row.href) !== model.key || variant.status !== "active"
          || variant.storefrontVisible === false || !Array.isArray(variant.images)
          || !Array.isArray(variant.prices) || !("availableQuantity" in variant)
          || typeof variant.id !== "string" || typeof variant.name !== "string"
          || typeof variant.availability !== "string") continue;
        const price = variant.prices.find((entry) => entry.currency === "UAH");
        if (!price || !Number.isFinite(price.price)) continue;
        products.set(row.sku, { ...variant, price: price.price, currency: price.currency,
          weight: estimatedWeight(row.weight) });
      }
    }
  }
  // Старий кошик без href, перенесена модель чи SKU без ціни — звірити точно.
  const missing = [...bySku.keys()].filter((sku) => !products.has(sku));
  for (const [sku, product] of await readProductsBySku(missing, getStoreProductBySku)) {
    products.set(sku, product);
  }
  return products;
}
