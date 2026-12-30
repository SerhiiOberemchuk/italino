"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import type { Variant } from "../lib/catalog";
import { afterPurchase, finishAttempt, type BagLine as Line } from "../lib/cart";
import { copy, type Locale } from "../lib/messages";

const key = "italino-eu-bag";
const changed = "italino-eu-bag-changed";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(changed, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(changed, callback);
  };
}

function snapshot() {
  try { return localStorage.getItem(key) ?? "[]"; }
  catch { return "[]"; }
}

function parse(value: string): Line[] {
  try {
    const rows: unknown = JSON.parse(value);
    if (!Array.isArray(rows)) return [];
    return [...new Map(rows.slice(0, 40).filter((row): row is Line =>
      row && typeof row.sku === "string" && row.sku.length <= 120 && Number.isInteger(row.quantity) && row.quantity > 0 && row.quantity <= 20,
    ).map((row) => [row.sku, row])).values()];
  } catch { return []; }
}

export function useBag() {
  return parse(useSyncExternalStore(subscribe, snapshot, () => "[]"));
}

export function updateBag(sku: string, quantity: number) {
  const rows = parse(snapshot());
  const existing = rows.find((line) => line.sku === sku);
  const next = rows.filter((line) => line.sku !== sku);
  // Keep the generation when incrementing. Removing then adding the same SKU
  // creates a new line which an older, slow checkout must leave untouched.
  if (quantity) next.push(existing ? { ...existing, quantity } : { sku, quantity, lineId: crypto.randomUUID() });
  return save(next);
}

function save(next: Line[]) {
  try {
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}

export function confirmOrder(id: string, cancelled: boolean) {
  try {
    finishAttempt(id, cancelled, (lines) => save(afterPurchase(parse(snapshot()), lines)));
  } catch { /* The order remains accessible even if browser storage is blocked. */ }
}

export function ConfirmOrder({ id, cancelled }: { id: string; cancelled: boolean }) {
  useEffect(() => confirmOrder(id, cancelled), [id, cancelled]);
  return null;
}

export function addToBag({ sku, available }: Variant) {
  const quantity = parse(snapshot()).find((line) => line.sku === sku)?.quantity ?? 0;
  return updateBag(sku, Math.min(quantity + 1, available));
}

export function BagLink({ locale }: { locale: Locale }) {
  const count = useBag().reduce((sum, line) => sum + line.quantity, 0);
  return <Link href={`/${locale}/cart`}>{copy[locale].cart}{count > 0 ? ` (${count})` : ""}</Link>;
}
