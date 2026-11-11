import type { Metadata } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Suspense } from "react";
import { Providers } from "@/components/Providers";
import "./globals.css";

const bvp = Be_Vietnam_Pro({ variable: "--font-bvp", subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "Thẩm định ESG",
  description: "Biết hồ sơ ESG của bạn còn thiếu gì trước khi đến ngân hàng",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="vi" className={`${bvp.variable} h-full antialiased`}>
      <body className="min-h-full">
        <Suspense fallback={<div className="p-10 text-muted">Đang tải…</div>}>
          <Providers>{children}</Providers>
        </Suspense>
      </body>
    </html>
  );
}
