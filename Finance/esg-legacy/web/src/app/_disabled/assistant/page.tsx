"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { ChatThread } from "@/components/Chat";
import { Card, inputCls, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function AssistantPage() {
  return (
    <AppShell roles={["business", "verifier", "admin"]} wide>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { tr } = useI18n();
  const { me } = useSession();
  const [list, setList] = useState<any[]>([]);
  const [aid, setAid] = useState<number | null>(null);
  useEffect(() => {
    if (me?.user.role === "business") api("/assessments").then((l) => { setList(l); setAid(l[0]?.id ?? null); }).catch(() => {});
  }, [me]);
  return (
    <>
      <PageHeader title={tr("Trợ lý ESG", "ESG assistant")} sub={tr("Trả lời theo kho tri thức của nền tảng và hồ sơ bạn có quyền xem, luôn kèm nguồn.", "Answers from the platform's knowledge base and dossiers you may see, always with sources.")} />
      <div className="grid items-start gap-6 lg:grid-cols-[1fr_280px]">
        <Card className="!p-0 overflow-hidden"><div className="h-[calc(100vh-240px)] min-h-[520px]"><ChatThread key={aid ?? 0} assessmentId={aid} path="/assistant" full /></div></Card>
        <aside className="flex flex-col gap-4">
          {list.length > 0 && (
            <Card className="flex flex-col gap-2 !p-5">
              <h2 className="m-0 text-[15px] font-semibold">{tr("Đang hỏi về", "Asking about")}</h2>
              <select aria-label={tr("Đợt đánh giá", "Assessment")} value={aid ?? ""} onChange={(e) => setAid(e.target.value ? Number(e.target.value) : null)} className={inputCls}>
                <option value="">{tr("Câu hỏi chung, không gắn hồ sơ", "General, no dossier")}</option>
                {list.map((a) => <option key={a.id} value={a.id}>{a.period}</option>)}
              </select>
              <p className="m-0 text-[13px] text-muted">{tr("Lịch sử hội thoại lưu riêng theo từng hồ sơ.", "History is kept per dossier.")}</p>
            </Card>
          )}
          <Card className="flex flex-col gap-2 !p-5">
            <h2 className="m-0 text-[15px] font-semibold">{tr("Nguồn tri thức", "Knowledge sources")}</h2>
            <ul className="m-0 flex flex-col gap-1.5 pl-5 text-[14px]">
              <li>{tr("Quyết định 46/2026/QĐ-TTg (tóm tắt)", "Decision 46/2026/QD-TTg (summary)")}</li>
              <li>{tr("Thông tư 17/2022/TT-NHNN; Quyết định 21/2025/QĐ-TTg", "Circular 17/2022; Decision 21/2025")}</li>
              <li>{tr("CBAM, GLEC, ISO 14064, GRI, IFRS S1/S2", "CBAM, GLEC, ISO 14064, GRI, IFRS S1/S2")}</li>
              <li>{tr("Hướng dẫn sử dụng nền tảng", "Platform guide")}</li>
              {me?.user.role === "business" && <li>{tr("Hồ sơ của bạn", "Your dossier")}</li>}
            </ul>
            <p className="m-0 text-[12px] text-muted">{tr("Kho tri thức hiện là bản tóm tắt; đội vận hành nạp văn bản gốc trong phần quản trị.", "The knowledge base is currently a summary; operators load the original texts in administration.")}</p>
          </Card>
        </aside>
      </div>
    </>
  );
}
