import { describe, expect, it } from "vitest";
import { catalogCanonical } from "@/lib/seo/catalog-url";

describe("catalog canonical URLs", () => {
  it("keeps distinct pagination and actual filters while dropping tracking", () => {
    expect(catalogCanonical("/catalog", { brand: "Utopic", page: "2", utm_source: "ad" }))
      .toBe("/catalog?brand=Utopic&page=2");
    expect(catalogCanonical("/catalog/bags", { page: "1", sort: "newest", q: "  " }))
      .toBe("/catalog/bags");
  });
});
