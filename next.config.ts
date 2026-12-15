import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactCompiler: true,
  typedRoutes: true,
  cacheComponents: true,
  partialPrefetching: true,
  /*
   * Запасний зворотний маршрут платіжного провайдера. Редірект саме тут, а не
   * сторінкою з `redirect()`: Cache Components пререндерять оболонку будь-якої
   * сторінки, і редірект поїхав би в потоці — браузер отримав би 200 з
   * «Завантажуємо…» і перейшов лише після гідрації. Провайдер повертає
   * покупця повним перезавантаженням, тож потрібен звичайний HTTP-редірект.
   */
  async redirects() {
    return [
      {
        source: "/checkout/success/:orderId",
        destination: "/order/:orderId",
        permanent: false,
      },
    ];
  },
  images: {
    minimumCacheTTL: 2678400, // 31 days; a new image URL refreshes the cache.
    qualities: [75, 85],
    remotePatterns: [
      { protocol: "https", hostname: "media.on-gadget.com" },
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/tbjcDiJpZCs065xbRAjUi0kiZBVS0d3O/products/**",
      },
      // Власні фото категорій і брендів із CRM.
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/tbjcDiJpZCs065xbRAjUi0kiZBVS0d3O/categories/**",
      },
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/tbjcDiJpZCs065xbRAjUi0kiZBVS0d3O/brands/**",
      },
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/87k8ERXmZRALljGanJaAlNhYHRiBSpDp/products/**",
      },
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/87k8ERXmZRALljGanJaAlNhYHRiBSpDp/categories/**",
      },
      {
        protocol: "https",
        hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com",
        pathname: "/workspaces/87k8ERXmZRALljGanJaAlNhYHRiBSpDp/brands/**",
      },
    ],
  },
};

export default nextConfig;
