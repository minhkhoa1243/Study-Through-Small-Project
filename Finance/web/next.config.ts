import type { NextConfig } from "next";

// Giao diện chỉ hiển thị; mọi quyết định nghiệp vụ nằm ở dịch vụ lõi. /api/* được chuyển tiếp sang FastAPI
// để cookie phiên luôn cùng nguồn với trang web.
const API_URL = process.env.API_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/api/:path*` }];
  },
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
