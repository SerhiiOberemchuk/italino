import { storeVariant } from "@/lib/catalog/store-variant";
import { allowRequest, clientKey } from "@/lib/rate-limit";
import { resolveStoreProduct } from "@/lib/catalog/resolve-product";

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (key === "." || key === ".." || !/^[a-z0-9._-]{1,120}$/i.test(key)) {
    return Response.json({ error: "INVALID_PRODUCT" }, { status: 400 });
  }

  if (!allowRequest(`variants:${clientKey(request)}`, 60)) {
    return Response.json({ error: "RATE_LIMITED" }, { status: 429 });
  }
  try {
    const variants = (await resolveStoreProduct(key))?.variants ?? [];
    return Response.json({ variants: variants.map((item) => storeVariant(item, true)) }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "PRODUCT_UNAVAILABLE" }, { status: 503 });
  }
}
