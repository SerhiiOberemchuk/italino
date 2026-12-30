import type { CartItem } from "@/lib/cart-item";
import { sellableQuantity } from "@/lib/catalog/variants";
import { getCartProducts } from "@/lib/crm/cart-products";
import { CrmError } from "@/lib/crm/client";
import { allowRequest, clientKey } from "@/lib/rate-limit";

const UNAVAILABLE = ["out_of_stock", "discontinued"];

/** Попередня звірка кошика. На оформленні сервер заново читає кожен SKU та вагу. */
export async function POST(request: Request) {
  if (!allowRequest(`cart:${clientKey(request)}`, 60)) {
    return Response.json({ error: "Забагато запитів. Спробуйте за хвилину." }, { status: 429 });
  }
  try {
    const body = await request.json().catch(() => null) as { items?: { sku?: unknown; quantity?: unknown; href?: unknown; weight?: unknown }[] } | null;
    if (!Array.isArray(body?.items) || body.items.length > 100 || body.items.some((line) => !line || typeof line.sku !== "string")) {
      return Response.json({ error: "Некоректний кошик." }, { status: 400 });
    }
    const normalized = body.items.map((line) => ({
      sku: typeof line.sku === "string" ? line.sku.slice(0, 120) : "",
      requested: Number(line.quantity), href: line.href, weight: line.weight,
    }));
    const products = await getCartProducts(normalized);
    const items: CartItem[] = normalized.flatMap(({ sku, requested }) => {
      const product = products.get(sku);
      if (
        !product || !sku
        || product.price === null
        || product.currency !== "UAH"
        || product.status !== "active"
        || UNAVAILABLE.includes(product.availability)
      ) return [];

      const sellable = sellableQuantity(product);
      const available = sellable === null ? 99 : sellable;
      const quantity = Math.min(Number.isInteger(requested) ? Math.max(1, requested) : 1, available, 99);
      if (!quantity) return [];

      const key = product.productGroupId ?? product.id;
      return [{
        productId: product.id,
        sku,
        name: product.name,
        image: product.images[0]?.url ?? null,
        price: product.price,
        currency: product.currency,
        color: product.color,
        size: product.size,
        quantity,
        href: `/product/${encodeURIComponent(key)}?sku=${encodeURIComponent(sku)}`,
        maxQuantity: sellable,
        weight: product.weight ?? null,
      }];
    });
    return Response.json({ items });
  } catch (error) {
    const status = error instanceof CrmError && error.status === 429 ? 429 : 503;
    return Response.json({ error: "Не вдалося перевірити кошик." }, { status });
  }
}
