import { beforeEach, describe, expect, it, vi } from "vitest";
import { cacheLife, cacheTag } from "next/cache";
import { crmGet, CrmError } from "@/lib/crm/client";
import { getBrandFacets, getModelCards, getStoreBrands } from "@/lib/crm/catalog";
import { getLiveProductsBySkus, getProductVariants, getStandaloneById, getStoreProductBySku } from "@/lib/crm/products";
import { getCartProducts } from "@/lib/crm/cart-products";
import { articleTags, tagsForCrmEvent } from "@/lib/crm/revalidate-tags";
import { storeVariant } from "@/lib/catalog/store-variant";
import type { CrmProduct } from "@/lib/crm/types";
import { POST } from "@/app/api/cart/route";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/crm/client", async (original) => ({
  ...await original<typeof import("@/lib/crm/client")>(), crmGet: vi.fn(),
}));
const get = vi.mocked(crmGet);
const row = {
  id: "p1", sku: "SKU1", productGroupId: "A", status: "active", storefrontVisible: true,
  name: "Test", price: 250, currency: "UAH", availability: "in_stock", availableQuantity: 3,
  stock: 5, prices: [{ currency: "UAH", price: 250 }], tags: [], sizes: [], colors: [],
  images: [{ url: "first" }, { url: "second" }], description: "Server only", weight: { value: 500, unit: "g" },
};
const page = { pagination: { page: 1, total: 1, perPage: 100 }, data: [row] };
beforeEach(() => { get.mockReset(); vi.clearAllMocks(); });

describe("storefront CRM reads", () => {
  it("reads only the requested group with no catalog enumeration", async () => {
    get.mockResolvedValue(page);
    expect(await getProductVariants("A")).toEqual([row]);
    expect(get).toHaveBeenCalledExactlyOnceWith("products", expect.objectContaining({ productGroupId: "A" }));
    expect(cacheTag).toHaveBeenCalledWith("product-all", "product-A");
  });

  it("keeps single-product ID lookup and rejects non-visible products", async () => {
    get.mockResolvedValueOnce({ data: { ...row, productGroupId: null } });
    expect(await getStandaloneById("p1")).toHaveLength(1);
    get.mockResolvedValueOnce({ data: row });
    expect(await getStandaloneById("p1")).toEqual([]);
    get.mockResolvedValueOnce({ data: { ...row, storefrontVisible: false } });
    expect(await getStoreProductBySku("SKU1")).toBeNull();
    expect(cacheLife).toHaveBeenLastCalledWith("minutes");
  });

  it("evicts the former group and its SKU when the webhook names only the new group and article", async () => {
    const event = tagsForCrmEvent({ event: "product.updated", data: { modelKey: "B", productId: "p1" } });
    expect(event).toContain("product-B");
    expect(event).not.toContain("product-all");
    get.mockResolvedValueOnce(page).mockResolvedValueOnce({ data: row });
    await getProductVariants("A");
    await getStoreProductBySku("SKU1");
    const [tag] = articleTags([row]);
    expect(event).toContain(tag);
    expect(vi.mocked(cacheTag).mock.calls.filter((args) => args.includes(tag))).toHaveLength(2);
    const large = articleTags(Array.from({ length: 150 }, (_, i) => ({ id: String(i) })));
    expect(large).toHaveLength(1);
    expect(event).toContain(large[0]);
  });

  it("invalidates grouped SKUs with the owning model and not its neighbours", async () => {
    get.mockResolvedValue({ data: row });
    await getStoreProductBySku("SKU1");
    expect(cacheTag).toHaveBeenCalledWith("product-all", "sku-SKU1", "product-A");
    const stock = tagsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A"], reason: "stock" } });
    expect(stock).toEqual(["products", "product-A"]);
    expect(tagsForCrmEvent({ event: "review.updated", data: { modelKey: "A" } })).toEqual([]);
    expect(tagsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A", null] } })).toContain("product-all");
  });

  it("keeps filter names and counts when logos cannot load", async () => {
    const facets = { ...page, facets: { brands: [{ id: "b", name: "B", count: 10 }] } };
    get.mockResolvedValueOnce(facets);
    expect(await getBrandFacets()).toHaveLength(1);
    expect(get).toHaveBeenCalledTimes(1);
    get.mockResolvedValueOnce(facets).mockRejectedValueOnce(new CrmError("HTTP_503", 503));
    expect(await getStoreBrands()).toEqual([{ id: "b", name: "B", imageUrl: null, modelCount: 10 }]);
  });

  it("sorts the cache key but preserves the user's favourites order", async () => {
    get.mockResolvedValue({ ...page, data: [{ ...row, key: "A" }, { ...row, key: "B" }] });
    expect((await getModelCards(["B", "A", "B"])).map((item) => item.id)).toEqual(["B", "A"]);
    expect(get).toHaveBeenCalledWith("models", expect.objectContaining({ keys: "A,B" }));
  });

  it("projects the public variant without server fields or extra thumbnails", () => {
    const full = { ...row, customFields: ["private"] } as unknown as CrmProduct;
    expect(storeVariant(full).images).toHaveLength(2);
    const variant = storeVariant(full, true);
    expect(variant.images).toEqual([{ url: "first" }]);
    expect(variant).not.toHaveProperty("customFields");
    expect(variant).not.toHaveProperty("description");
    expect(variant.weight).toEqual(row.weight);
  });

  it("batches line estimates and rechecks every weight on the live read", async () => {
    const second = { ...row, sku: "SKU2", id: "p2" };
    get.mockResolvedValueOnce({ data: [{ key: "A", variants: [row, second] }] });
    const skus = ["SKU1", "SKU2"];
    const preview = await getCartProducts(skus.map((sku) => ({
      sku, href: "/product/A?sku=" + sku, weight: { value: 1, unit: "g" },
    })));
    expect(get).toHaveBeenCalledExactlyOnceWith("models", expect.objectContaining({ keys: "A", variants: true }));
    expect(preview.get("SKU1")?.availableQuantity).toBe(3);
    get.mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: second });
    const live = await getLiveProductsBySkus(skus);
    expect(live.get("SKU1")?.weight?.value).toBe(500);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("resolves legacy and moved items by exact SKU", async () => {
    get.mockResolvedValueOnce({ data: [] }).mockResolvedValueOnce({ data: row }).mockResolvedValueOnce({ data: null });
    const result = await getCartProducts([{ sku: "SKU1", href: "/product/OLD" }, { sku: "SKU2" }]);
    expect(result.get("SKU1")?.productGroupId).toBe("A");
    expect(result.has("SKU2")).toBe(false);
  });

  it.each([429, 503])("keeps CRM %i failures distinct from invalid input", async (status) => {
    get.mockRejectedValue(new CrmError("UNAVAILABLE", status));
    const request = new Request("http://localhost/api/cart", { method: "POST",
      body: JSON.stringify({ items: [{ sku: "SKU1", quantity: 1 }] }) });
    expect((await POST(request)).status).toBe(status);
  });
});
