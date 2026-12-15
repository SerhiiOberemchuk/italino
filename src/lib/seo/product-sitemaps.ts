import "server-only";

import { catalogQuery, getCatalogPage, getSitemapSkuPageCount, SITEMAP_PAGE_SIZE } from "@/lib/crm/catalog";

/**
 * Кількість товарних sitemap-файлів: один файл — одна сторінка моделей CRM.
 * Кількість моделей бере з того самого запису кешу, що й перша сторінка /catalog.
 */
export async function productSitemapCount(): Promise<number> {
  const { modelCount } = await getCatalogPage(catalogQuery());
  return Math.max(1, Math.ceil(modelCount / SITEMAP_PAGE_SIZE));
}

/** Не маскуємо збій CRM як скорочення мапи сайту. */
export async function skuSitemapCount(): Promise<number> {
  return getSitemapSkuPageCount();
}
