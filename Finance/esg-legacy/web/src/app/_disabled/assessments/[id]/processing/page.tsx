"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, cx, ErrorNote, Icon, LinkButton, Loading, Notice, PageHeader, Progress } from "@/components/ui";
import { isBusy, useApi } from "@/lib/hooks";
import { errorText, useI18n } from "@/lib/i18n";

export default function ProcessingPage() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const { tr, pick } = useI18n();
  const router = useRouter();
  const { data: a, error } = useApi<any>(`/assessments/${id}`, isBusy);
  const busy = isBusy(a);
  useEffect(() => {
    if (a && !busy && !a.progress?.failed) {
      const t = setTimeout(() => router.replace(`/assessments/${id}/results`), 900);
      return () => clearTimeout(t);
    }
  }, [a, busy, id, router]);
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const p = a.progress ?? {};
  const deep = p.kind === "deep" || a.status === "deep_running";
  const steps = deep
    ? [tr("Lấy chữ từ tài liệu", "Extracting text"), tr("Phân loại tài liệu", "Classifying documents"), tr("Trích xuất số văn bản, ngày, mã số thuế", "Extracting numbers, dates and tax codes"), tr("Kiểm tra chéo", "Cross-checking"), tr("Đối chiếu từng tiêu chí", "Matching each criterion"), tr("Tính điểm và gợi ý", "Scoring and suggestions")]
    : [tr("Quét mã độc", "Scanning for malware"), tr("Nhận loại tài liệu", "Identifying document types"), tr("So với danh mục cần nộp", "Comparing with the required list")];
  const step = busy ? p.step ?? 0 : steps.length;
  return (
    <>
      <PageHeader title={deep ? tr("Đang kiểm tra chuyên sâu", "Deep check in progress") : tr("Đang kiểm tra cơ bản", "Basic check in progress")} sub={`${a.period} · ${a.company.name}`} />
      <Card className="flex flex-col gap-5">
        <Progress value={(100 * step) / steps.length} label={tr("Tiến độ", "Progress")} />
        <ol className="m-0 flex list-none flex-col gap-3 p-0" aria-live="polite">
          {steps.map((s, i) => {
            const done = i + 1 < step || (!busy && !p.failed);
            const active = busy && i + 1 === Math.max(1, step);
            return (
              <li key={s} className={cx("flex items-center gap-3 text-[15px]", done ? "text-ink" : active ? "font-semibold text-brand" : "text-muted")}>
                <span className={cx("flex size-7 items-center justify-center rounded-full border-2", done ? "border-brand bg-brand text-white" : active ? "border-brand" : "border-line")}>
                  {done ? <Icon name="check" /> : active ? <span className="size-3 animate-spin rounded-full border-2 border-brand border-t-transparent" /> : i + 1}
                </span>
                {s}
              </li>
            );
          })}
        </ol>
        {p.failed && <Notice tone="bad">{tr("Xử lý gặp lỗi sau nhiều lần thử. Đội vận hành đã được ghi nhận; hãy thử chạy lại.", "Processing failed after several retries. Please try again.")}</Notice>}
        {busy && p.label && <p className="m-0 text-[14px] text-muted">{pick(p.label)}…</p>}
        {!busy && !p.failed && <Notice tone="ok">{tr("Đã xong. Đang mở kết quả…", "Done. Opening results…")} <Link href={`/assessments/${id}/results`} className="font-semibold">{tr("Mở ngay", "Open now")}</Link></Notice>}
      </Card>
      {deep && <p className="m-0 text-[14px] text-muted">{tr("Bạn có thể rời trang; hệ thống gửi thông báo trong ứng dụng và qua email khi xong.", "You can leave this page; you will be notified in the app and by email when done.")}</p>}
      <div><LinkButton variant="secondary" href="/dashboard">{tr("Về tổng quan", "Back to overview")}</LinkButton></div>
    </>
  );
}
