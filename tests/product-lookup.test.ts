import { beforeEach, expect, it, vi } from "vitest";
import { cacheTag } from "next/cache";
import { crmGet, CrmError } from "@/lib/crm/client";
import { hasStoreModelKey, rememberKey } from "@/lib/crm/model-keys";
import { resolveProductPage } from "@/lib/catalog/resolve-product";
import { tagsForCrmEvent } from "@/lib/crm/revalidate-tags";

vi.mock("next/cache", () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock("@/lib/crm/client", async (original) => ({
  ...await original<typeof import("@/lib/crm/client")>(), crmGet: vi.fn(),
}));
const get = vi.mocked(crmGet);
const noKey = { data: [], pagination: { page: 1, total: 0, perPage: 1 } };
const published = { status: "active", storefrontVisible: true, price: null };
const page = (key: string) => ({
  data: [{ ...published, productGroupId: key, sku: "other", id: "grouped" }],
  pagination: { page: 1, perPage: 100, total: 1 },
});
const bySku = (key: string) => ({ data: { ...published, id: "alt", sku: key, productGroupId: "other" } });
const byId = (id: string) => ({ data: { ...published, id, sku: "standalone", productGroupId: null } });

beforeEach(() => { get.mockReset(); vi.clearAllMocks(); });

it("only reads the group for an address seen in the catalog", async () => {
  rememberKey("visible", "model");
  get.mockResolvedValue(page("visible"));
  expect((await resolveProductPage("visible"))?.variants[0].id).toBe("grouped");
  expect(get).toHaveBeenCalledExactlyOnceWith("products", expect.objectContaining({ productGroupId: "visible" }));
});

it("keeps a model ahead of a cached alias after a key collision", async () => {
  rememberKey("same", "sku");
  get.mockImplementation(async (path) => {
    if (path === "models") return { data: [{ key: "same" }], pagination: { page: 1, total: 1 } };
    if (path === "products") return page("same");
    return bySku("same");
  });
  expect((await resolveProductPage("same"))?.variants[0].id).toBe("grouped");
});

it("retains the standalone ID even if the exact key check is unavailable", async () => {
  get.mockImplementation(async (path) => {
    if (path === "models") throw new CrmError("HTTP_503", 503);
    if (path === "products") return noKey;
    if (path === "products/code") return byId("code");
    return bySku("code");
  });
  expect((await resolveProductPage("code"))?.variants[0].id).toBe("code");
});

it("only skips the ID when the exact filter excludes both the group and the ID", async () => {
  get.mockImplementation(async (path) => path === "products/sku/alias" ? bySku("alias") : noKey);
  expect((await resolveProductPage("alias"))?.skuPage).toBe(true);
  expect(get).toHaveBeenCalledWith("models", {
    keys: "alias", status: "active", storefrontVisibility: "visible", page: 1, perPage: 1,
  });
  expect(get.mock.calls.map(([path]) => path)).not.toContain("products/alias");
  const tags = tagsForCrmEvent({ event: "product.created", data: { modelKey: "alias" } });
  expect(cacheTag).toHaveBeenCalledWith("product-all", "product-alias");
  expect(tags).toContain("product-alias");
});

it("never hides a failure of a higher priority group behind a valid SKU", async () => {
  get.mockImplementation(async (path) => {
    if (path === "products") throw new CrmError("HTTP_503", 503);
    if (path === "models") return noKey;
    return bySku("error");
  });
  await expect(resolveProductPage("error")).rejects.toMatchObject({ status: 503 });
});

it("rejects malformed or partial existence results", async () => {
  get.mockResolvedValueOnce({ ...noKey, pagination: { page: 1, total: 1 } })
    .mockResolvedValueOnce({ data: [{ key: "wrong" }], pagination: { page: 1, total: 1 } });
  await expect(hasStoreModelKey("test")).rejects.toThrow("INVALID_MODEL_LOOKUP");
  await expect(hasStoreModelKey("test")).rejects.toThrow("INVALID_MODEL_LOOKUP");
});
