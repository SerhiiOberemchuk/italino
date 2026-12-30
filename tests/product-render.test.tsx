import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { VariantSelectionProvider } from "@/components/catalog/variant-selection";
import type { StoreVariant } from "@/lib/catalog/store-variant";
import { galleryFor } from "@/lib/catalog/variants";
import { offerPolicyReferences } from "@/lib/seo/merchant-policies";

const origin = new URL("https://italino.test");
const schema = {
  description: "Бавовна </script><script>test</script>",
  brand: "Brand",
  urlPrefix: new URL("/product/Model?sku=", origin).href,
  offerPolicies: offerPolicyReferences(origin),
};
const variants = Array.from({ length: 84 }, (_, i): StoreVariant => ({
  id: String(i), productGroupId: "Model", name: "Футболка",
  sku: i === 1 ? "A'B/1" : "SKU-" + i, size: String(i % 7), color: String(Math.floor(i / 7)),
  price: i === 0 ? null : i + 0.25, currency: "UAH", compareAtPrice: null,
  stock: 5, availableQuantity: i % 2, availability: "in_stock",
  images: i % 7 === 0 && i < 77 ? [{url: "https://media.test/" + i}] : [],
}));

function render(rows: StoreVariant[]) {
  const html = renderToStaticMarkup(
    <VariantSelectionProvider variants={rows} schema={schema}>
      <h1>Футболка</h1>
    </VariantSelectionProvider>,
  );
  return new DOMParser().parseFromString(html, "text/html");
}

describe("server-rendered product schema", () => {
  it("preserves every priced SKU, policy, canonical URL and gallery in initial HTML", () => {
    const page = render(variants);
    expect(page.querySelectorAll("script")).toHaveLength(1);
    const data = JSON.parse(page.querySelector('script[type="application/ld+json"]')!.textContent!);
    expect(data).toMatchObject({
      "@type": "ProductGroup", productGroupID:"Model", description:schema.description,
      variesBy:["https://schema.org/color", "https://schema.org/size"],
    });
    expect(data.hasVariant).toHaveLength(83);
    for (const [index, variant] of variants.slice(1).entries()) {
      expect(data.hasVariant[index]).toMatchObject({
        sku: variant.sku, color:variant.color, size:variant.size, image:galleryFor(variants,variant),
        offers:{
          url: new URL("/product/Model?sku=" + encodeURIComponent(variant.sku!), origin).href,
          price:variant.price, priceCurrency:"UAH",
          availability:variant.availableQuantity ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          ...schema.offerPolicies,
        },
      });
    }
  });
  it("omits markup when every price is missing", () => {
    expect(render([variants[0]]).querySelector("script")).toBeNull();
  });
});
