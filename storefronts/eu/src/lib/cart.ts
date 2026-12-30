import type { Variant } from "./catalog";
import type { Policy } from "./checkout-settings";

export const orderIdPattern = /^italino-eu-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export type BagLine = { sku: string; quantity: number; lineId?: string };
export type CartQuote = {
  variants: (Pick<Variant, "sku" | "name" | "available" | "cents" | "color"> & { image?: string })[];
  checkout?: { shippingCents: number; delivery: string; policies: Policy; seller: string };
};
export type RecoveredOrder = { order: string; cancelled: boolean };

// Keep contact details out of browser storage. The id remains reserved until
// the server confirms an order. Retry can never silently start a second order.
const storageKey = "italino-eu-attempt";
type Attempt = { id: string; lines: BagLine[] };

export function pendingAttempt(): Attempt | null {
  const raw = sessionStorage.getItem(storageKey);
  if (!raw) return null;
  const data = JSON.parse(raw) as Attempt;
  if (!orderIdPattern.test(data?.id) || !Array.isArray(data?.lines)) throw new Error("Invalid checkout attempt");
  return data;
}

export function beginAttempt(lines: BagLine[]) {
  const previous = pendingAttempt();
  const id = previous?.id ?? `italino-eu-${crypto.randomUUID()}`;
  const snapshot = lines.map(({ sku, quantity, lineId }) => ({ sku, quantity, lineId }));
  sessionStorage.setItem(storageKey, JSON.stringify({ id, lines: snapshot }));
  return { id, retry: Boolean(previous) };
}

export function finishAttempt(id: string, cancelled: boolean, remove: (lines: BagLine[]) => boolean) {
  const attempt = pendingAttempt();
  if (attempt?.id !== id) return;
  if (cancelled || remove(attempt.lines)) sessionStorage.removeItem(storageKey);
}

export function afterPurchase(current: BagLine[], submitted: BagLine[]) {
  return current.flatMap((line) => {
    const purchased = submitted.find((item) => item.sku === line.sku && item.lineId === line.lineId);
    if (!purchased) return [line];
    const quantity = line.quantity - purchased.quantity;
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}
