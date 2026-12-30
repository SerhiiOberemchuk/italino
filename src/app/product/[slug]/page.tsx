import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import { ProductPageContent } from "@/components/catalog/product-page-content";
import { resolveProductPage } from "@/lib/catalog/resolve-product";
import { metaDescription } from "@/lib/seo/description";

const resolveProduct = cache(async (key: string) => {
  await connection();
  return resolveProductPage(key);
});

export async function generateMetadata({ params }: PageProps<"/product/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const result = await resolveProduct(slug);
  const product = result?.variants[0];
  const variantLabel = result?.skuPage ? [product?.color, product?.size].filter(Boolean).join(" · ") : "";
  return product ? {
    title: variantLabel ? `${product.name} — ${variantLabel}` : product.name,
    description: metaDescription(product.description),
    alternates: { canonical: result.skuPage ? `/product/sku/${encodeURIComponent(slug)}` : `/product/${encodeURIComponent(slug)}` },
    ...(product.images[0]?.url ? { openGraph: { type: "website", locale: "uk_UA", siteName: "Italino", images: [product.images[0].url] } } : {}),
  } : { title: "Товар" };
}

async function ModelContent({ params }: PageProps<"/product/[slug]">) {
  const result = await resolveProduct((await params).slug);
  if (!result) {
    if (process.env.CRM_METRICS === "1") console.info("[CRM product missing]", { route: "model" });
    notFound();
  }
  return <ProductPageContent {...result} />;
}

export default function ProductPage(props: PageProps<"/product/[slug]">) {
  return <Suspense fallback={<ProductPageContent />}><ModelContent {...props} /></Suspense>;
}
