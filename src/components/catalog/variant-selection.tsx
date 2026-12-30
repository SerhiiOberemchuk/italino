"use client";

import { createContext, memo, useContext, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { schemaAvailability, type StoreVariant } from "@/lib/catalog/store-variant";
import type { offerPolicyReferences } from "@/lib/seo/merchant-policies";
import { pickVariant } from "@/lib/catalog/variants";

/**
 * Обраний артикул моделі — спільний стан галереї й BuyBox. Живе тут, а не в
 * BuyBox, бо галерея й ціна/розмір мають реагувати на той самий вибір
 * незалежно одне від одного. React Compiler сам мемоізує значення контексту —
 * ручний `useMemo`/`useCallback` тут зайвий.
 */
type VariantSelectionContextValue = {
  variants: StoreVariant[];
  /** Артикул, який обрали на сторінці; `null` — діє `?sku=` з адреси. */
  chosenSku: string | null;
  select: (sku: string) => void;
};

const VariantSelectionContext = createContext<VariantSelectionContextValue | null>(null);

type GroupSchema = {
  description: string | null;
  brand?: string | null;
  urlPrefix: string;
  offerPolicies: ReturnType<typeof offerPolicyReferences>;
};

/** JSON-LD рендериться у початковому HTML на сервері. Для гідрації достатньо
 * рядків галереї й купівлі, без другої копії повної розмітки у потоці RSC.
 * Зміна обраного розміру не змінює перелік пропозицій. */
const ProductGroupJsonLd = memo(function ProductGroupJsonLd({
  variants: allVariants, schema,
}: { variants: StoreVariant[]; schema: GroupSchema }) {
  const variants = allVariants.filter((row) => row.price !== null);
  if (!variants.length) return null;
  const lead = allVariants[0];

  // galleryFor для всіх SKU за один прохід. Навіть рядок без ціни може
  // мати перше фото кольору. Спільну галерею будуємо лише за потреби.
  const byColor = new Map<string, StoreVariant["images"]>();
  for (const { color, images } of allVariants) {
    if (color && images.length && !byColor.has(color)) byColor.set(color, images);
  }
  const needsFallback = variants.some((row) => !row.images.length && (!row.color || !byColor.has(row.color)));
  const fallback = needsFallback
    ? [...new Set(allVariants.flatMap((item) => item.images.map(({ url }) => url)))]
    : [];
  function imagesFor(row: StoreVariant) {
    const images = row.images.length ? row.images : row.color ? byColor.get(row.color) : null;
    return images ? images.map(({ url }) => url) : fallback;
  }

  // ProductGroup, а не Product: модель — це кілька офіційних артикулів
  // (`hasVariant`), і саме так CRM зберігає її — один рядок на «колір × розмір».
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "ProductGroup",
    name: lead.name,
    description: schema.description,
    productGroupID: lead.productGroupId ?? lead.id,
    brand: schema.brand ? { "@type": "Brand", name: schema.brand } : undefined,
    variesBy: [
      ...(variants.some((row) => row.color?.trim()) ? ["https://schema.org/color"] : []),
      ...(variants.some((row) => row.size) ? ["https://schema.org/size"] : []),
    ],
    hasVariant: variants.map((variant) => ({
      "@type": "Product",
      name: variant.name,
      sku: variant.sku ?? undefined,
      color: variant.color ?? undefined,
      size: variant.size ?? undefined,
      // Та сама галерея, що й на сторінці: артикул без власних фото бере фото
      // сусіднього розміру, а не лишає `image` порожнім.
      image: imagesFor(variant),
      offers: {
        "@type": "Offer",
        priceCurrency: variant.currency,
        price: variant.price,
        availability: schemaAvailability(variant),
        url: variant.sku ? schema.urlPrefix + encodeURIComponent(variant.sku).replace(/'/g, "%27") : undefined,
        ...schema.offerPolicies,
      },
    })),
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />;
});

export function VariantSelectionProvider({
  variants,
  schema,
  children,
}: {
  variants: StoreVariant[];
  schema?: GroupSchema;
  children: ReactNode;
}) {
  const [chosenSku, setChosenSku] = useState<string | null>(null);

  function select(nextSku: string) {
    setChosenSku(nextSku);
    // Нативний replaceState, а не router.replace: Next синхронізує його з
    // useSearchParams, а навігація роутера на кожен клік по кольору ходила б
    // на сервер по ту саму сторінку. Решта параметрів (utm_* з реклами)
    // лишається — переписується лише sku.
    const params = new URLSearchParams(window.location.search);
    params.set("sku", nextSku);
    window.history.replaceState(null, "", `?${params.toString()}`);
  }

  return (
    <VariantSelectionContext.Provider value={{ variants, chosenSku, select }}>
      {children}
      {schema ? <ProductGroupJsonLd variants={variants} schema={schema} /> : null}
    </VariantSelectionContext.Provider>
  );
}

/**
 * `?sku=` у адресному рядку — обраний варіант можна надіслати посиланням.
 * Хук читає `useSearchParams()`, тому компонент, що його
 * викликає, мусить лежати у власному `<Suspense>`.
 */
export function useVariantSelection(): { variants: StoreVariant[]; selected: StoreVariant; select: (sku: string) => void } {
  const context = useContext(VariantSelectionContext);
  if (!context) throw new Error("useVariantSelection: немає VariantSelectionProvider вище по дереву");
  const variants = context.variants;
  const searchParams = useSearchParams();
  const selected = pickVariant(variants, { sku: context.chosenSku ?? searchParams.get("sku") });
  return { variants, selected, select: context.select };
}
