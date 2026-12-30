import { cache } from "react";
import { getBrandFacets, getStoreCategories } from "@/lib/crm/catalog";

// Layout, метадані й результати ділять одне читання кожного довідника
// в межах запиту. Між запитами діють теги та строки кешу CRM.
export const catalogBrands = cache(getBrandFacets);
export const catalogCategories = cache(getStoreCategories);
