import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/crm/client", () => ({
  crmGet: vi.fn(),
  CrmError: class CrmError extends Error {},
}));

import { crmGet } from "@/lib/crm/client";
import { getSitemapSkus } from "@/lib/crm/catalog";

beforeEach(() => vi.clearAllMocks());

describe("SKU sitemap", () => {
  it("loads variants from a model page beyond the product offset limit", async () => {
    vi.mocked(crmGet).mockResolvedValue({
      pagination: { page: 38, perPage: 100, total: 4000 },
      data: [{ updatedAt: "2026-12-01T00:00:00Z", variants: [
        { sku: "A-1", status: "active", storefrontVisible: true, prices: [{ price: 10 }] },
        { sku: "B-2", status: "inactive", storefrontVisible: true, prices: [{ price: 10 }] },
        { sku: "C-3", status: "active", storefrontVisible: true, prices: [] },
      ] }],
    });
    await expect(getSitemapSkus(38)).resolves.toEqual([{ sku: "A-1", updatedAt: "2026-12-01T00:00:00Z" }]);
    expect(crmGet).toHaveBeenCalledWith("models", expect.objectContaining({ page: 38, variants: "true" }));
  });

  it("fails rather than silently publishing an incomplete sitemap if CRM omits variants", async () => {
    vi.mocked(crmGet).mockResolvedValue({ pagination: { page: 1, perPage: 100, total: 1 }, data: [{}] });
    await expect(getSitemapSkus(1)).rejects.toThrow("MODEL_VARIANTS_UNAVAILABLE");
  });
});
