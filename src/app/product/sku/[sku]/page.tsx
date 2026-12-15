import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductPageContent } from "@/components/catalog/product-page-content";
import { getStoreProductBySku } from "@/lib/crm/catalog";
import { metaDescription } from "@/lib/seo/description";

export async function generateMetadata({ params }: PageProps<"/product/sku/[sku]">): Promise<Metadata> {
  const { sku } = await params;
  const product = await getStoreProductBySku(sku);
  const variantLabel = [product?.color, product?.size].filter(Boolean).join(" · ");
  return product ? {
    title: variantLabel ? `${product.name} — ${variantLabel}` : product.name,
    description: metaDescription(product.description),
    alternates: { canonical: `/product/sku/${encodeURIComponent(sku)}` },
    ...(product.images[0]?.url ? { openGraph: { type: "website", locale: "uk_UA", siteName: "Italino", images: [product.images[0].url] } } : {}),
  } : { title: "Товар" };
}

async function loadSku(params: PageProps<"/product/sku/[sku]">["params"]) {
  const { sku } = await params;
  const product = await getStoreProductBySku(sku);
  if (!product) notFound();
  return [product];
}

export default function SkuProductPage({ params }: PageProps<"/product/sku/[sku]">) {
  return <ProductPageContent variants={loadSku(params)} skuPage />;
}
