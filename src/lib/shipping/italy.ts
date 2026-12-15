export type ShippingWeight = { value: number; unit: string | null } | null | undefined;

const KG_PER_UNIT: Record<string, number> = { kg: 1, g: 0.001, lb: 0.45359237, oz: 0.028349523125 };

/** Missing or invalid weights use the minimum charge for the whole order. */
export function italyDeliveryEur(lines: { weight?: ShippingWeight; quantity: number }[]): number {
  if (!lines.length) return 0;
  let kilograms = 0;
  for (const { weight, quantity } of lines) {
    const multiplier = weight ? KG_PER_UNIT[weight.unit ?? "kg"] : undefined;
    if (!weight || !Number.isFinite(weight.value) || weight.value <= 0 || !multiplier
      || !Number.isInteger(quantity) || quantity <= 0) return 7;
    kilograms += weight.value * multiplier * quantity;
  }
  return Math.round(Math.max(7, kilograms * 1.5) * 100) / 100;
}

/** Prices on this storefront are displayed and charged in whole hryvnias. */
export function italyDeliveryUah(lines: { weight?: ShippingWeight; quantity: number }[], rate: number): number {
  return Math.round(italyDeliveryEur(lines) * rate);
}

/** The threshold applies to merchandise before adding delivery. */
export function italyDeliveryCharge(
  lines: { weight?: ShippingWeight; quantity: number }[],
  merchandiseTotal: number,
  rate: number | null,
  freeFrom: number | null,
): number | null {
  if (!lines.length) return 0;
  if (freeFrom !== null && merchandiseTotal >= freeFrom) return 0;
  return rate === null ? null : italyDeliveryUah(lines, rate);
}

/** Spread whole kopecks equally per unit, preserving the total without a service line. */
export function includeDeliveryInPrices(
  items: { name: string; sku: string; price: number; quantity: number }[],
  deliveryUah: number,
): { productName: string; sku: string; quantity: number; unitPrice: number; discount: number }[] {
  const units = items.reduce((sum, item) => sum + item.quantity, 0);
  const fee = Math.round(deliveryUah * 100);
  if (!units || !Number.isSafeInteger(fee) || fee < 0) throw new Error("Invalid delivery allocation");
  const perUnit = Math.floor(fee / units);
  let remainder = fee % units;
  return items.flatMap((item) => {
    const base = Math.round(item.price * 100);
    if (!Number.isSafeInteger(base) || base < 0) throw new Error("Invalid item price");
    const extraUnits = Math.min(item.quantity, remainder);
    remainder -= extraUnits;
    const entry = (quantity: number, extra: number) => ({
      productName: item.name, sku: item.sku, quantity, unitPrice: (base + perUnit + extra) / 100, discount: 0,
    });
    return [
      ...(extraUnits ? [entry(extraUnits, 1)] : []),
      ...(item.quantity > extraUnits ? [entry(item.quantity - extraUnits, 0)] : []),
    ];
  });
}
