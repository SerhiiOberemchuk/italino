import { describe, expect, it } from "vitest";
import { metaDescription } from "@/lib/seo/description";

describe("product description metadata", () => {
  it("keeps short descriptions intact and normalizes whitespace", () => {
    expect(metaDescription("  Сумка\nз бавовни  ")).toBe("Сумка з бавовни");
    expect(metaDescription(" \n ")).toBeUndefined();
  });
  it("does not cut the last word of a long description", () => {
    const result = metaDescription(`${"Тканина ".repeat(22)}рюкзак`)!;
    expect(result.length).toBeLessThanOrEqual(155);
    expect(result.endsWith("Тканина…")).toBe(true);
  });
});
