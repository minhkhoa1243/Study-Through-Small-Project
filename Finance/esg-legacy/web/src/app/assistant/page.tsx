"use client";
import Link from "next/link";
import { ChatThread } from "@/components/Chat";
import { SimpleShell } from "@/components/SimpleShell";
import { Card, Loading } from "@/components/ui";
import { useGuest } from "@/lib/guest";
import { useI18n } from "@/lib/i18n";

export default function AssistantPage() {
  return (
    <SimpleShell wide>
      <Inner />
    </SimpleShell>
  );
}

function Inner() {
  const { tr } = useI18n();
  const { guest } = useGuest();
  return (
    <>
      <header className="flex max-w-3xl flex-col gap-2">
        <h1 className="m-0 text-[28px] font-bold leading-tight">{tr("Trợ lý ESG", "ESG assistant")}</h1>
        <p className="m-0 text-[15px] leading-relaxed text-muted">
          {tr("Hỏi về quy định ESG, cách chuẩn bị hồ sơ, hoặc hồ sơ bạn vừa chấm. Trợ lý tìm trong kho văn bản đã tổng hợp và luôn kèm nguồn; không có căn cứ thì nói rõ là không biết.",
            "Ask about ESG rules, how to prepare documents, or the dossier you just scored. Answers come from the compiled library with sources; with no basis it says so.")}
        </p>
      </header>
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="overflow-hidden !p-0">
          <div className="h-[calc(100vh-260px)] min-h-[480px]">
            {guest ? <ChatThread assessmentId={guest.assessment_id} path="/assistant" full /> : <div className="px-6"><Loading /></div>}
          </div>
        </Card>
        <aside className="flex flex-col gap-4">
          <Card className="flex flex-col gap-2 !p-5">
            <h2 className="m-0 text-[15px] font-semibold">{tr("Trợ lý trả lời từ", "Answers come from")}</h2>
            <ul className="m-0 flex flex-col gap-1.5 pl-5 text-[14px]">
              <li><Link href="/legal">{tr("Thư viện văn bản pháp lý", "The legal library")}</Link></li>
              <li>{tr("Bộ tiêu chí ESG và hướng dẫn chấm điểm", "The ESG criteria and scoring guide")}</li>
              <li><Link href="/">{tr("Kết quả chấm hồ sơ của bạn", "Your dossier's results")}</Link></li>
            </ul>
            <p className="m-0 text-[12px] text-muted">
              {tr("Bản cơ bản: tìm đoạn văn liên quan nhất và trích lại, chưa dùng mô hình ngôn ngữ. Không phải tư vấn pháp lý.",
                "Basic version: finds and quotes the most relevant passages, no language model yet. Not legal advice.")}
            </p>
          </Card>
        </aside>
      </div>
    </>
  );
}
