import type { Metadata } from "next";
import { catalogBrands } from "./dictionaries";
import { catalogCanonical } from "@/lib/seo/catalog-url";
import { CatalogResults, CatalogResultsSlot, type CatalogSearchParams } from "./catalog-results";

export async function generateMetadata({ searchParams }: PageProps<"/catalog">): Promise<Metadata> {
  const params = await searchParams;
  const requestedBrand = typeof params.brand === "string" ? params.brand : "";
  const brand = requestedBrand ? (await catalogBrands().catch(() => [])).find((item) => item.name === requestedBrand) : undefined;
  return {
    title: brand ? `${brand.name} — каталог товарів` : "Каталог",
    description: brand ? `Товари ${brand.name} в Italino: моделі, кольори, розміри та актуальні ціни.` : "Одяг, сумки, аксесуари та інші товари з каталогу Italino. Обирайте моделі, кольори й розміри.",
    alternates: { canonical: catalogCanonical("/catalog", params) },
  };
}

async function Results({ searchParams }: { searchParams: Promise<CatalogSearchParams> }) {
  return <CatalogResults params={await searchParams} basePath="/catalog" />;
}

/** Шапка й фільтри — у `layout.tsx`; сторінка рендерить лише результати. */
export default function CatalogPage({ searchParams }: PageProps<"/catalog">) {
  return (
    <CatalogResultsSlot>
      <Results searchParams={searchParams} />
    </CatalogResultsSlot>
  );
}
