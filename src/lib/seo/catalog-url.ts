type SearchParams = Record<string, string | string[] | undefined>;

/** Preserve parameters that change results, while excluding tracking and invalid defaults. */
export function catalogCanonical(path: string, search: SearchParams): string {
  const first = (key: string) => typeof search[key] === "string" ? search[key] as string : "";
  const params = new URLSearchParams();
  const q = first("q").trim();
  const brand = first("brand");
  const sort = first("sort");
  const page = Number(first("page"));
  if (q) params.set("q", q);
  if (brand) params.set("brand", brand);
  if (sort === "price_asc" || sort === "price_desc") params.set("sort", sort);
  if (first("discounted") === "true") params.set("discounted", "true");
  if (Number.isInteger(page) && page > 1) params.set("page", String(Math.min(page, 500)));
  const query = params.toString();
  return query ? `${path}?${query}` : path;
}
