import { cache, Suspense } from "react";
import { after, connection } from "next/server";
import { validSku } from "@/lib/crm/products";
import { hasStoreModelKey, keyHint, rememberKey } from "@/lib/crm/model-keys";
import { allowRequest } from "@/lib/rate-limit";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductPageContent } from "@/components/catalog/product-page-content";
import { getStoreProductBySku } from "@/lib/crm/catalog";
import { metaDescription } from "@/lib/seo/description";

const readSku = cache(async (sku: string) => {
  await connection();
  if (validSku(sku) && !keyHint(sku) && allowRequest("product:alias", 12)) {
    // У прямого SKU власна канонічна адреса. Перевірка сумісності зі старим
    // шляхом не затримує її та не впливає на доступність товару.
    const probe = hasStoreModelKey(sku).then(
      (exists) => rememberKey(sku, exists ? "model" : "sku"),
      () => undefined,
    );
    after(() => probe);
  }
  return getStoreProductBySku(sku);
});

export async function generateMetadata({ params }: PageProps<"/product/sku/[sku]">): Promise<Metadata> {
  const { sku } = await params;
  const product = await readSku(sku);
  const variantLabel = [product?.color, product?.size].filter(Boolean).join(" · ");
  return product ? {
    title: variantLabel ? `${product.name} — ${variantLabel}` : product.name,
    description: metaDescription(product.description),
    alternates: { canonical: `/product/sku/${encodeURIComponent(sku)}` },
    ...(product.images[0]?.url ? { openGraph: { type: "website", locale: "uk_UA", siteName: "Italino", images: [product.images[0].url] } } : {}),
  } : { title: "Товар" };
}

async function SkuContent({ params }: PageProps<"/product/sku/[sku]">) {
  const product = await readSku((await params).sku);
  if (!product) {
    if (process.env.CRM_METRICS === "1") console.info("[CRM product missing]", { route: "sku" });
    notFound();
  }
  return <ProductPageContent variants={[product]} skuPage />;
}

export default function SkuProductPage(props: PageProps<"/product/sku/[sku]">) {
  return <Suspense fallback={<ProductPageContent />}><SkuContent {...props} /></Suspense>;
}
