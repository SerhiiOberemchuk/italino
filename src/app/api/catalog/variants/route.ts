import { getProductVariants, getStoreProductBySku } from "@/lib/crm/catalog";

export async function GET(request: Request) {
  const key = new URL(request.url).searchParams.get("key") ?? "";
  if (key === "." || key === ".." || !/^[a-z0-9._-]{1,120}$/i.test(key)) {
    return Response.json({ error: "INVALID_PRODUCT" }, { status: 400 });
  }

  try {
    let variants = await getProductVariants(key);
    if (!variants.length) {
      const product = await getStoreProductBySku(key);
      if (product) variants = [product];
    }
    return Response.json({ variants }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "PRODUCT_UNAVAILABLE" }, { status: 503 });
  }
}
