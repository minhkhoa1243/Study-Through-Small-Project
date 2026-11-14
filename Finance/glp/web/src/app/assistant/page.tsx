"use client";
import { ChatThread } from "@/components/Chat";
import { Shell } from "@/components/Shell";
import { Card } from "@/components/ui";

export default function AssistantPage() {
  return (
    <Shell eyebrow="Tham chiếu" title="Trợ lý GLP" sub="Hỏi đáp về cách dùng, data dictionary, cách đọc báo cáo và văn bản công khai, có trích nguồn. Thiếu căn cứ thì trả lời “chưa có nguồn xác minh”.">
      <Card className="overflow-hidden !p-0"><div className="h-[calc(100vh-280px)] min-h-[460px]"><ChatThread full /></div></Card>
    </Shell>
  );
}
