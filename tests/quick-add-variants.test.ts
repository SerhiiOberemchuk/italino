import { beforeEach, describe, expect, it, vi } from "vitest";

const { getProductVariants, getStoreProductBySku } = vi.hoisted(() => ({
  getProductVariants: vi.fn(),
  getStoreProductBySku: vi.fn(),
}));
vi.mock("@/lib/crm/catalog", () => ({ getProductVariants, getStoreProductBySku }));
import { GET } from "@/app/api/catalog/variants/route";

describe("quick-add variants", () => {
  beforeEach(() => { getProductVariants.mockReset(); getStoreProductBySku.mockReset(); });

  it("returns model variants without a second lookup", async () => {
    getProductVariants.mockResolvedValue([{ sku: "0508603" }]);
    const response = await GET(new Request("http://localhost/api/catalog/variants?key=05086"));
    expect(await response.json()).toEqual({ variants: [{ sku: "0508603" }] });
    expect(getStoreProductBySku).not.toHaveBeenCalled();
  });

  it("resolves standalone products by SKU", async () => {
    getProductVariants.mockResolvedValue([]);
    getStoreProductBySku.mockResolvedValue({ sku: "0000301S" });
    const response = await GET(new Request("http://localhost/api/catalog/variants?key=0000301S"));
    expect(await response.json()).toEqual({ variants: [{ sku: "0000301S" }] });
  });

  it("rejects malformed keys and reports CRM failures", async () => {
    const invalid = await GET(new Request("http://localhost/api/catalog/variants?key=.."));
    expect(invalid.status).toBe(400);
    expect(getProductVariants).not.toHaveBeenCalled();
    getProductVariants.mockRejectedValue(new Error("unavailable"));
    const failed = await GET(new Request("http://localhost/api/catalog/variants?key=05086"));
    expect(failed.status).toBe(503);
  });
});
