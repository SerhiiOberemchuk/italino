"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import type { Variant } from "../lib/catalog";
import { copy, type Locale } from "../lib/messages";

const key = "italino-eu-bag";
const changed = "italino-eu-bag-changed";
type Line = { sku: string; quantity: number };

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
      row && typeof row.sku === "string" && Number.isInteger(row.quantity) && row.quantity > 0 && row.quantity <= 20,
    ).map((row) => [row.sku, row])).values()];
  } catch { return []; }
}

export function useBag() {
  return parse(useSyncExternalStore(subscribe, snapshot, () => "[]"));
}

export function updateBag(sku: string, quantity: number) {
  const next = parse(snapshot()).filter((line) => line.sku !== sku);
  if (quantity) next.push({ sku, quantity });
  try {
    localStorage.setItem(key, JSON.stringify(next));
    window.dispatchEvent(new Event(changed));
    return true;
  } catch { return false; }
}

export function addToBag({ sku, available }: Variant) {
  const quantity = parse(snapshot()).find((line) => line.sku === sku)?.quantity ?? 0;
  return updateBag(sku, Math.min(quantity + 1, available));
}

export function BagLink({ locale }: { locale: Locale }) {
  const count = useBag().reduce((sum, line) => sum + line.quantity, 0);
  return <Link href={`/${locale}/cart`}>{copy[locale].cart}{count > 0 ? ` (${count})` : ""}</Link>;
}
