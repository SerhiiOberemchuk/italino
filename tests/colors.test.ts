import { describe, expect, it } from "vitest";
import { swatchColor } from "@/lib/catalog/colors";

describe("catalog color swatches", () => {
  it("recognizes supplier colors and keeps specific shades ahead of generic colors", () => {
    expect(swatchColor("Red")).toBe("#e0332a");
    expect(swatchColor("Green")).toBe("#2f9e44");
    expect(swatchColor("Yellow")).toBe("#facc15");
    expect(swatchColor("White")).toBe("#ffffff");
    expect(swatchColor("Sky blue")).toBe("#7db4f5");
    expect(swatchColor("Green apple")).toBe("#a3e635");
    expect(swatchColor("Червоний")).toBe("#e0332a");
    expect(swatchColor("Unknown")).toBe("#d4cfc7");
  });
});
