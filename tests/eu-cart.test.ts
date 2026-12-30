import { beforeEach, describe, expect, it, vi } from "vitest";
import { POST as quote } from "../storefronts/eu/src/app/api/cart/route";
import { POST as checkout } from "../storefronts/eu/src/app/api/checkout/route";
import { assortment } from "../storefronts/eu/src/lib/assortment";
import { afterPurchase, beginAttempt, finishAttempt, pendingAttempt } from "../storefronts/eu/src/lib/cart";
import { catalog, readVariants } from "../storefronts/eu/src/lib/catalog";
import { languages, type Locale } from "../storefronts/eu/src/lib/messages";

const sku = assortment[0].skus[0];
const id = "italino-eu-11111111-2222-4333-8444-555555555555";
const site = "https://shop.example";
const locales = Object.keys(languages) as Locale[];
const product = {
  sku, status: "active", storefrontVisible: true, availability: "in_stock", availableQuantity: 3,
  prices: [{ currency: "EUR", price: 14.99 }],
  translations: [{ locale: "en", color: "red", description: "long description" }],
  images: [{ url: "https://media.on-gadget.com/first.jpg" }, { url: "https://media.on-gadget.com/second.jpg" }],
};
const request = (body: object) => new Request(site, {
  method: "POST", headers: { origin: site }, body: JSON.stringify(body),
});

function configureCheckout() {
  vi.stubEnv("EU_OBRIYM_CHECKOUT_TOKEN", "test-checkout");
  vi.stubEnv("EU_ITALY_CHECKOUT", JSON.stringify({
    seller: "Test", shippingCents: 500, siteUrl: site,
    delivery: Object.fromEntries(locales.map((locale) => [locale, "2–3"])),
    policies: Object.fromEntries(locales.map((locale) => [locale, { terms: site, returns: site, privacy: site }])),
  }));
}

beforeEach(() => {
  vi.stubEnv("OBRIYM_API_TOKEN", "test-catalog");
  vi.stubEnv("OBRIYM_API_URL", "https://crm.example");
  vi.stubEnv("EU_OBRIYM_CHECKOUT_TOKEN", "");
  vi.stubEnv("EU_ITALY_CHECKOUT", "");
});

describe("nested EU storefront", () => {
  it.each(locales)("reads just the selected SKU and returns compact %s data", async (locale) => {
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => Response.json({ data: product }));
    vi.stubGlobal("fetch", fetcher);
    expect(await (await quote(request({ locale, skus: [] }))).json()).toEqual({ variants: [] });
    expect(fetcher).not.toHaveBeenCalled();
    const response = await quote(request({ locale, skus: [sku, sku, "unknown"] }));
    expect(await response.json()).toEqual({ variants: [{
      sku, name: assortment[0].names[locale], available: 3, cents: 1499, color: "red", image: product.images[0].url,
    }] });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher.mock.calls[0][0].pathname).toBe(`/api/v1/products/sku/${sku}`);
    expect(fetcher.mock.calls[0][1].cache).toBe("no-store");
    expect(response.headers.get("cache-control")).toContain("no-store");
  });

  it("distinguishes a partial outage, a missing SKU and an unavailable quote", async () => {
    vi.stubGlobal("fetch", async (url: URL) => url.pathname.endsWith(sku)
      ? Response.json({ data: product }) : new Response(null, { status: 503 }));
    const collection = await catalog("it");
    expect(collection.failed).toBe(true);
    expect(collection.models).toHaveLength(1);
    expect((await quote(request({ locale: "it", skus: assortment[0].skus }))).status).toBe(503);
    vi.stubGlobal("fetch", async () => new Response(null, { status: 404 }));
    expect(await readVariants([sku], "it")).toEqual({ failed: false, variants: [] });
    vi.stubGlobal("fetch", async () => Response.json({ data: {} }));
    expect(await readVariants([sku], "it")).toEqual({ failed: true, variants: [] });
  });

  it("can resume a reserved order before loading inventory on reload or resubmission", async () => {
    configureCheckout();
    const fetcher = vi.fn<(url: URL, init: RequestInit) => Promise<Response>>(async () => Response.json({
      data: { externalId: id, currency: "EUR", status: "pending" },
    }));
    vi.stubGlobal("fetch", fetcher);
    const expected = { order: `/fr/order/${id}`, cancelled: false };
    expect(await (await quote(request({ locale: "fr", pendingId: id, skus: [sku] }))).json()).toEqual(expected);
    const response = await checkout(request({
      id, locale: "fr", retry: true, shippingCents: 500, items: [{ sku, quantity: 1, cents: 1499 }],
      customer: { firstName: "A", lastName: "B", email: "ab@example.com", phone: "123456789",
        line1: "A", city: "Roma", postalCode: "00100", region: "RM", accepted: "yes" },
    }));
    expect(await response.json()).toEqual(expected);
    expect(fetcher).toHaveBeenCalledTimes(2);
    for (const [url, options] of fetcher.mock.calls) {
      expect(url.pathname).toBe(`/api/v1/orders/${id}`);
      expect(options.method).toBe("GET");
      expect(options.cache).toBe("no-store");
    }
  });

  it("keeps an ambiguous attempt when a status lookup fails", async () => {
    configureCheckout();
    const fetcher = vi.fn(async () => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    expect((await quote(request({ locale: "en", pendingId: id, skus: [sku] }))).status).toBe(503);
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("persists one attempt across reload and only removes its own purchased quantities once", () => {
    const lines = [{ sku, lineId: "initial", quantity: 2 }];
    const attempt = beginAttempt(lines);
    expect(pendingAttempt()).toEqual({ id: attempt.id, lines });
    expect(beginAttempt(lines)).toEqual({ id: attempt.id, retry: true });
    const remove = vi.fn(() => true);
    finishAttempt(id, false, remove);
    expect(remove).not.toHaveBeenCalled();
    finishAttempt(attempt.id, false, remove);
    finishAttempt(attempt.id, false, remove);
    expect(remove).toHaveBeenCalledExactlyOnceWith(lines);
    expect(pendingAttempt()).toBeNull();
    const added = { sku: "other", quantity: 2 };
    expect(afterPurchase([{ ...lines[0], quantity: 3 }, added], lines)).toEqual([{ ...lines[0], quantity: 1 }, added]);
    expect(afterPurchase([{ sku, quantity: 2, lineId: "new" }], lines)).toEqual([{ sku, quantity: 2, lineId: "new" }]);
  });
});
