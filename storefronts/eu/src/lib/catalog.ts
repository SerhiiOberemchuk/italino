import "server-only";
import { assortment } from "./assortment";
import type { Locale } from "./messages";

type Translation = { locale: string; description: string | null; color: string | null };
type CrmProduct = {
  sku: string; status: string; storefrontVisible: boolean;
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
    ...(write || options?.fresh || options?.checkout
      ? { cache: "no-store" as const }
      : { cache: "force-cache" as const, next: { revalidate: 120 } }),
  });
  if (!response.ok) throw new CrmError(response.status);
  return response.json() as Promise<T>;
}

export class CrmError extends Error {
  constructor(public readonly status: number) { super(`CRM returned ${status}`); }
}

export async function productVariant(sku: string, locale: Locale, fresh = false): Promise<Variant | null> {
  const model = assortment.find((entry) => entry.skus.includes(sku));
  if (!model) return null;
  let data: CrmProduct;
  try {
    ({ data } = await crm<{ data: CrmProduct }>(`products/sku/${encodeURIComponent(sku)}`, { fresh }));
  } catch (error) {
    if (error instanceof CrmError && error.status === 404) return null;
    throw error;
  }
  if (!data || data.sku !== sku || typeof data.status !== "string" || typeof data.storefrontVisible !== "boolean") {
    throw new CrmError(502);
  }
  if (data.status !== "active" || !data.storefrontVisible) return null;
  if (!Array.isArray(data.prices) || !Array.isArray(data.images) || typeof data.availability !== "string"
    || (data.availableQuantity !== null && !Number.isFinite(data.availableQuantity))) throw new CrmError(502);
  const price = data.prices.find((entry) => entry.currency === "EUR")?.price;
  if (!price || !Number.isFinite(price) || price < 0.01) return null;
  const translation = data.translations?.find((entry) => entry.locale === locale);
  const english = data.translations?.find((entry) => entry.locale === "en");
  return {
    sku, name: model.names[locale], cents: Math.round(price * 100),
    color: translation?.color || english?.color || null,
    description: translation?.description || english?.description || null,
    images: data.images.map(({ url }) => url).filter((url) => /^https:\/\/(media\.on-gadget\.com\/|w99cualo4tspebtl\.public\.blob\.vercel-storage\.com\/workspaces\/tbjcDiJpZCs065xbRAjUi0kiZBVS0d3O\/products\/)/.test(url)),
    available: data.availability === "in_stock" ? Math.max(0, Math.min(data.availableQuantity ?? 0, 20)) : 0,
  };
}

export async function readVariants(skus: string[], locale: Locale, fresh = false) {
  const results = await Promise.allSettled(skus.map((sku) => productVariant(sku, locale, fresh)));
  return {
    variants: results.flatMap((result) => result.status === "fulfilled" && result.value ? [result.value] : []),
    failed: results.some((result) => result.status === "rejected"),
  };
}

export async function catalog(locale: Locale) {
  const { variants, failed } = await readVariants(assortment.flatMap((model) => model.skus), locale);
  const models = assortment.map((model) => ({
    id: model.id, name: model.names[locale], variants: variants.filter(({ sku }) => model.skus.includes(sku)),
  })).filter((model) => model.variants.length > 0);
  return { models, failed };
}
