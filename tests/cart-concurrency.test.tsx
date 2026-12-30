import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CartPage } from "@/components/cart/cart-page";
import { merchandiseTotal, reconcileLines, remainingLines } from "@/components/cart/reconcile";
import { StoreHydrator } from "@/components/store-hydrator";
import { CART_STORAGE_KEY, useCartStore, type CartItem } from "@/lib/cart";
import { FAVORITES_STORAGE_KEY, useFavoritesStore } from "@/lib/favorites";

vi.mock("next/link", () => ({ default: "a" }));

const a: CartItem = {
  productId: "a", sku: "A", name: "Пляшка", price: 600, currency: "UAH", quantity: 1,
  image: null, color: null, size: null, maxQuantity: 5, href: "/product/a?sku=A", weight: { value: 100, unit: "g" },
};
const b = { ...a, productId: "b", sku: "B", href: "/product/b?sku=B" };

it("uses integer kopecks for the shipping threshold", () => {
  expect(merchandiseTotal([{ ...a, price: 0.29, quantity: 100 }, { ...b, price: 0.01 }])).toBe(29.01);
  expect(merchandiseTotal([{ ...a, price: 0.1 }, { ...b, price: 0.2 }])).toBe(0.3);
});

it("keeps local edits and applies verified stock only to unchanged rows", () => {
  const c = { ...a, sku: "C" };
  const changed = { ...a, quantity: 2 };
  const stock = { ...b, maxQuantity: 1 };
  expect(reconcileLines([a, b], [c, changed, b], [a, stock])).toEqual({ items: [c, changed, stock], changed: true });
  expect(reconcileLines([a], [{ ...a }], [])).toEqual({ items: [a], changed: false });
  expect(reconcileLines([a], [a], [{ ...a, href: "/product/updated" }]).changed).toBe(false);
  expect(remainingLines([a], [b, a])).toEqual([b]);
  expect(remainingLines([a], [b, changed])).toEqual([b, a]);
});

it("renders and checks the cart before the quote resolves and never restores a deleted SKU", async () => {
  useCartStore.setState({ hydrated: true, items: [a] });
  const response = Promise.withResolvers<Response>();
  const fetchMock = vi.fn(() => response.promise);
  vi.stubGlobal("fetch", fetchMock);
  render(<CartPage threshold={new Promise(() => {})} />);
  expect(screen.getByText(a.name)).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledWith("/api/cart", expect.objectContaining({
    body: JSON.stringify({ items: [{ sku: a.sku, quantity: a.quantity, href: a.href, weight: a.weight }] }),
  }));
  fireEvent.click(screen.getByRole("button", { name: "Видалити" }));
  await act(async () => response.resolve(Response.json({ items: [a] })));
  expect(useCartStore.getState().items).toEqual([]);
  expect(screen.getByText("Кошик порожній")).toBeTruthy();
});

it("skips the exchange rate for empty carts and free shipping", async () => {
  useCartStore.setState({ hydrated: true, items: [] });
  const fetchMock = vi.fn(async () => Response.json({ items: [a] }));
  vi.stubGlobal("fetch", fetchMock);
  const threshold = Promise.resolve(a.price);
  const empty = render(<CartPage threshold={threshold} />);
  expect(fetchMock).not.toHaveBeenCalled();
  empty.unmount();
  useCartStore.setState({ items: [a] });
  await act(async () => { render(<CartPage threshold={threshold} />); });
  expect(await screen.findByText("Безкоштовно")).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("finishes hydration once per store even when reading storage fails", async () => {
  useCartStore.setState({ hydrated: false, items: [] });
  useFavoritesStore.setState({ hydrated: false, items: [] });
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  const writes = vi.spyOn(Storage.prototype, "setItem");
  render(<StoreHydrator />);
  await waitFor(() => {
    expect(useCartStore.getState().hydrated).toBe(true);
    expect(useFavoritesStore.getState().hydrated).toBe(true);
  });
  expect(writes.mock.calls.map(([key]) => key).sort()).toEqual([CART_STORAGE_KEY, FAVORITES_STORAGE_KEY]);
});
