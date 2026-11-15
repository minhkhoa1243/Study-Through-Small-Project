"use client";
import { ChatThread } from "@/components/Chat";
import { Shell } from "@/components/Shell";
import { Card } from "@/components/ui";
import { useI18n } from "@/lib/i18n";

export default function AssistantPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Tham chiếu", "Reference")} title={tr("Trợ lý LogisTrust", "LogisTrust assistant")}
      sub={tr("Hỏi đáp về cách dùng, data dictionary, cách đọc báo cáo và văn bản công khai, có trích nguồn. Thiếu căn cứ thì trả lời “chưa có nguồn xác minh”.", "Questions on usage, the data dictionary, reading reports and public regulations, with citations. Without a source it answers “no verified source”.")}>
      <Card className="overflow-hidden !p-0"><div className="h-[calc(100vh-280px)] min-h-[460px]"><ChatThread full /></div></Card>
    </Shell>
  );
}
