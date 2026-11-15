import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Providers } from "@/components/Providers";
import { THEME_BOOT } from "@/lib/i18n";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "vietnamese"], weight: ["400", "500", "600", "700"] });

export const metadata: Metadata = {
  title: "LogisTrust",
  description: "Nhập dữ liệu đội xe, đo phát thải theo GLEC/ISO 14083, chấm chất lượng dữ liệu và hoàn thiện hồ sơ tài trợ đội xe xanh · Fleet data, GLEC/ISO 14083 emissions, data quality and green fleet financing readiness",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi" className={`${inter.variable} h-full antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="min-h-full">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
