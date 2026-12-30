"use client";

import { useEffect } from "react";
import { useCartStore } from "@/lib/cart";
import { useFavoritesStore } from "@/lib/favorites";

/**
 * Обидва persist-стори створені зі `skipHydration`, щоб перший клієнтський
 * рендер збігався з серверним HTML. Читання localStorage починається тут —
 * уже після гідрації React; далі компоненти чекають на прапорець `hydrated`.
 */
export function StoreHydrator() {
  useEffect(() => {
    /*
     * Прапорець піднімаємо і тоді, коли сховище віддало помилку: zustand у
     * такому разі викликає onRehydrateStorage без стану, і вітрина назавжди
     * лишилася б на скелетонах.
     */
    async function hydrate(rehydrate: () => Promise<void> | void, getState: () => { hydrated: boolean; markHydrated: () => void }) {
      if (getState().hydrated) return;
      try {
        await rehydrate();
      } catch {
        // localStorage недоступний — працюємо з порожнім станом.
      }
      const state = getState();
      if (!state.hydrated) state.markHydrated();
    }

    void hydrate(() => useCartStore.persist.rehydrate(), useCartStore.getState);
    void hydrate(() => useFavoritesStore.persist.rehydrate(), useFavoritesStore.getState);
  }, []);

  return null;
}
