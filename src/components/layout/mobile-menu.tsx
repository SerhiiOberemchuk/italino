"use client";

import { lazy, Suspense, useEffect, useState } from "react";
import { MenuIcon } from "@/components/ui/icons";
import styles from "./mobile-menu.module.css";

const MobileMenuDrawer = lazy(() => import("./mobile-menu-drawer"));

export function MobileMenu(props: { accountUrl?: string | null; businessUrl?: string | null }) {
  const [open, setOpen] = useState(false);
  const [requested, setRequested] = useState(false);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const closeOnDesktop = () => { if (desktop.matches) setOpen(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className={styles.trigger}
        aria-label="Відкрити меню"
        aria-haspopup="dialog"
        aria-expanded={open}
        onFocus={() => setRequested(true)}
        onPointerEnter={() => setRequested(true)}
        onClick={() => { setRequested(true); setOpen(true); }}
      >
        <MenuIcon />
      </button>
      {requested ? (
        <Suspense fallback={open ? <span className="sr-only" role="status">Відкриваємо меню…</span> : null}>
          <MobileMenuDrawer {...props} open={open} setOpen={setOpen} />
        </Suspense>
      ) : null}
    </>
  );
}
