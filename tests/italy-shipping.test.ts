import { describe, expect, it } from "vitest";
import { includeDeliveryInPrices, italyDeliveryCharge, italyDeliveryEur } from "@/lib/shipping/italy";

describe("Italy delivery", () => {
  it("waives all delivery at the inclusive merchandise threshold", () => {
    const items = [{ weight: { value: 8, unit: "kg" }, quantity: 1 }];
    expect(italyDeliveryCharge(items, 4999.99, 50, 5000)).toBe(600);
    expect(italyDeliveryCharge(items, 5000, 50, 5000)).toBe(0);
    expect(italyDeliveryCharge(items, 5000, null, 5000)).toBe(0);
    expect(italyDeliveryCharge(items, 4999, null, 5000)).toBeNull();
    expect(italyDeliveryCharge(items, 9999, 50, null)).toBe(600);
  });
  it("charges the minimum for a small order and nothing for an empty cart", () => {
    expect(italyDeliveryEur([])).toBe(0);
    expect(italyDeliveryEur([{ weight: { value: 1, unit: "kg" }, quantity: 1 }])).toBe(7);
  });

  it("sums weights and quantities across supported units", () => {
    expect(italyDeliveryEur([
      { weight: { value: 2500, unit: "g" }, quantity: 2 },
      { weight: { value: 1, unit: "kg" }, quantity: 1 },
    ])).toBe(9);
    expect(italyDeliveryEur([{ weight: { value: 20, unit: "lb" }, quantity: 1 }])).toBe(13.61);
    expect(italyDeliveryEur([{ weight: { value: 6, unit: null }, quantity: 1 }])).toBe(9);
  });

  it("uses the minimum when any product weight is unknown", () => {
    expect(italyDeliveryEur([
      { weight: { value: 10, unit: "kg" }, quantity: 1 },
      { weight: null, quantity: 1 },
    ])).toBe(7);
  });
});

describe("delivery included in item prices", () => {
  it("preserves quantities, SKUs and every kopeck, splitting at most one line", () => {
    const items = [{ name: "A", sku: "A", quantity: 2, price: 100 }, { name: "B", sku: "B", quantity: 1, price: 50 }];
    const result = includeDeliveryInPrices(items, 7);
    expect(result).toEqual([
      { productName: "A", sku: "A", quantity: 1, unitPrice: 102.34, discount: 0 },
      { productName: "A", sku: "A", quantity: 1, unitPrice: 102.33, discount: 0 },
      { productName: "B", sku: "B", quantity: 1, unitPrice: 52.33, discount: 0 },
    ]);
    expect(Math.round(result.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0) * 100)).toBe(25700);
  });
});
