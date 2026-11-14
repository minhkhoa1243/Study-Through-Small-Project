"use client";
import { GuestProvider } from "@/lib/guest";
import { I18nProvider } from "@/lib/i18n";

// Chế độ gọn chỉ cần phiên khách. Khi bật lại các trang trong app/_disabled, bọc thêm <SessionProvider> từ "@/lib/session".
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <I18nProvider>
      <GuestProvider>{children}</GuestProvider>
    </I18nProvider>
  );
}
