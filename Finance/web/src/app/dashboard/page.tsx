"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentStatus, Button, Card, Empty, Field, GROUP, inputCls, LevelBadge, Loading, Modal, Notice, PageHeader, Progress, SIZE, Stat } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, useI18n } from "@/lib/i18n";
import { useSession } from "@/lib/session";

export default function Dashboard() {
  return (
    <AppShell roles={["business"]}>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { tr, pick } = useI18n();
  const { me } = useSession();
  const router = useRouter();
  const list = useApi<any[]>("/assessments", (l) => l.some((a) => a.progress && !a.progress.failed));
  const current = list.data?.[0];
  const detail = useApi<any>(current ? `/assessments/${current.id}` : null);
  const [open, setOpen] = useState(false);
  const [period, setPeriod] = useState(`${tr("Năm", "Year")} ${new Date().getFullYear() + 1}`);
  const [copy, setCopy] = useState<number | "">("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const c = me!.company;

  async function create() {
    setBusy(true);
    setErr("");
    try {
      const a = await api("/assessments", { json: { period, copy_from: copy || null } });
      router.push(`/assessments/${a.id}/criteria`);
    } catch (e) {
      setErr(errorText(e, tr));
      setBusy(false);
    }
  }

  const d = detail.data;
  const s = d?.summary;
  const todos: { text: string; href: string; action: string }[] = [];
  if (d) {
    const crit = Object.fromEntries(d.criteria.map((x: any) => [x.id, x]));
    for (const id of d.expiring_documents) {
      const doc = d.documents.find((x: any) => x.id === id);
      todos.push({ text: tr(`Tài liệu ${doc.filename} hết hạn hoặc sắp hết hạn trong 90 ngày`, `${doc.filename} has expired or expires within 90 days`), href: `/assessments/${d.id}/upload`, action: tr("Tải bản mới", "Upload new") });
    }
    if (s) {
      for (const g of d.suggestions.first.slice(0, 3)) todos.push({ text: `${pick(crit[g.criterion_id].title)} (+${String(g.gain).replace(".", ",")} ${tr("điểm", "pts")})`, href: `/assessments/${d.id}/criteria/${g.criterion_id}`, action: tr("Khắc phục", "Fix") });
    } else if (d.basic_result) {
      for (const [cid, v] of Object.entries(d.basic_result.items).slice(0, 40)) if (v === "missing" && todos.length < 4) todos.push({ text: tr(`Thiếu tài liệu: ${pick(crit[cid].title)}`, `Missing documents: ${pick(crit[cid].title)}`), href: `/assessments/${d.id}/upload`, action: tr("Bổ sung", "Add") });
    } else {
      todos.push({ text: tr("Tải tài liệu và chạy kiểm tra cơ bản miễn phí", "Upload documents and run the free basic check"), href: `/assessments/${d.id}/upload`, action: tr("Bắt đầu", "Start") });
    }
    if (!d.frameworks.length && d.framework_options.some((f: any) => f.suggested) && todos.length < 5) todos.push({ text: tr("Có khung mở rộng được gợi ý cho doanh nghiệp của bạn", "Optional frameworks are suggested for your company"), href: `/assessments/${d.id}/criteria`, action: tr("Xem", "View") });
    if (d.selected.length < d.threshold && !c.intl_standard) todos.push({ text: tr(`Chọn thêm ${d.threshold - d.selected.length} tiêu chí tự nguyện`, `Select ${d.threshold - d.selected.length} more voluntary criteria`), href: `/assessments/${d.id}/criteria`, action: tr("Chọn", "Select") });
  }

  return (
    <>
      <PageHeader title={tr("Tổng quan", "Overview")} sub={`${c.name} · ${tr(...SIZE[c.size_group])} · ${c.intl_standard ? tr("được miễn ngưỡng tự nguyện", "exempt from the voluntary minimum") : tr(`cần tối thiểu ${c.threshold} tiêu chí tự nguyện`, `needs at least ${c.threshold} voluntary criteria`)}`}
        actions={<Button onClick={() => setOpen(true)}>{tr("Tạo đợt đánh giá", "New assessment")}</Button>} />
      {list.loading ? <Loading /> : !current ? (
        <Empty>{tr("Chưa có đợt đánh giá nào. Bấm “Tạo đợt đánh giá” để bắt đầu.", "No assessment yet. Click “New assessment” to start.")}</Empty>
      ) : d && (
        <Card aria-label={tr("Đợt đánh giá hiện tại", "Current assessment")} className="flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="m-0 text-[18px] font-semibold">{d.period}</h2>
              <AssessmentStatus status={d.status} />
              <LevelBadge level={s?.level ?? "self"} />
            </div>
            <Link href={`/assessments/${d.id}/results`} className="text-[15px] font-semibold">{tr("Xem kết quả", "View results")}</Link>
          </div>
          {d.progress && !d.progress.failed && <Notice>{tr("Đang xử lý:", "Processing:")} {pick(d.progress.label)} <Link href={`/assessments/${d.id}/processing`} className="font-semibold">{tr("Xem tiến độ", "See progress")}</Link></Notice>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Stat label={tr("Điểm sẵn sàng", "Readiness score")} value={s ? `${s.score}` : "—"} sub={s ? (s.eligible ? tr("Đủ điều kiện", "Eligible") : tr("Chưa đủ điều kiện", "Not yet eligible")) : tr("Có sau kiểm tra chuyên sâu", "After the deep check")} tone={s ? (s.eligible ? "ok" : "bad") : undefined} />
            <Stat label={tr("Tiêu chí bắt buộc", "Mandatory criteria")} value={s ? `${s.mandatory.pass} / ${s.mandatory.total}` : d.basic_result ? `${d.criteria.filter((x: any) => x.kind === "mandatory" && d.basic_result.items[x.id] === "enough").length} ${tr("đủ tài liệu", "with docs")}` : "—"}
              sub={s && s.mandatory.pass < s.mandatory.total ? tr(`Còn ${s.mandatory.total - s.mandatory.pass} chưa đạt`, `${s.mandatory.total - s.mandatory.pass} not met`) : undefined} tone="bad" />
            <Stat label={tr("Tiêu chí tự nguyện", "Voluntary criteria")} value={s ? `${s.voluntary.pass} / ${s.voluntary.threshold}` : `${d.selected.length} / ${d.threshold}`}
              sub={s ? (s.voluntary.pass < s.voluntary.threshold ? tr(`Cần thêm ${s.voluntary.threshold - s.voluntary.pass}`, `${s.voluntary.threshold - s.voluntary.pass} more needed`) : undefined) : tr("đã chọn / cần", "selected / needed")} tone="warn" />
            <Stat label={tr("Tài liệu đã tải", "Documents")} value={d.documents.filter((x: any) => !x.superseded).length} sub={d.expiring_documents.length ? tr(`${d.expiring_documents.length} tài liệu hết hạn hoặc sắp hết hạn`, `${d.expiring_documents.length} expired or expiring`) : undefined} tone="warn" />
          </div>
          {s && (
            <div className="grid gap-4 md:grid-cols-3">
              {(["E", "S", "G"] as const).map((g) => (
                <div key={g} className="flex flex-col gap-2">
                  <div className="flex justify-between text-[14px]"><span className="font-semibold">{tr(...GROUP[g])} ({g})</span><span className="text-muted">{s.groups[g].pass}/{s.groups[g].total} · {s.groups[g].score}</span></div>
                  <Progress value={s.groups[g].score} label={tr(...GROUP[g])} />
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
      {d && (
        <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
          <Card aria-label={tr("Việc cần làm", "To do")} className="flex flex-col gap-4">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Việc cần làm", "To do")}</h2>
            {todos.length === 0 ? <p className="m-0 text-[15px] text-muted">{tr("Không còn việc nào. Bạn có thể phát hành mã hồ sơ.", "Nothing left. You can issue a dossier code.")}</p> : (
              <ul className="m-0 flex list-none flex-col gap-3 p-0 text-[15px]">
                {todos.slice(0, 6).map((t, i) => (
                  <li key={i} className="flex items-center justify-between gap-3 border-t border-line pt-3 first:border-0 first:pt-0">
                    <span>{t.text}</span><Link href={t.href} className="whitespace-nowrap font-semibold">{t.action}</Link>
                  </li>
                ))}
              </ul>
            )}
            {d.booking && (
              <div className="rounded-[12px] bg-page p-4 text-[14px]">
                <p className="m-0 font-semibold">{tr("Lịch thẩm tra", "Verification")}</p>
                <p className="m-0 text-muted">{tr("Ngày hẹn", "Appointment")} <b className="text-ink">{fmtDate(d.booking.appointment)}</b> · {tr("dự kiến có kết quả", "results by")} <b className="text-ink">{fmtDate(d.booking.result_date)}</b></p>
                <Link href={`/assessments/${d.id}/booking`} className="font-semibold">{tr("Xem lịch", "Open booking")}</Link>
              </div>
            )}
          </Card>
          <Card aria-label={tr("Các đợt đánh giá", "Assessments")} className="flex min-w-0 flex-col gap-4">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Các đợt đánh giá", "Assessments")}</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] border-collapse text-left text-[15px]">
                <thead><tr className="text-[13px] text-muted"><th className="py-2 pr-3 font-semibold">{tr("Kỳ", "Period")}</th><th className="px-3 font-semibold">{tr("Trạng thái", "Status")}</th><th className="px-3 font-semibold">{tr("Điểm", "Score")}</th><th className="px-3 font-semibold">{tr("Cập nhật", "Updated")}</th><th className="pl-3 font-semibold">{tr("Mã đang hiệu lực", "Active codes")}</th></tr></thead>
                <tbody>
                  {list.data!.map((a) => (
                    <tr key={a.id} className="border-t border-line">
                      <td className="py-3 pr-3 font-semibold"><Link href={`/assessments/${a.id}/results`}>{a.period}</Link></td>
                      <td className="px-3"><AssessmentStatus status={a.status} /></td>
                      <td className="px-3">{a.score ?? "—"}</td>
                      <td className="px-3 text-muted">{fmtDate(a.updated_at)}</td>
                      <td className="pl-3 text-muted">{a.codes || tr("Chưa gửi", "Not sent")}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
      <Modal open={open} onClose={() => setOpen(false)} title={tr("Tạo đợt đánh giá", "New assessment")}>
        <div className="flex flex-col gap-4">
          <Field label={tr("Kỳ báo cáo", "Reporting period")}><input value={period} onChange={(e) => setPeriod(e.target.value)} className={inputCls} /></Field>
          {!!list.data?.length && (
            <Field label={tr("Sao chép từ đợt cũ", "Copy from a previous assessment")} hint={tr("Giữ lại tiêu chí đã chọn và tài liệu còn hiệu lực.", "Keeps the selected criteria and still-valid documents.")}>
              <select value={copy} onChange={(e) => setCopy(e.target.value ? Number(e.target.value) : "")} className={inputCls}>
                <option value="">{tr("Không sao chép", "Don't copy")}</option>
                {list.data.map((a) => <option key={a.id} value={a.id}>{a.period}</option>)}
              </select>
            </Field>
          )}
          {err && <Notice tone="bad">{err}</Notice>}
          <div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setOpen(false)}>{tr("Huỷ", "Cancel")}</Button><Button busy={busy} onClick={create}>{tr("Tạo", "Create")}</Button></div>
        </div>
      </Modal>
    </>
  );
}
