import "server-only";
import { validSku } from "./products";
import { rememberKey } from "./model-keys";
export { getLiveProductBySku, getLiveProductsBySkus, getProductVariants, getStandaloneById, getStoreProductBySku } from "./products";

import { cacheLife, cacheTag } from "next/cache";
import { CATALOG_PAGE_SIZE } from "@/lib/catalog/page-size";
import { modelCard, type CatalogCard } from "@/lib/catalog/product-cards";
import { crmGet, CrmError } from "./client";
import type {
  CrmBrandList,
  CrmCapabilities,
  CrmCategory,
  CrmCategoryList,
  CrmModelList,
  CrmPagination,
} from "./types";

/** Моделей в одному товарному sitemap-файлі (максимум CRM). */
export const SITEMAP_PAGE_SIZE = 100;
/** Максимум CRM для `keys`: обране читається одним запитом. */
export const MAX_MODEL_KEYS = 100;
/** Далі цієї сторінки не запитуємо: сміттєві `?page=` не мають плодити записи кешу. */
export const MAX_CATALOG_PAGE = 500;

function validPagination(pagination: CrmPagination | undefined, page: number): pagination is CrmPagination {
  return Number.isInteger(pagination?.page)
    && Number.isInteger(pagination?.perPage)
    && Number.isInteger(pagination?.total)
    && pagination!.page === page
    && pagination!.perPage >= 1
    && pagination!.total >= 0;
}

/** Вітрина показує активні й видимі товари CRM. */
function storeFilter() {
  return {
    status: "active",
    storefrontVisibility: "visible",
  };
}

/** Полиці вітрини ще й без моделей без ціни: їх не купити. */
function shelfFilter() {
  return { ...storeFilter(), minPrice: 0 };
}

async function fetchModels(
  query: Record<string, string | number | undefined>,
  page: number,
): Promise<CrmModelList> {
  const result = await crmGet<CrmModelList>("models", { ...query, page });
  if (!Array.isArray(result?.data) || !validPagination(result.pagination, page)) {
    throw new CrmError("INVALID_MODEL_LIST");
  }
  for (const model of result.data) if (model.key) rememberKey(model.key, "model");
  return result;
}

export type CatalogSort = "newest" | "price_asc" | "price_desc";

export type CatalogQuery = {
  page: number;
  sort: CatalogSort;
  q: string;
  brandId: string;
  categoryId: string;
  onSale: boolean;
};

export type CatalogPage = {
  cards: CatalogCard[];
  page: number;
  pageCount: number;
  /** Моделей за фільтром. */
  modelCount: number;
};

/** Повний і однаково впорядкований запит — стабільний ключ кешу для однакових фільтрів. */
export function catalogQuery(input: Partial<CatalogQuery> = {}): CatalogQuery {
  const page = input.page ?? 1;
  return {
    page: Number.isInteger(page) && page >= 1 ? Math.min(page, MAX_CATALOG_PAGE) : 1,
    sort: input.sort ?? "newest",
    q: input.q?.trim().slice(0, 200) ?? "",
    brandId: input.brandId ?? "",
    categoryId: input.categoryId ?? "",
    onSale: input.onSale ?? false,
  };
}

async function fetchCatalogPage(query: CatalogQuery): Promise<CatalogPage> {
  const result = await fetchModels({
    ...shelfFilter(),
    perPage: CATALOG_PAGE_SIZE,
    sort: query.sort,
    q: query.q || undefined,
    brandId: query.brandId || undefined,
    categoryId: query.categoryId || undefined,
    // Батьківська категорія показує й моделі своїх підкатегорій.
    includeSubcategories: query.categoryId ? "true" : undefined,
    onSale: query.onSale ? "true" : undefined,
  }, query.page);

  const { total, perPage } = result.pagination;
  return {
    cards: result.data.map((model) => modelCard(model, query.onSale)),
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / perPage)),
    modelCount: total,
  };
}

/**
 * Одна сторінка моделей CRM (24 картки, ~14 КБ). Кеш — окремий невеликий запис
 * на кожну комбінацію фільтрів і сторінку; remote-кеш спільний для
 * serverless-інстансів.
 */
