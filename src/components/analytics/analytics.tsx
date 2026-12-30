"use client";

import Clarity from "@microsoft/clarity";
import { GoogleAnalytics } from "@next/third-parties/google";
import Script from "next/script";
import { useEffect, useSyncExternalStore } from "react";
import { CLARITY_PROJECT_ID, configureGoogleAds, configureOrderConversions, GA_MEASUREMENT_ID, isOrderPath } from "@/lib/analytics";

function subscribeNever() {
  return () => {};
}

/**
 * Microsoft Clarity, Google Analytics і тег Google Ads — лише на продакшн-домені.
 *
 * Хост порівнюємо в браузері, а не за NODE_ENV: локальний `next start` і
 * preview-деплої теж продакшн-збірки, і без цього в записи й звіти потрапляли б
 * наші власні перевірки. На сервері відповідь завжди «ні» — аналітика
 * з'являється після гідрації, як і рекомендує Next для обох інструментів.
 *
 * На квитанції вимкнено Clarity й автоматичний перегляд. Події оплати
 * передають окремий ідентифікатор транзакції та спільну адресу без ключа.
 */
export function Analytics({ host }: { host: string }) {
  const mode = useSyncExternalStore(
    subscribeNever,
    () => window.location.hostname.replace(/^www\./, "") !== host ? "off"
      : isOrderPath(window.location.pathname) ? "conversion" : "public",
    () => "off",
  );

  useEffect(() => {
    // У поточному next/script для inline-скрипта onReady викликається ще
    // до вставки в DOM. Ефект батька виконується після обох дочірніх Script.
    if (mode === "conversion") {
      configureOrderConversions();
      return;
    }
    if (mode !== "public") return;
    // `init` ідемпотентний — повторний виклик скрипт не дублює.
    Clarity.init(CLARITY_PROJECT_ID);
    // Ефекти дочірніх скриптів <GoogleAnalytics> виконуються раніше, тож це вже після config для GA4.
    configureGoogleAds();
  }, [mode]);

  if (mode === "conversion") {
    return <>
      <Script id="order-conversion-init">{`
        window.dataLayer = window.dataLayer || [];
        function gtag(){window.dataLayer.push(arguments);}
        gtag('js', new Date());
      `}</Script>
      <Script id="order-conversion" referrerPolicy="no-referrer" src={`https://www.googletagmanager.com/gtag/js?id=${GA_MEASUREMENT_ID}`} />
    </>;
  }
  return mode === "public" ? <GoogleAnalytics gaId={GA_MEASUREMENT_ID} /> : null;
}
