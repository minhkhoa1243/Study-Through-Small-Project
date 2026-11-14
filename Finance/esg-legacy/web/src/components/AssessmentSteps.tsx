"use client";
import Link from "next/link";
import { useI18n } from "@/lib/i18n";
import { cx } from "./ui";

export function AssessmentSteps({ id, current }: { id: number; current: 1 | 2 | 3 | 4 }) {
  const { tr } = useI18n();
  const steps = [
    [tr("Thông tin", "Profile"), "/company"],
    [tr("Chọn tiêu chí", "Criteria"), `/assessments/${id}/criteria`],
    [tr("Tải tài liệu", "Documents"), `/assessments/${id}/upload`],
    [tr("Kết quả", "Results"), `/assessments/${id}/results`],
  ];
  return (
    <ol aria-label={tr("Các bước", "Steps")} className="m-0 flex list-none flex-wrap gap-2 p-0 text-[14px]">
      {steps.map(([label, href], i) => (
        <li key={href}>
          <Link href={href} aria-current={current === i + 1 ? "step" : undefined}
            className={cx("flex items-center gap-2 rounded-full border px-3.5 py-2 no-underline", current === i + 1 ? "border-brand bg-brand font-semibold !text-white" : "border-line bg-white !text-muted hover:border-brand")}>
            <b>{i + 1}</b> {label}{i + 1 < current ? tr(", xong", ", done") : ""}
          </Link>
        </li>
      ))}
    </ol>
  );
}
