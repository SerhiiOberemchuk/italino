import { renderToString } from "react-dom/server";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CatalogFilters } from "@/app/catalog/catalog-filters";
import type { SelectOption } from "@/components/ui/custom-select";

const catalog = vi.hoisted(() => {
  // React.use читає ці вже розгорнуті довідники під час синхронного SSR.
  function ready<T>(value: T) {
    return Object.assign(Promise.resolve(value), { status: "fulfilled", value });
  }
  return {
    navigate: vi.fn(),
    categories: ready([
      { id: "01", name: "Одяг", href: "/catalog/clothing", parentId: null, depth: 0 },
      { id: "02", name: "Сумки", href: "/catalog/bags", parentId: null, depth: 0 },
    ]),
    brands: ready(["Aurora", "Roma", "Veneto"]),
  };
});

vi.mock("@/app/catalog/catalog-context", () => ({
  useCatalog: () => catalog,
  useCatalogLocation: () => ({
    path: "/catalog/bags",
    search: new URLSearchParams("q=case&brand=Roma&page=2&discounted=true&sort=price_asc"),
  }),
}));

vi.mock("@/components/ui/custom-select", () => ({
  CustomSelect: ({ name, value, options, onValueChange }: {
    name: string; value: string; options: SelectOption[]; onValueChange: (value: string) => void;
  }) => (
    <select aria-label={name} value={value} onChange={(event) => onValueChange(event.target.value)}>
      {options.map((option) => (
        <option key={option.value} value={option.value} data-id={option.id}>{option.label}</option>
      ))}
    </select>
  ),
}));

it("keeps the active filters on the server and restores all options without losing a search draft", async () => {
  const html = renderToString(<CatalogFilters />);
  expect(html).toContain("Сумки");
  expect(html).toContain("Roma");
  expect(html).toContain('data-id="brand-2"');
  expect(html).not.toContain("Одяг");
  expect(html).not.toContain("Veneto");

  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = html;
  render(<CatalogFilters />, { container, hydrate: true });
  await waitFor(() => expect(screen.getByText("Veneto")).toBeTruthy());
  expect(screen.getByText("Одяг")).toBeTruthy();
  expect(screen.getByText("Roma").dataset.id).toBe("brand-2");
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "bag" } });
  fireEvent.change(screen.getByLabelText("brand"), { target: { value: "Veneto" } });
  expect(catalog.navigate).toHaveBeenCalledWith("/catalog/bags?q=bag&brand=Veneto&discounted=true&sort=price_asc");
});