export async function getCatalogPage(query: CatalogQuery): Promise<CatalogPage> {
  "use cache: remote";
  if (query.q) cacheLife("minutes");
  else cacheLife("days");
  cacheTag("catalog", "products");
  return fetchCatalogPage(query);
}

/** Картки обраного одним запитом (`keys`, до 100) у збереженому порядку. */
export async function getModelCards(keys: readonly string[]): Promise<CatalogCard[]> {
  const unique = [...new Set(keys)].slice(0, MAX_MODEL_KEYS);
  if (!unique.length) return [];
  const cards = await getOrderedCards([...unique].sort());
  const byId = new Map(cards.map((card) => [card.id, card]));
  return unique.flatMap((id) => byId.get(id) ?? []);
}

async function getOrderedCards(unique: string[]) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag("catalog", "products");
  const result = await fetchModels({
    ...storeFilter(),
    keys: unique.join(","),
    perPage: unique.length,
  }, 1);
  return result.data.map((model) => modelCard(model));
}

export type SitemapModel = { key: string; updatedAt: string };

/** Моделі одного товарного sitemap-файлу. */
export async function getSitemapModels(page: number): Promise<SitemapModel[]> {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog", "products");

  const result = await fetchModels({
    ...shelfFilter(),
    perPage: SITEMAP_PAGE_SIZE,
    sort: "newest",
  }, page);
  return result.data.map((model) => ({ key: model.key, updatedAt: model.updatedAt }));
}

export type SitemapSku = { sku: string; updatedAt: string };

export async function getSitemapSkuPageCount(): Promise<number> {
  const { modelCount } = await getCatalogPage(catalogQuery());
  return Math.max(1, Math.ceil(modelCount / SITEMAP_PAGE_SIZE));
}

export async function getSitemapSkus(page: number): Promise<SitemapSku[]> {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog", "products");

  // CRM limits /products to offset 2000. Model pages include their variants
  // in one request and remain accessible for the whole catalog.
  const result = await fetchModels({ ...shelfFilter(), perPage: SITEMAP_PAGE_SIZE, sort: "newest", variants: "true" }, page);
  return result.data.flatMap((model) => {
    if (!Array.isArray(model.variants)) throw new CrmError("MODEL_VARIANTS_UNAVAILABLE");
    return model.variants.filter((variant) => variant.status === "active"
      && variant.storefrontVisible !== false
      && Array.isArray(variant.prices) && variant.prices.length > 0
      && typeof variant.sku === "string" && validSku(variant.sku))
      .map((variant) => ({ sku: variant.sku as string, updatedAt: model.updatedAt }));
  });
}

function hasIdAndName(item: { id?: unknown; name?: unknown }): boolean {
  return typeof item?.id === "string"
    && typeof item?.name === "string"
    && item.id.trim().length > 0
    && item.name.trim().length > 0;
}

/**
 * Категорії вітрини — лише ті, де є опубліковані моделі (лічильник CRM уже
 * враховує підкатегорії). Порядок відповіді CRM зберігається для навігації.
 */
export async function getStoreCategories(): Promise<CrmCategory[]> {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog", "categories");

  const result = await crmGet<CrmCategoryList>("categories", {
    withProductCounts: "true",
  });
  if (!Array.isArray(result?.data)) throw new CrmError("INVALID_CATEGORY_LIST");
  return result.data
    .filter((category) => hasIdAndName(category) && (category.modelCount ?? 0) > 0)
    .map((category) => ({
      id: category.id,
      name: category.name.trim(),
      slug: category.slug,
      parentId: category.parentId,
      imageUrl: category.imageUrl ?? null,
      modelCount: category.modelCount,
    }));
}

export type StoreBrand = {
  id: string;
  name: string;
  imageUrl: string | null;
  modelCount: number;
};

/** Назви та ID фільтрів не залежать від відповіді сервісу логотипів. */
export async function getBrandFacets(): Promise<StoreBrand[]> {
  "use cache: remote";
  cacheLife("days");
  cacheTag("catalog", "products");
  const models = await fetchModels({ ...shelfFilter(), perPage: 1, facets: "true" }, 1);
  if (!Array.isArray(models.facets?.brands)) throw new CrmError("INVALID_MODEL_FACETS");
  return models.facets.brands
    .filter((brand) => brand.count > 0 && hasIdAndName(brand))
    .map((brand) => ({ id: brand.id, name: brand.name.trim(), imageUrl: null, modelCount: brand.count }))
    .sort((a, b) => b.modelCount - a.modelCount || a.name.localeCompare(b.name, "uk"));
}

