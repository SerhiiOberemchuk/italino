import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { crmGet, CrmError } from "./client";
import { articleTags, modelTag, skuTag } from "./revalidate-tags";
import type { CrmProduct, CrmProductDetail, CrmProductList } from "./types";

const PER_PAGE = 100;
const MAX_VARIANT_PAGES = 3;
function storeFilter() {
  return { status: "active", storefrontVisibility: "visible" };
}

async function fetchProductVariants(key: string): Promise<CrmProduct[]> {
  const query = {
    ...storeFilter(),
    productGroupId: key,
    perPage: PER_PAGE,
    page: 1,
  };
  const first = await crmGet<CrmProductList>("products", query);
  if (!Array.isArray(first?.data)) throw new CrmError("INVALID_PRODUCT_LIST");
  const exact = first.data.filter((product) => product.productGroupId === key);
  if (exact.length) {
    const totalPages = Math.min(
      MAX_VARIANT_PAGES,
      Math.ceil(first.pagination.total / Math.max(1, first.pagination.perPage)),
    );
    if (totalPages <= 1) return exact;
    const rest = await Promise.all(
      Array.from({ length: totalPages - 1 }, (_, index) => crmGet<CrmProductList>("products", {
        ...query,
        page: index + 2,
      })),
    );
    return [first, ...rest].flatMap((page) => page.data)
      .filter((product) => product.productGroupId === key);
  }

  return [];
}

async function fetchStandalone(key: string): Promise<CrmProduct[]> {
  if (!/^[a-z0-9_-]+$/i.test(key)) return [];
  try {
    const result = await crmGet<CrmProductDetail>(`products/${key}`);
    const product = result?.data;
    return product
      && product.id === key
      && !product.productGroupId
      && product.status === "active"
      && product.storefrontVisible !== false
      ? [product]
      : [];
  } catch (error) {
    if (error instanceof CrmError && error.status === 404) return [];
    throw error;
  }
}

export function validSku(sku: string): boolean {
  return sku !== "." && sku !== ".." && /^[a-z0-9._-]{1,120}$/i.test(sku);
}

async function fetchProductBySku(sku: string): Promise<CrmProduct | null> {
  if (!validSku(sku)) return null;
  try {
    const result = await crmGet<CrmProductDetail>(`products/sku/${sku}`);
    const product = result?.data;
    return product
      && product.sku === sku
      && product.status === "active"
      && product.storefrontVisible !== false
      ? product
      : null;
  } catch (error) {
    if (error instanceof CrmError && error.status === 404) return null;
    throw error;
  }
}

export async function getStoreProductBySku(sku: string): Promise<CrmProduct | null> {
  "use cache: remote";
  const product = await fetchProductBySku(sku);
  if (product) cacheLife("days");
  else cacheLife("minutes");
  cacheTag("product-all", skuTag(sku), product ? modelTag(product.productGroupId ?? product.id) : "products");
  if (product) cacheTag(...articleTags([product]));
  return product;
}

export async function getLiveProductBySku(sku: string): Promise<CrmProduct | null> {
  return fetchProductBySku(sku);
}

/** Точна вибірка моделі. Без переліку всіх ключів перед кожним читанням. */
export async function getProductVariants(key: string): Promise<CrmProduct[]> {
  "use cache: remote";
  if (!key.trim() || key.length > 120 || key === "." || key === "..") {
    cacheLife("minutes");
    return [];
  }
  const variants = await fetchProductVariants(key);
  if (variants.length) cacheLife("days");
  else cacheLife("minutes");
  cacheTag("product-all", modelTag(key));
  if (variants.length) cacheTag(...articleTags(variants));
  return variants;
}

/** Окремий товар із ключем за id, без групи. */
export async function getStandaloneById(key: string): Promise<CrmProduct[]> {
  "use cache: remote";
  const rows = await fetchStandalone(key);
  if (rows.length) cacheLife("days");
  else cacheLife("minutes");
  cacheTag("product-all", modelTag(key));
  if (rows.length) cacheTag(...articleTags(rows));
  return rows;
}

/** На оформленні потрібна актуальна вага, якої немає у /models?variants=true. */
export async function getLiveProductsBySkus(skus: readonly string[]): Promise<Map<string, CrmProduct>> {
  return readProductsBySku(skus, getLiveProductBySku);
}

export async function readProductsBySku(
  skus: readonly string[],
  load: (sku: string) => Promise<CrmProduct | null>,
): Promise<Map<string, CrmProduct>> {
  const unique = [...new Set(skus)];
  const products = new Map<string, CrmProduct>();
  // Не запускаємо наступну порцію, якщо в попередній була помилка CRM.
  for (let offset = 0; offset < unique.length; offset += 6) {
    const rows = await Promise.all(unique.slice(offset, offset + 6).map(load));
    for (const product of rows) if (product?.sku) products.set(product.sku, product);
  }
  return products;
}
