import "server-only";
import { assortment } from "./assortment";
import type { Locale } from "./messages";

type Translation = { locale: string; description: string | null; color: string | null };
type CrmProduct = {
  sku: string; warehouseId: string; status: string; storefrontVisible: boolean;
  prices: { currency: string; price: number }[];
  translations?: Translation[];
  images: { url: string }[];
  availableQuantity: number | null;
  availability: string;
};
export type Variant = {
  sku: string; name: string; cents: number; color: string | null; description: string | null;
  images: string[]; available: number;
};

export async function crm<T>(path: string, options?: { body?: object; fresh?: boolean; checkout?: boolean }): Promise<T> {
  const base = process.env.OBRIYM_API_URL?.trim();
  const token = (options?.checkout ? process.env.EU_OBRIYM_CHECKOUT_TOKEN : process.env.OBRIYM_API_TOKEN)?.trim();
  if (!base || !token) throw new Error("EU catalog is not configured");
  const url = new URL(base);
  if (url.protocol !== "https:" && !(process.env.NODE_ENV !== "production" && url.hostname === "127.0.0.1")) {
    throw new Error("Invalid CRM URL");
  }
  url.pathname = url.pathname.replace(/\/$/, "").replace(/\/api\/v1$/, "") + "/api/v1/" + path;
  const write = options?.body !== undefined;
  const response = await fetch(url, {
    method: write ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: write ? JSON.stringify(options.body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
    ...(write || options?.fresh ? { cache: "no-store" } : { next: { revalidate: 120 } }),
  });
  if (!response.ok) throw new CrmError(response.status);
  return response.json() as Promise<T>;
}

export class CrmError extends Error {
  constructor(public readonly status: number) { super(`CRM returned ${status}`); }
}

export async function productVariant(sku: string, locale: Locale, fresh = false): Promise<Variant | null> {
  const model = assortment.find((entry) => entry.skus.includes(sku));
  const warehouse = process.env.OBRIYM_WAREHOUSE_ID?.trim();
  if (!model || !warehouse) return null;
  const { data } = await crm<{ data: CrmProduct }>(`products/sku/${encodeURIComponent(sku)}`, { fresh });
  if (data.sku !== sku || data.warehouseId !== warehouse || data.status !== "active" || !data.storefrontVisible) return null;
  const price = data.prices.find((entry) => entry.currency === "EUR")?.price;
  if (!price || !Number.isFinite(price) || price < 0.01) return null;
  const translation = data.translations?.find((entry) => entry.locale === locale);
  const english = data.translations?.find((entry) => entry.locale === "en");
  return {
    sku, name: model.names[locale], cents: Math.round(price * 100),
    color: translation?.color || english?.color || null,
    description: translation?.description || english?.description || null,
    images: data.images.map(({ url }) => url).filter((url) => /^https:\/\/(media\.on-gadget\.com|w99cualo4tspebtl\.public\.blob\.vercel-storage\.com)\//.test(url)),
    available: data.availability === "in_stock" ? Math.max(0, Math.min(data.availableQuantity ?? 0, 20)) : 0,
  };
}

export async function catalog(locale: Locale) {
  return (await Promise.all(assortment.map(async (model) => {
    const results = await Promise.allSettled(model.skus.map((sku) => productVariant(sku, locale)));
    const variants = results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []);
    return { id: model.id, name: model.names[locale], variants };
  }))).filter((model) => model.variants.length > 0);
}
