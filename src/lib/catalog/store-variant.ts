import type { CrmProduct } from "@/lib/crm/types";
import { isPurchasable } from "./variants";

/** Тільки поля для галереї, вибору варіанта й кошика. Опис і характеристики рендерить сервер. */
export type StoreVariant = Pick<CrmProduct, "id" | "productGroupId" | "sku" | "name" | "images"
  | "availability" | "availableQuantity" | "stock" | "expectedRestockDate" | "price" | "compareAtPrice"
  | "currency" | "color" | "size" | "weight">;

export function storeVariant(product: CrmProduct, thumbnailOnly = false): StoreVariant {
  const { id, productGroupId, sku, name, availability, availableQuantity, stock, expectedRestockDate,
    price, compareAtPrice, currency, color, size, weight } = product;
  const images = thumbnailOnly ? product.images?.slice(0, 1) : product.images;
  return { id, productGroupId, sku, name, images: images?.map(({ url }) => ({ url })),
    availability, availableQuantity, stock, expectedRestockDate, price, compareAtPrice, currency, color, size,
    weight: weight ? { value: weight.value, unit: weight.unit } : weight };
}

/**
 * Наявність для Google — те саме правило, що й у кнопки «У кошик»: артикул,
 * який не можна купити, не видається за передзамовлення. Купити можна, але не
 * зі складу (під замовлення, передзамовлення) — PreOrder, як і було.
 */
export function schemaAvailability(variant: StoreVariant): string {
  if (!isPurchasable(variant)) {
    return variant.availability === "discontinued" ? "https://schema.org/Discontinued" : "https://schema.org/OutOfStock";
  }
  return variant.availability === "in_stock" ? "https://schema.org/InStock" : "https://schema.org/PreOrder";
}
