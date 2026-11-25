import "server-only";
import { languages, type Locale } from "./messages";

export type Policy = { terms: string; returns: string; privacy: string };
export type CheckoutSettings = {
  seller: string; shippingCents: number; siteUrl: string;
  delivery: Record<Locale, string>; policies: Record<Locale, Policy>;
};

function validUrl(value: unknown) {
  if (typeof value !== "string") return false;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; }
  catch { return false; }
}

export function checkoutSettings(): CheckoutSettings | null {
  try {
    const data = JSON.parse(process.env.EU_ITALY_CHECKOUT ?? "null") as CheckoutSettings | null;
    if (!process.env.EU_OBRIYM_CHECKOUT_TOKEN?.trim() || !data || typeof data.seller !== "string" || !data.seller.trim()
      || !Number.isSafeInteger(data.shippingCents) || data.shippingCents < 0 || data.shippingCents > 100_000
      || !validUrl(data.siteUrl) || new URL(data.siteUrl).origin !== data.siteUrl) return null;
    const configured = (Object.keys(languages) as Locale[]).every((locale) => {
      const policies = data.policies?.[locale];
      return typeof data.delivery?.[locale] === "string" && data.delivery[locale].trim()
        && policies && [policies.terms, policies.returns, policies.privacy].every(validUrl);
    });
    return configured ? data : null;
  } catch { return null; }
}
