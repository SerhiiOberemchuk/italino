import { beforeEach, describe, expect, it, vi } from "vitest";
import { productSitemapCount, skuSitemapCount } from "@/lib/seo/product-sitemaps";
import { getCatalogPage, getSitemapSkuPageCount } from "@/lib/crm/catalog";

vi.mock("@/lib/crm/catalog", () => ({
  catalogQuery: () => ({}),
  getCatalogPage: vi.fn(),
  getSitemapSkuPageCount: vi.fn(),
  SITEMAP_PAGE_SIZE: 100,
}));

beforeEach(() => vi.clearAllMocks());

describe("sitemap index during CRM outages", () => {
  it("uses real model and SKU page counts", async () => {
    vi.mocked(getCatalogPage).mockResolvedValue({ modelCount: 201 } as Awaited<ReturnType<typeof getCatalogPage>>);
    vi.mocked(getSitemapSkuPageCount).mockResolvedValue(7);
    await expect(productSitemapCount()).resolves.toBe(3);
    await expect(skuSitemapCount()).resolves.toBe(7);
  });
  it("surfaces failure instead of publishing a one-page partial sitemap", async () => {
    vi.mocked(getCatalogPage).mockRejectedValue(new Error("CRM unavailable"));
    vi.mocked(getSitemapSkuPageCount).mockRejectedValue(new Error("CRM unavailable"));
    await expect(productSitemapCount()).rejects.toThrow("CRM unavailable");
    await expect(skuSitemapCount()).rejects.toThrow("CRM unavailable");
  });
});
