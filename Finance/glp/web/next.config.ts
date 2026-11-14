import type { NextConfig } from "next";

// Giao diện chỉ hiển thị; mọi quyết định nghiệp vụ nằm ở dịch vụ lõi.
// - Chạy dev (next dev): /api/* được chuyển tiếp sang FastAPI để cookie phiên luôn cùng nguồn với trang web.
// - Đóng gói (STATIC_EXPORT=1 next build): xuất HTML tĩnh ra web/out, FastAPI phục vụ luôn ở cùng cổng.
const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";
const staticExport = process.env.STATIC_EXPORT === "1";

const nextConfig: NextConfig = {
  ...(staticExport
    ? { output: "export" as const, images: { unoptimized: true } }
    : {
        cacheComponents: true,
        partialPrefetching: true,
        async rewrites() {
          return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
        },
      }),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
