"use client";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { CompanyForm } from "@/components/CompanyForm";
import { Card, Notice, PageHeader, SIZE } from "@/components/ui";
import { fmtDateTime, useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function CompanyPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { tr } = useI18n();
  const { me, reload } = useSession();
  const [saved, setSaved] = useState(false);
  const c = me!.company;
  return (
    <>
      <PageHeader title={tr("Hồ sơ doanh nghiệp", "Company profile")} sub={tr("Thay đổi quy mô làm đổi ngưỡng tiêu chí tự nguyện của các đợt đánh giá.", "Changing the size changes the voluntary threshold of your assessments.")} />
      {saved && <Notice tone="ok">{tr("Đã lưu hồ sơ doanh nghiệp.", "Company profile saved.")}</Notice>}
      <CompanyForm key={JSON.stringify(c)} initial={c} onSaved={async () => { await reload(); setSaved(true); window.scrollTo({ top: 0 }); }} />
      {c.size_history?.length > 0 && (
        <Card>
          <h2 className="m-0 mb-3 text-[18px] font-semibold">{tr("Lịch sử thay đổi quy mô", "Size change history")}</h2>
          <ul className="m-0 flex list-none flex-col gap-2 p-0 text-[14px]">
            {[...c.size_history].reverse().map((h: { at: string; by: string; from: string; to: string; employees: number }, i: number) => (
              <li key={i} className="border-t border-line pt-2">
                {fmtDateTime(h.at)} · {h.by}: {tr(...SIZE[h.from])} → <b>{tr(...SIZE[h.to])}</b> ({h.employees} {tr("lao động", "employees")})
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}
