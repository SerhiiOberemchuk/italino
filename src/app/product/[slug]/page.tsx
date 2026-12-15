import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductPageContent } from "@/components/catalog/product-page-content";
import { getProductVariants, getStoreProductBySku } from "@/lib/crm/catalog";
import { metaDescription } from "@/lib/seo/description";

type ProductResult = { variants: Awaited<ReturnType<typeof getProductVariants>>; skuPage: boolean };

/** Model keys keep their current URLs. Only an unknown model key is tried as an exact SKU. */
async function resolveProduct(slug: string): Promise<ProductResult | null> {
  const variants = await getProductVariants(slug);
  if (variants.length) return { variants, skuPage: false };

  const product = await getStoreProductBySku(slug);
  return product ? { variants: [product], skuPage: true } : null;
}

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

async function loadProduct(params: PageProps<"/product/[slug]">["params"]): Promise<ProductResult> {
  const { slug } = await params;
  const result = await resolveProduct(slug);
  if (!result) notFound();
  return result;
}

async function ProductContent({ params }: Pick<PageProps<"/product/[slug]">, "params">) {
  const product = await loadProduct(params);
  return (
    <ProductPageContent
      variants={Promise.resolve(product.variants)}
      skuPage={product.skuPage}
    />
  );
}

export default function ProductPage({ params }: PageProps<"/product/[slug]">) {
  return <Suspense fallback={<main aria-busy="true">Завантажуємо товар…</main>}><ProductContent params={params} /></Suspense>;
}
