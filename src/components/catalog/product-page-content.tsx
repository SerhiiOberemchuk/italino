import Link from "next/link";
import { Suspense } from "react";
import { BuyBox } from "@/components/catalog/buy-box";
import { ProductGallery, ProductGallerySkeleton } from "@/components/catalog/product-gallery";
import { VariantSelectionProvider } from "@/components/catalog/variant-selection";
import { galleryFor, isPurchasable, variantAxes } from "@/lib/catalog/variants";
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

/**
 * Наявність для Google — те саме правило, що й у кнопки «У кошик»: артикул,
 * який не можна купити, не видається за передзамовлення. Купити можна, але не
 * зі складу (під замовлення, передзамовлення) — PreOrder, як і було.
 */
function schemaAvailability(variant: CrmProduct): string {
  if (!isPurchasable(variant)) {
    return variant.availability === "discontinued" ? "https://schema.org/Discontinued" : "https://schema.org/OutOfStock";
  }
  return variant.availability === "in_stock" ? "https://schema.org/InStock" : "https://schema.org/PreOrder";
}

function attributeLinkLabel(name: string): string {
  return name.toLocaleLowerCase("uk").includes("техніч") ? "Технічний лист" : "Відкрити посилання";
}

type Variants = Promise<CrmProduct[]>;

async function ProductCrumb({ variants }: { variants: Variants }) {
  return <span>{(await variants)[0].name}</span>;
}

async function ProductTitle({ variants, skuPage }: { variants: Variants; skuPage: boolean | Promise<boolean> }) {
  const lead = (await variants)[0];
  const variantLabel = (await skuPage) ? [lead.color, lead.size].filter(Boolean).join(" · ") : "";
  return (
    <>
      <p className={styles.brand}>{lead.brand?.name}</p>
      <h1>{lead.name}</h1>
      {variantLabel ? <p className={styles.lineMeta}>{variantLabel}</p> : null}
    </>
  );
}

async function ProductSpecs({ variants }: { variants: Variants }) {
  const lead = (await variants)[0];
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

async function ProductJsonLd({ variants: variantsPromise, skuPage }: { variants: Variants; skuPage: boolean | Promise<boolean> }) {
  const allVariants = await variantsPromise;
  // Google вимагає `offers` у кожного варіанта ProductGroup, тож артикул без
  // ціни в розмітку не йде. Модель, де ціни немає ніде, лишається без розмітки:
  // неповна дає критичну помилку в Search Console замість картки товару.
  const variants = allVariants.filter((variant) => variant.price !== null);
  if (!variants.length) return null;

  const lead = allVariants[0];
  const axes = variantAxes(variants);
  const offerPolicies = offerPolicyReferences(publicSiteUrl());

  if (await skuPage) {
    const variant = variants[0];
    const url = variant.sku ? new URL(`/product/sku/${encodeURIComponent(variant.sku)}`, publicSiteUrl()).toString() : undefined;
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

  // ProductGroup, а не Product: модель — це кілька офіційних артикулів
  // (`hasVariant`), і саме так CRM зберігає її — один рядок на «колір × розмір».
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: lead.name,
    description: lead.description,
    productGroupID: lead.productGroupId ?? lead.id,
    brand: lead.brand?.name ? { "@type": "Brand", name: lead.brand.name } : undefined,
    variesBy: [
      ...(axes.colors.length > 0 ? ["https://schema.org/color"] : []),
      ...(axes.hasSizes ? ["https://schema.org/size"] : []),
    ],
    hasVariant: variants.map((variant) => ({
      "@type": "Product",
      name: variant.name,
      sku: variant.sku ?? undefined,
      color: variant.color ?? undefined,
      size: variant.size ?? undefined,
      // Та сама галерея, що й на сторінці: артикул без власних фото бере фото
      // сусіднього розміру, а не лишає `image` порожнім.
      image: galleryFor(allVariants, variant),
      offers: {
        "@type": "Offer",
        priceCurrency: variant.currency,
        price: variant.price,
        availability: schemaAvailability(variant),
        url: variant.sku ? new URL(`/product/${encodeURIComponent(lead.productGroupId ?? lead.id)}?sku=${encodeURIComponent(variant.sku)}`, publicSiteUrl()).toString() : undefined,
        ...offerPolicies,
      },
    })),
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />;
}

/**
 * Структура сторінки — крихти, сітка, блок доставки — віддається одразу.
 * Усе, що залежить від моделі, чекає на спільний проміс варіантів у власному
 * `<Suspense>` зі скелетоном тієї самої геометрії.
 */
export function ProductPageContent({ variants, skuPage = false }: { variants: Variants; skuPage?: boolean | Promise<boolean> }) {
  return (
    <main className={`wrap ${styles.page}`}>
      <nav className={styles.crumbs} aria-label="Навігаційний шлях">
        <Link href="/">Головна</Link><span aria-hidden="true">/</span>
        <Link href="/catalog">Каталог</Link><span aria-hidden="true">/</span>
        <Suspense fallback={<Skeleton width="16em" />}>
          <ProductCrumb variants={variants} />
        </Suspense>
      </nav>

      <VariantSelectionProvider variants={variants}>
        <div className={styles.product}>
          <Suspense fallback={<ProductGallerySkeleton />}>
            <ProductGallery />
          </Suspense>

          <section className={styles.details}>
            <Suspense fallback={<ProductTitleSkeleton />}>
              <ProductTitle variants={variants} skuPage={skuPage} />
            </Suspense>
            <Suspense fallback={<BuyBoxSkeleton />}>
              <BuyBox />
            </Suspense>
            <div className={styles.infoBox}>
              <strong>Найближча відправка — <NextDispatchDate fallback={SCHEDULE_COPY.dispatchOn} />.</strong><br />
              Отримання Новою Поштою — {SCHEDULE_COPY.transit} після відправки, зазвичай {SCHEDULE_COPY.arrivalOn}.
              <FreeShippingNote />
            </div>
            <Suspense fallback={<ProductSpecsSkeleton />}>
              <ProductSpecs variants={variants} />
            </Suspense>
          </section>
        </div>
      </VariantSelectionProvider>

      <Suspense fallback={null}>
        <ProductJsonLd variants={variants} skuPage={skuPage} />
      </Suspense>
    </main>
  );
}