async function brandLogos() {
  "use cache: remote";
  cacheTag("catalog", "brand-logos");
  const result = await crmGet<CrmBrandList>("brands").catch(() => null);
  const valid = Array.isArray(result?.data);
  if (valid) cacheLife("days");
  else cacheLife("minutes");
  return valid ? result!.data.map(({ id, imageUrl }) => ({ id, imageUrl })) : [];
}

export async function getStoreBrands(): Promise<StoreBrand[]> {
  const [brands, logos] = await Promise.all([getBrandFacets(), brandLogos()]);
  const images = new Map(logos.map((logo) => [logo.id, logo.imageUrl]));
  return brands.map((brand) => ({ ...brand, imageUrl: images.get(brand.id) || null }));
}

/** Для прев’ю не потрібна вся сторінка каталогу та її варіанти. */
export async function getBrandPreview(brandId: string): Promise<CatalogCard[]> {
  "use cache: remote";
  cacheTag("catalog", "products");
  const result = await fetchModels({ ...shelfFilter(), perPage: 4, sort: "newest", brandId }, 1).catch(() => null);
  if (result) cacheLife("days");
  else cacheLife("minutes");
  if (!result) return [];
  const cards = result.data.map((model) => modelCard(model)).filter((card) => card.image);
  return [...new Map(cards.map((card) => [card.image, card])).values()].slice(0, 2);
}

async function cachedCapabilities() {
  "use cache: remote";
  cacheTag("capabilities");
  const result = await getLiveCapabilities().catch(() => null);
  const valid = !!result?.cart && Array.isArray(result.payments);
  if (valid) cacheLife("hours");
  else cacheLife("minutes");
  return valid ? result : null;
}

export async function getCapabilities() {
  const data = await cachedCapabilities();
  if (!data) throw new CrmError("CAPABILITIES_UNAVAILABLE", 503);
  return data;
}

/** Перед замовленням не використовуємо кеш попередньої оцінки. */
export async function getLiveCapabilities() {
  return (await crmGet<CrmCapabilities>("capabilities")).data;
}

export async function getFreeShippingThreshold(): Promise<number | null> {
  const cart = (await cachedCapabilities())?.cart;
  return cart?.currency === "UAH" && typeof cart.freeShippingThreshold === "number"
    ? cart.freeShippingThreshold : null;
}

export type CustomerAccountLinks = {
  /** Розділ кабінету для оптових клієнтів. */
  businessUrl: string | null;
  /** Сам кабінет покупця. */
  url: string | null;
};

const NO_ACCOUNT: CustomerAccountLinks = { businessUrl: null, url: null };

/**
 * Адреси кабінету покупця, який CRM тримає для магазину на власній адресі
 * (`https://{магазин}.obriym.app/account`). Кожна `null`, поки CRM її не дає:
 * кабінет вимкнено, не налаштовано або CRM недоступна — тоді вітрина посилання
 * не показує. `businessUrl` — розділ, де покупець подає заявку на оптову
 * співпрацю; власник окремо вирішує, чи показувати його покупцям. Власник
 * вмикає й вимикає це в CRM, і протягом години зміна доходить до сайту без релізу;
 * негайно — POST /api/revalidate з тегом `capabilities`.
 */
export async function getCustomerAccount(): Promise<CustomerAccountLinks> {
  const customerAccount = (await cachedCapabilities())?.customerAccount;
  if (!customerAccount) return NO_ACCOUNT;
  return {
    businessUrl: httpsUrl(customerAccount.businessUrl),
    url: httpsUrl(customerAccount.url),
  };
}

/** Адреса кабінету покупця або `null`, коли його немає. */
export async function getCustomerAccountUrl(): Promise<string | null> {
  return (await getCustomerAccount()).url;
}

/** Лише https-адреса: посилання з CRM ніколи не стає `javascript:` чи http. */
function httpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}
