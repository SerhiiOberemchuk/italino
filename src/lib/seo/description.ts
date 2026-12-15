/** A short, readable excerpt; a missing description inherits the store default. */
export function metaDescription(value: string | null | undefined): string | undefined {
  const text = value?.replace(/\s+/gu, " ").trim();
  if (!text) return undefined;
  if (text.length <= 155) return text;
  const excerpt = text.slice(0, 154);
  const end = excerpt.lastIndexOf(" ");
  return `${(end > 0 ? excerpt.slice(0, end) : excerpt).trimEnd().replace(/[.,;:…-]+$/u, "")}…`;
}
