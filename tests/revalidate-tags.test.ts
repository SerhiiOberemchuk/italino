import { describe, expect, it } from "vitest";
import { pathsForCrmEvent, tagsForCrmEvent } from "@/lib/crm/revalidate-tags";

describe("tagsForCrmEvent", () => {
  it("drops the catalog, products and the named model for a product event", () => {
    expect(tagsForCrmEvent({ event: "product.updated", data: { modelKey: "UT1" } })).toEqual([
      "catalog",
      "products",
      "product-UT1",
    ]);
  });

  it("drops every named model of a catalog change", () => {
    expect(
      tagsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A", "B"], truncated: false } }),
    ).toEqual(["catalog", "products", "product-A", "product-B"]);
  });

  it("drops only the catalog when the change names no models or was truncated", () => {
    expect(tagsForCrmEvent({ event: "catalog.changed", data: { productCount: 3 } })).toEqual([
      "catalog",
      "products",
    ]);
    expect(
      tagsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A"], truncated: true } }),
    ).toEqual(["catalog", "products"]);
  });

  it("ignores events the store does not cache", () => {
    expect(tagsForCrmEvent({ event: "order.created", data: {} })).toEqual([]);
    expect(tagsForCrmEvent(undefined)).toEqual([]);
  });
});

describe("pathsForCrmEvent", () => {
  it("drops the named model pages and every SKU page", () => {
    expect(pathsForCrmEvent({ event: "product.updated", data: { modelKey: "UT 1" } })).toEqual([
      ["/product/UT%201"],
      ["/product/sku/[sku]", "page"],
    ]);
  });

  it("drops every product page when the change names no models", () => {
    expect(
      pathsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A"], truncated: true } }),
    ).toEqual([["/product/[slug]", "page"], ["/product/sku/[sku]", "page"]]);
  });

  it("drops nothing for events the store does not cache", () => {
    expect(pathsForCrmEvent({ event: "order.created", data: {} })).toEqual([]);
  });
});
