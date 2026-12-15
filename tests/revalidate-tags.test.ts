import { describe, expect, it } from "vitest";
import { tagsForCrmEvent } from "@/lib/crm/revalidate-tags";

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

  it("drops all model entries when the change names no models or was truncated", () => {
    expect(tagsForCrmEvent({ event: "catalog.changed", data: { productCount: 3 } })).toEqual([
      "catalog",
      "products",
      "product-all",
    ]);
    expect(
      tagsForCrmEvent({ event: "catalog.changed", data: { modelKeys: ["A"], truncated: true } }),
    ).toEqual(["catalog", "products", "product-all"]);
  });

  it("ignores events the store does not cache", () => {
    expect(tagsForCrmEvent({ event: "order.created", data: {} })).toEqual([]);
    expect(tagsForCrmEvent(undefined)).toEqual([]);
  });
});

