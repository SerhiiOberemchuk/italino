import { schemaAvailability, storeVariant } from "@/lib/catalog/store-variant";
import Link from "next/link";
import { Suspense } from "react";
import { BuyBox } from "@/components/catalog/buy-box";
import { ProductGallery, ProductGallerySkeleton } from "@/components/catalog/product-gallery";
import { VariantSelectionProvider } from "@/components/catalog/variant-selection";
import { galleryFor } from "@/lib/catalog/variants";
import type { CrmProduct } from "@/lib/crm/types";
import { getFreeShippingThreshold } from "@/lib/crm/catalog";
import { formatThreshold } from "@/lib/shipping/free-shipping";
import { SCHEDULE_COPY } from "@/lib/shipping/schedule";
import { NextDispatchDate } from "@/components/home/dispatch-clock";
import {
  BuyBoxSkeleton,
  ProductSpecsSkeleton,
  ProductTitleSkeleton,
} from "@/components/catalog/product-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { offerPolicyReferences } from "@/lib/seo/merchant-policies";
import { publicSiteUrl } from "@/lib/site-url";
import styles from "@/app/shop.module.css";

function externalUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

function attributeLinkLabel(name: string): string {
  return name.toLocaleLowerCase("uk").includes("техніч") ? "Технічний лист" : "Відкрити посилання";
}

type Variants = CrmProduct[];

function ProductTitle({ variants, skuPage }: { variants: Variants; skuPage: boolean }) {
  const lead = variants[0];
  const variantLabel = (skuPage) ? [lead.color, lead.size].filter(Boolean).join(" · ") : "";
  return (
    <>
      <p className={styles.brand}>{lead.brand?.name}</p>
      <h1>{lead.name}</h1>
      {variantLabel ? <p className={styles.lineMeta}>{variantLabel}</p> : null}
    </>
  );
}

function ProductSpecs({ variants }: { variants: Variants }) {
  const lead = variants[0];
  const attributes = lead.attributes ?? [];
  return (
    <>
      {lead.description ? <p className={styles.description}>{lead.description}</p> : null}
      {attributes.length ? (
        <table className={styles.specs}>
          <tbody>
            {attributes.map((a) => {
              const url = externalUrl(a.value);
              return (
                <tr key={`${a.name}-${a.value}`}>
                  <th scope="row">{a.name}</th>
                  <td>
                    {url
                      ? <a href={url} target="_blank" rel="noreferrer">{attributeLinkLabel(a.name)}</a>
                      : <>{a.value}{a.unit ? ` ${a.unit}` : ""}</>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </>
  );
}

async function FreeShippingNote() {
  const freeFrom = await getFreeShippingThreshold();
  return <><br />Доставка з Італії: 1,50 €/кг, мінімум 7 €. {freeFrom !== null ? `Від ${formatThreshold(freeFrom)} у товарах доставка безкоштовна. ` : ""}Нову пошту оплачуємо ми.</>;
}

function ProductSkuJsonLd({ variants: allVariants }: { variants: Variants }) {
  const variant = allVariants.find((row) => row.price !== null);
  if (!variant) return null;
  const siteUrl = publicSiteUrl();
  const offerPolicies = offerPolicyReferences(siteUrl);
  const url = variant.sku ? new URL(`/product/sku/${encodeURIComponent(variant.sku)}`, siteUrl).toString() : undefined;
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: variant.name,
    description: variant.description,
    sku: variant.sku,
    color: variant.color ?? undefined,
    size: variant.size ?? undefined,
    brand: variant.brand?.name ? { "@type": "Brand", name: variant.brand.name } : undefined,
    image: galleryFor(allVariants, variant),
    offers: {
      "@type": "Offer",
      priceCurrency: variant.currency,
      price: variant.price,
      availability: schemaAvailability(variant),
      url,
      ...offerPolicies,
    },
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />;
}

function groupSchema(lead: CrmProduct) {
  const siteUrl = publicSiteUrl();
  return {
    description: lead.description,
    brand: lead.brand?.name,
    urlPrefix: new URL(`/product/${encodeURIComponent(lead.productGroupId ?? lead.id)}?sku=`, siteUrl).href,
    offerPolicies: offerPolicyReferences(siteUrl),
  };
}

/** Та сама сітка для першого кадру й готового товару. Межа сторінки обробляє
 * notFound один раз, до передачі даних у клієнтський компонент. */
export function ProductPageContent({ variants, skuPage = false }: { variants?: Variants; skuPage?: boolean }) {
  const grid = (
    <div className={styles.product}>
      {variants ? <Suspense fallback={<ProductGallerySkeleton />}><ProductGallery /></Suspense>
        : <ProductGallerySkeleton />}
      <section className={styles.details}>
        {variants ? <ProductTitle variants={variants} skuPage={skuPage} /> : <ProductTitleSkeleton />}
        {variants ? <Suspense fallback={<BuyBoxSkeleton />}><BuyBox /></Suspense> : <BuyBoxSkeleton />}
        <div className={styles.infoBox}>
          <strong>Найближча відправка — <NextDispatchDate fallback={SCHEDULE_COPY.dispatchOn} />.</strong><br />
          Отримання Новою Поштою — {SCHEDULE_COPY.transit} після відправки, зазвичай {SCHEDULE_COPY.arrivalOn}.
          {variants ? <Suspense fallback={null}><FreeShippingNote /></Suspense>
            : <><br /><Skeleton width="84%" /><br /><Skeleton width="55%" /></>}
        </div>
        {variants ? <ProductSpecs variants={variants} /> : <ProductSpecsSkeleton />}
      </section>
    </div>
  );
  return (
    <main className={`wrap ${styles.page}`} aria-busy={!variants || undefined}>
      <nav className={styles.crumbs} aria-label="Навігаційний шлях">
        <Link href="/">Головна</Link><span aria-hidden="true">/</span>
        <Link href="/catalog">Каталог</Link><span aria-hidden="true">/</span>
        {variants ? <span>{variants[0].name}</span> : <Skeleton width="16em" />}
      </nav>
      {variants
        ? <VariantSelectionProvider
            variants={variants.map((row) => storeVariant(row))}
            schema={skuPage ? undefined : groupSchema(variants[0])}
          >{grid}</VariantSelectionProvider>
        : grid}
      {variants && skuPage ? <ProductSkuJsonLd variants={variants} /> : null}
    </main>
  );
}
