"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { OrderStatus } from "@/components/OrderStatus";
import { Badge, Button, Card, cx, Empty, Field, INDUSTRY, inputCls, Loading, Modal, Notice, PageHeader, SIZE } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, fmtDateTime, money, useI18n } from "@/lib/i18n";

export default function AdminPage() {
  return (
    <AppShell roles={["admin"]} wide>
      <Inner />
    </AppShell>
  );
}

const TABS: [string, string, string][] = [
  ["stats", "Dashboard", "Dashboard"], ["criteria", "Bộ tiêu chí", "Criteria"], ["knowledge", "Kho tri thức", "Knowledge base"], ["banks", "Danh bạ ngân hàng", "Banks"],
  ["verifiers", "Chuyên viên", "Verifiers"], ["bookings", "Lịch và hoàn tiền", "Bookings and refunds"], ["settings", "Phí và trọng số", "Fees and weights"],
  ["chat", "Rà soát trợ lý", "Assistant review"], ["audit", "Nhật ký", "Audit log"],
];

function Inner() {
  const { tr } = useI18n();
  const sp = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const tab = sp.get("tab") ?? "stats";
  return (
    <>
      <PageHeader title={tr("Quản trị hệ thống", "Administration")} sub={tr("Quản trị không xem được nội dung hồ sơ của doanh nghiệp.", "Administrators cannot see company dossier contents.")} />
      <div role="tablist" className="flex flex-wrap gap-2">
        {TABS.map(([k, vi, en]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => router.replace(`${path}?tab=${k}`)}
            className={cx("min-h-10 rounded-full border px-4 text-[14px] font-semibold", tab === k ? "border-brand bg-brand text-white" : "border-line bg-white text-ink hover:border-brand")}>{tr(vi, en)}</button>
        ))}
      </div>
      {tab === "stats" && <Stats />}
      {tab === "criteria" && <Criteria />}
      {tab === "knowledge" && <Knowledge />}
      {tab === "banks" && <Banks />}
      {tab === "verifiers" && <Verifiers />}
      {tab === "bookings" && <Bookings />}
      {tab === "settings" && <SettingsTab />}
      {tab === "chat" && <ChatReview />}
      {tab === "audit" && <AuditTab />}
    </>
  );
}

/** Thanh ngang một màu: độ lớn của một chuỗi số liệu, có ghi số trực tiếp nên không cần chú giải. */
function Bars({ rows, empty }: { rows: { label: string; value: number; display?: string; href?: string }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.some((r) => r.value)) return <p className="m-0 py-4 text-[14px] text-muted">{empty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.display ?? r.value}`} className="grid grid-cols-[minmax(110px,40%)_1fr_auto] items-center gap-3 text-[14px]">
          <span className="truncate text-ink">{r.label}</span>
          <span className="h-3.5 rounded-r-[4px] bg-page">
            <span className="block h-full rounded-r-[4px] bg-brand transition-[width]" style={{ width: `${(100 * r.value) / max}%`, minWidth: r.value ? 4 : 0 }} />
          </span>
          <span className="min-w-10 text-right font-semibold tabular-nums">{r.display ?? r.value}</span>
        </li>
      ))}
    </ul>
  );
}

function Tile({ label, value, sub, tone, onClick }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "warn" | "ok" | "bad"; onClick?: () => void }) {
  const toneCls = tone === "warn" ? "text-warn" : tone === "bad" ? "text-bad" : tone === "ok" ? "text-brand" : "text-muted";
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={cx("flex flex-col gap-1 rounded-[14px] border border-line bg-white p-5 text-left", onClick && "hover:border-brand")}>
      <span className="text-[13px] text-muted">{label}</span>
      <span className="text-[30px] font-bold leading-tight tabular-nums">{value}</span>
      {sub && <span className={cx("text-[13px] font-semibold", toneCls)}>{sub}</span>}
    </Tag>
  );
}

function Stats() {
  const { tr, pick } = useI18n();
  const router = useRouter();
  const path = usePathname();
  const { data: s, reload } = useApi<any>("/admin/stats");
  if (!s) return <Loading />;
  const goto = (tab: string) => router.replace(`${path}?tab=${tab}`);
  const STATUS: Record<string, [string, string]> = {
    draft: ["Nháp", "Draft"], basic: ["Có kết quả cơ bản", "Basic result"], awaiting_payment: ["Chờ thanh toán", "Awaiting payment"],
    deep_running: ["Đang chấm", "Scoring"], deep_done: ["Có kết quả chuyên sâu", "Deep result"], booked: ["Đã đặt lịch", "Booked"],
    verifying: ["Đang thẩm tra", "Verifying"], needs_supplement: ["Cần bổ sung", "Needs supplements"], verified: ["Đã xác nhận", "Verified"], issued: ["Đã phát hành mã", "Code issued"],
  };
  const rev = s.revenue_by_service ?? {};
  const todo = [
    s.pending_verifiers && { text: tr(`${s.pending_verifiers} chuyên viên chờ duyệt`, `${s.pending_verifiers} verifiers awaiting approval`), tab: "verifiers" },
    s.chat_flags && { text: tr(`${s.chat_flags} câu trả lời của trợ lý bị đánh dấu “Chưa đúng”`, `${s.chat_flags} assistant answers flagged`), tab: "chat" },
    s.banks_stale && { text: tr(`${s.banks_stale} gói tín dụng quá 90 ngày chưa rà soát`, `${s.banks_stale} bank entries older than 90 days`), tab: "banks" },
    s.pending_orders && { text: tr(`${s.pending_orders} đơn đang chờ tiền về`, `${s.pending_orders} orders awaiting payment`), tab: "bookings" },
  ].filter(Boolean) as { text: string; tab: string }[];
  const ACTION: Record<string, [string, string]> = {
    login: ["Đăng nhập", "Signed in"], document_upload: ["Tải tài liệu", "Uploaded documents"], code_issue: ["Phát hành mã", "Issued a code"], code_revoke: ["Thu hồi mã", "Revoked a code"],
    booking_create: ["Đặt lịch", "Booked"], booking_cancel: ["Huỷ lịch", "Cancelled booking"], report_signed: ["Ký biên bản", "Signed report"], review: ["Thẩm tra một mục", "Reviewed an item"],
    deep_check_order: ["Tạo đơn chuyên sâu", "Deep check order"], basic_check: ["Kiểm tra cơ bản", "Basic check"], refund: ["Hoàn tiền", "Refund"], version_publish: ["Công bố bộ tiêu chí", "Published criteria"],
    settings_update: ["Đổi cấu hình", "Changed settings"], verifier_status: ["Duyệt chuyên viên", "Verifier review"], company_save: ["Lưu hồ sơ doanh nghiệp", "Saved company"], assessment_create: ["Tạo đợt đánh giá", "New assessment"],
    onboarding: ["Thiết lập tài khoản", "Onboarding"], knowledge_add: ["Nạp tri thức", "Added knowledge"],
  };
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 text-[14px] text-muted">
        <span>{tr("Bộ tiêu chí đang dùng", "Published criteria")}: <b className="text-ink">{s.criteria_version ?? "—"}</b> · {s.knowledge_docs} {tr("văn bản trong kho tri thức", "knowledge documents")} · {s.banks} {tr("gói tín dụng", "bank products")}</span>
        <Button variant="secondary" className="!min-h-9" onClick={() => reload()}>{tr("Làm mới", "Refresh")}</Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Tile label={tr("Doanh nghiệp", "Companies")} value={s.companies} sub={tr(`${s.users?.business ?? 0} tài khoản doanh nghiệp`, `${s.users?.business ?? 0} company accounts`)} />
        <Tile label={tr("Đợt đánh giá", "Assessments")} value={s.assessments} sub={tr(`${s.deep_checked} đã chấm chuyên sâu`, `${s.deep_checked} deep-checked`)} />
        <Tile label={tr("Tỷ lệ đủ điều kiện", "Eligible rate")} value={s.eligible_rate === null ? "—" : `${s.eligible_rate}%`} sub={tr("trên các hồ sơ đã chấm", "of scored dossiers")} />
        <Tile label={tr("Doanh thu thuần", "Net revenue")} value={money(s.revenue)} sub={s.refunded ? tr(`đã hoàn ${money(s.refunded)}`, `${money(s.refunded)} refunded`) : tr(`${s.paid_orders} đơn đã thu`, `${s.paid_orders} paid orders`)} tone="ok" onClick={() => goto("bookings")} />
        <Tile label={tr("Mã hồ sơ đã phát hành", "Codes issued")} value={s.codes} />
        <Tile label={tr("Chuyên viên không xác nhận kết quả AI", "Verifier rejection of AI results")} value={s.verifier_disagree_rate === null ? "—" : `${s.verifier_disagree_rate}%`} sub={tr("đo độ tin cậy của AI chấm", "measures AI scoring reliability")} />
        <Tile label={tr("Chuyên viên chờ duyệt", "Verifiers pending")} value={s.pending_verifiers} tone="warn" sub={s.pending_verifiers ? tr("Bấm để duyệt", "Click to review") : tr(`${s.users?.verifier ?? 0} chuyên viên`, `${s.users?.verifier ?? 0} verifiers`)} onClick={() => goto("verifiers")} />
        <Tile label={tr("Trợ lý bị đánh dấu chưa đúng", "Assistant answers flagged")} value={s.chat_flags} tone="warn" sub={s.chat_flags ? tr("Bấm để rà soát", "Click to review") : undefined} onClick={() => goto("chat")} />
      </div>

      {todo.length > 0 && (
        <Notice tone="warn" title={tr("Việc cần xử lý", "Needs attention")}>
          <ul className="m-0 flex flex-col gap-1 pl-5">{todo.map((t) => <li key={t.tab}><button className="font-semibold text-brand underline" onClick={() => goto(t.tab)}>{t.text}</button></li>)}</ul>
        </Notice>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Đợt đánh giá theo trạng thái", "Assessments by status")}</h2>
          <Bars empty={tr("Chưa có đợt đánh giá.", "No assessments yet.")} rows={Object.keys(STATUS).map((k) => ({ label: tr(...STATUS[k]), value: s.by_status?.[k] ?? 0 })).filter((r) => r.value)} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Mức xác thực của hồ sơ", "Dossier verification levels")}</h2>
          <Bars empty={tr("Chưa có hồ sơ.", "No dossiers yet.")} rows={[
            { label: tr("Tự khai", "Self-declared"), value: s.levels.self },
            { label: tr("Đã đối chiếu tự động", "Auto cross-checked"), value: s.levels.auto },
            { label: tr("Đã được chuyên viên xác nhận", "Verifier-confirmed"), value: s.levels.verified },
          ]} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Doanh thu thuần theo dịch vụ", "Net revenue by service")}</h2>
          <Bars empty={tr("Chưa có giao dịch.", "No transactions yet.")} rows={[
            { label: tr(`Kiểm tra chuyên sâu (${rev.deep_check?.orders ?? 0} đơn)`, `Deep check (${rev.deep_check?.orders ?? 0})`), value: rev.deep_check?.amount ?? 0, display: money(rev.deep_check?.amount ?? 0) },
            { label: tr(`Thẩm tra chuyên viên (${rev.verification?.orders ?? 0} đơn)`, `Verification (${rev.verification?.orders ?? 0})`), value: rev.verification?.amount ?? 0, display: money(rev.verification?.amount ?? 0) },
          ]} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Kết luận của chuyên viên theo mục", "Verifier verdicts per item")}</h2>
          <Bars empty={tr("Chưa có mục nào được thẩm tra.", "No items verified yet.")} rows={[
            { label: tr("Xác nhận", "Confirmed"), value: s.verdicts?.confirm ?? 0 },
            { label: tr("Yêu cầu bổ sung", "Supplement requested"), value: s.verdicts?.supplement ?? 0 },
            { label: tr("Không xác nhận", "Not confirmed"), value: s.verdicts?.reject ?? 0 },
          ]} />
        </Card>
        <Card className="flex flex-col gap-4">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Tiêu chí hay thiếu hoặc chưa đạt nhất", "Most often missing or failed criteria")}</h2>
          <Bars empty={tr("Chưa có dữ liệu chấm.", "No scoring data yet.")} rows={s.top_missing.map((t: any) => ({ label: pick(t.criterion.title), value: t.count }))} />
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="m-0 text-[17px] font-semibold">{tr("Lịch thẩm tra sắp tới", "Upcoming verifications")}</h2>
          {s.upcoming.length === 0 ? <p className="m-0 py-4 text-[14px] text-muted">{tr("Không có lịch nào.", "Nothing scheduled.")}</p> : (
            <table className="w-full border-collapse text-left text-[14px]">
              <thead><tr className="text-[13px] text-muted"><th className="py-1.5 font-semibold">{tr("Ngày hẹn", "Date")}</th><th className="font-semibold">{tr("Doanh nghiệp", "Company")}</th><th className="font-semibold">{tr("Chuyên viên", "Verifier")}</th><th className="font-semibold">{tr("Hạn kết quả", "Due")}</th></tr></thead>
              <tbody>{s.upcoming.map((b: any) => <tr key={b.id} className="border-t border-line"><td className="py-2 font-semibold">{fmtDate(b.appointment)}</td><td>{b.company}</td><td>{b.verifier}</td><td className="text-muted">{fmtDate(b.result_date)}</td></tr>)}</tbody>
            </table>
          )}
        </Card>
      </div>

      <Card className="flex flex-col gap-2">
        <div className="flex items-center justify-between"><h2 className="m-0 text-[17px] font-semibold">{tr("Hoạt động gần đây", "Recent activity")}</h2><button className="text-[14px] font-semibold text-brand underline" onClick={() => goto("audit")}>{tr("Xem nhật ký đầy đủ", "Full audit log")}</button></div>
        {s.recent.length === 0 ? <p className="m-0 text-[14px] text-muted">{tr("Chưa có hoạt động.", "No activity yet.")}</p> : (
          <ul className="m-0 flex list-none flex-col p-0 text-[14px]">
            {s.recent.map((r: any, i: number) => (
              <li key={i} className="flex flex-wrap gap-x-3 border-t border-line py-2 first:border-0">
                <span className="w-36 shrink-0 text-muted tabular-nums">{fmtDateTime(r.at)}</span>
                <span className="font-semibold">{ACTION[r.action] ? tr(...ACTION[r.action]) : r.action}</span>
                <span className="text-muted">{r.email}{r.target ? ` · ${r.target}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}

function Criteria() {
  const { tr, pick } = useI18n();
  const versions = useApi<any[]>("/admin/versions");
  const [sel, setSel] = useState<number | null>(null);
  const detail = useApi<any>(sel ? `/admin/versions/${sel}` : null);
  const [label, setLabel] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  const [edit, setEdit] = useState<any>(null);
  useEffect(() => {
    if (versions.data && sel === null) setSel(versions.data[0]?.id ?? null);
  }, [versions.data, sel]);
  const run = async (fn: () => Promise<any>, ok: string) => {
    setMsg(null);
    try {
      await fn();
      setMsg({ tone: "ok", text: ok });
      versions.reload();
      detail.reload();
    } catch (e) {
      setMsg({ tone: "bad", text: errorText(e, tr) });
    }
  };
  const v = detail.data;
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[320px_1fr]">
      <Card className="flex flex-col gap-3 !p-4">
        <h2 className="m-0 text-[16px] font-semibold">{tr("Phiên bản", "Versions")}</h2>
        {(versions.data ?? []).map((x) => (
          <button key={x.id} onClick={() => setSel(x.id)} className={cx("flex flex-col gap-1 rounded-[10px] border p-3 text-left", sel === x.id ? "border-brand bg-brand-soft" : "border-line")}>
            <span className="text-[14px] font-semibold">{x.label}</span>
            <span className="flex flex-wrap gap-1.5 text-[12px]"><Badge tone={x.status === "published" ? "ok" : x.status === "draft" ? "warn" : "neutral"}>{{ published: tr("Đang dùng", "Published"), draft: tr("Nháp", "Draft"), retired: tr("Đã thay", "Retired") }[x.status as string]}</Badge><span className="text-muted">{x.criteria} {tr("tiêu chí", "criteria")} · {x.assessments} {tr("đợt", "assessments")}</span></span>
          </button>
        ))}
        <hr className="m-0 border-0 border-t border-line" />
        <Field label={tr("Tạo phiên bản mới từ phiên bản đang chọn", "New version from the selected one")}><input value={label} onChange={(e) => setLabel(e.target.value)} className={inputCls} placeholder={tr("Ví dụ: Phụ lục VI chính thức", "e.g. Official Appendix VI")} /></Field>
        <Button variant="secondary" disabled={label.length < 2} onClick={() => run(async () => { const r = await api("/admin/versions", { json: { label, clone_from: sel } }); setSel(r.id); setLabel(""); }, tr("Đã tạo bản nháp.", "Draft created."))}>{tr("Tạo bản nháp", "Create draft")}</Button>
      </Card>
      <div className="flex min-w-0 flex-col gap-4">
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        {!v ? <Loading /> : (
          <Card className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h2 className="m-0 text-[18px] font-semibold">{v.label}</h2>{v.note && <p className="m-0 text-[13px] text-muted">{v.note}</p>}</div>
              {v.status === "draft" && <Button onClick={() => confirm(tr("Công bố phiên bản này? Đợt đánh giá mới sẽ dùng nó; đợt cũ và mã đã phát hành giữ phiên bản cũ.", "Publish? New assessments will use it; existing ones and issued codes keep their version.")) && run(() => api(`/admin/versions/${v.id}/publish`, { method: "POST" }), tr("Đã công bố.", "Published."))}>{tr("Công bố", "Publish")}</Button>}
            </div>
            {v.status !== "draft" ? <Notice>{tr("Phiên bản đã công bố không sửa được để hồ sơ cũ giữ nguyên căn cứ. Tạo bản nháp mới để thay đổi.", "Published versions are frozen so older dossiers keep their basis. Create a new draft to change.")}</Notice> : (
              <div className="flex flex-wrap items-center gap-3 rounded-[10px] bg-page p-3 text-[14px]">
                <span>{tr("Nhập từ CSV (UTF-8, cột: code, grp, kind, title_vi, title_en, description_vi, evidence_vi, legal_basis, keywords):", "Import CSV (UTF-8, columns: code, grp, kind, title_vi, title_en, description_vi, evidence_vi, legal_basis, keywords):")}</span>
                <input type="file" accept=".csv" aria-label="CSV" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (!f) return; const fd = new FormData(); fd.append("file", f); fd.append("replace", "true"); run(() => api(`/admin/versions/${v.id}/import`, { form: fd }), tr("Đã nhập danh mục.", "Imported.")); }} />
                <Button variant="secondary" className="!min-h-9" onClick={() => setEdit({ code: "", grp: "E", kind: "voluntary", title: { vi: "", en: "" }, evidence: { vi: "" }, keywords: [], legal_basis: "" })}>{tr("Thêm tiêu chí", "Add criterion")}</Button>
              </div>
            )}
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
                <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Mã", "Code")}</th><th className="font-semibold">{tr("Nhóm", "Group")}</th><th className="font-semibold">{tr("Loại", "Type")}</th><th className="font-semibold">{tr("Tên", "Title")}</th><th className="font-semibold">{tr("Căn cứ", "Basis")}</th><th /></tr></thead>
                <tbody>
                  {v.criteria.map((c: any) => (
                    <tr key={c.id} className="border-t border-line">
                      <td className="py-2 font-mono">{c.code}</td><td>{c.grp}</td><td>{c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</td>
                      <td>{pick(c.title)}<span className="block text-[12px] text-muted">{c.keywords.join("; ")}</span></td><td className="text-muted">{c.legal_basis || "—"}</td>
                      <td>{v.status === "draft" && <span className="flex gap-3"><button className="font-semibold text-brand underline" onClick={() => setEdit(c)}>{tr("Sửa", "Edit")}</button><button className="font-semibold text-bad underline" onClick={() => run(() => api(`/admin/criteria/${c.id}`, { method: "DELETE" }), tr("Đã xoá.", "Deleted."))}>{tr("Xoá", "Delete")}</button></span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? tr("Sửa tiêu chí", "Edit criterion") : tr("Thêm tiêu chí", "Add criterion")} wide>
        {edit && (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={tr("Mã", "Code")}><input value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value })} className={inputCls} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr("Nhóm", "Group")}><select value={edit.grp} onChange={(e) => setEdit({ ...edit, grp: e.target.value })} className={inputCls}><option>E</option><option>S</option><option>G</option></select></Field>
              <Field label={tr("Loại", "Type")}><select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })} className={inputCls}><option value="mandatory">{tr("Bắt buộc", "Mandatory")}</option><option value="voluntary">{tr("Tự nguyện", "Voluntary")}</option></select></Field>
            </div>
            <Field label={tr("Tên (tiếng Việt)", "Title (Vietnamese)")}><input value={edit.title.vi} onChange={(e) => setEdit({ ...edit, title: { ...edit.title, vi: e.target.value } })} className={inputCls} /></Field>
            <Field label={tr("Tên (tiếng Anh)", "Title (English)")}><input value={edit.title.en ?? ""} onChange={(e) => setEdit({ ...edit, title: { ...edit.title, en: e.target.value } })} className={inputCls} /></Field>
            <Field label={tr("Tài liệu chấp nhận", "Accepted evidence")}><input value={edit.evidence?.vi ?? ""} onChange={(e) => setEdit({ ...edit, evidence: { ...edit.evidence, vi: e.target.value } })} className={inputCls} /></Field>
            <Field label={tr("Căn cứ pháp lý", "Legal basis")}><input value={edit.legal_basis} onChange={(e) => setEdit({ ...edit, legal_basis: e.target.value })} className={inputCls} /></Field>
            <Field label={tr("Từ khoá nhận loại tài liệu (cách nhau bằng ;)", "Keywords (separated by ;)")}><input value={edit.keywords.join("; ")} onChange={(e) => setEdit({ ...edit, keywords: e.target.value.split(";").map((s: string) => s.trim()).filter(Boolean) })} className={inputCls} /></Field>
            <Field label={tr("Chỉ áp dụng cho ngành (trống = mọi ngành)", "Only for industries (empty = all)")}>
              <select multiple value={edit.applies?.industries ?? []} onChange={(e) => { const ids = Array.from(e.target.selectedOptions).map((o) => o.value); setEdit({ ...edit, applies: ids.length ? { ...(edit.applies ?? {}), industries: ids } : null }); }} className={inputCls + " h-28"}>
                {Object.entries(INDUSTRY).map(([k, x]) => <option key={k} value={k}>{tr(...x)}</option>)}
              </select>
            </Field>
            <div className="flex justify-end gap-3 md:col-span-2">
              <Button variant="secondary" onClick={() => setEdit(null)}>{tr("Huỷ", "Cancel")}</Button>
              <Button onClick={() => { const body = { code: edit.code, grp: edit.grp, kind: edit.kind, title: edit.title, description: edit.description ?? {}, evidence: edit.evidence ?? {}, legal_basis: edit.legal_basis, keywords: edit.keywords, applies: edit.applies ?? null, position: edit.position ?? 999 }; run(() => (edit.id ? api(`/admin/criteria/${edit.id}`, { method: "PUT", json: body }) : api(`/admin/versions/${sel}/criteria`, { json: body })), tr("Đã lưu tiêu chí.", "Saved.")).then(() => setEdit(null)); }}>{tr("Lưu", "Save")}</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function Knowledge() {
  const { tr } = useI18n();
  const { data, reload } = useApi<any[]>("/admin/knowledge");
  const [f, setF] = useState({ title: "", issuer: "", grp: "domestic", lang: "vi", url: "", effective: "", text: "" });
  const [file, setFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  async function add(e: React.FormEvent) {
    e.preventDefault();
    const fd = new FormData();
    Object.entries(f).forEach(([k, v]) => fd.append(k, v));
    if (file) fd.append("file", file);
    try {
      const r = await api("/admin/knowledge", { form: fd });
      setMsg({ tone: "ok", text: tr(`Đã nạp, cắt thành ${r.chunks} đoạn theo Điều và khoản.`, `Loaded and split into ${r.chunks} article/clause chunks.`) });
      setF({ ...f, title: "", text: "", url: "" });
      setFile(null);
      reload();
    } catch (e2) {
      setMsg({ tone: "bad", text: errorText(e2, tr) });
    }
  }
  const GRP: Record<string, [string, string]> = { domestic: ["Pháp luật trong nước", "Domestic law"], international: ["Quy định quốc tế", "International"], dossier: ["Chuẩn bị hồ sơ", "Dossier preparation"], trends: ["Bối cảnh, xu hướng", "Context and trends"], platform: ["Hướng dẫn nền tảng", "Platform guide"] };
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[1fr_400px]">
      <Card className="flex flex-col gap-2">
        <h2 className="m-0 mb-1 text-[18px] font-semibold">{tr("Văn bản trong kho", "Documents in the knowledge base")}</h2>
        {!data ? <Loading /> : data.map((d) => (
          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[14px]">
            <div className="flex min-w-0 flex-col">
              <span className="font-semibold">{d.title}</span>
              <span className="text-[13px] text-muted">{tr(...(GRP[d.grp] ?? [d.grp, d.grp]))} · {d.lang.toUpperCase()} · {d.issuer || "—"} · {tr("hiệu lực", "effective")} {fmtDate(d.effective)} · {d.chunks} {tr("đoạn", "chunks")}</span>
            </div>
            <span className="flex items-center gap-3">
              <Badge tone={d.status === "active" ? "ok" : "neutral"}>{d.status === "active" ? tr("Đang dùng", "Active") : tr("Hết hiệu lực", "Expired")}</Badge>
              <button className="font-semibold text-brand underline" onClick={async () => { await api(`/admin/knowledge/${d.id}/status`, { json: { status: d.status === "active" ? "expired" : "active" } }); reload(); }}>{d.status === "active" ? tr("Đánh dấu hết hiệu lực", "Mark expired") : tr("Dùng lại", "Reactivate")}</button>
              <button className="font-semibold text-bad underline" onClick={async () => { if (confirm(tr("Gỡ hẳn văn bản khỏi kho?", "Remove permanently?"))) { await api(`/admin/knowledge/${d.id}`, { method: "DELETE" }); reload(); } }}>{tr("Gỡ", "Remove")}</button>
            </span>
          </div>
        ))}
      </Card>
      <Card>
        <form onSubmit={add} className="flex flex-col gap-3">
          <h2 className="m-0 text-[18px] font-semibold">{tr("Nạp văn bản", "Add a document")}</h2>
          <Field label={tr("Tên văn bản", "Title")}><input required value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr("Nhóm", "Group")}><select value={f.grp} onChange={(e) => setF({ ...f, grp: e.target.value })} className={inputCls}>{Object.entries(GRP).map(([k, x]) => <option key={k} value={k}>{tr(...x)}</option>)}</select></Field>
            <Field label={tr("Ngôn ngữ", "Language")}><select value={f.lang} onChange={(e) => setF({ ...f, lang: e.target.value })} className={inputCls}><option value="vi">Tiếng Việt</option><option value="en">English</option></select></Field>
          </div>
          <Field label={tr("Cơ quan ban hành", "Issuer")}><input value={f.issuer} onChange={(e) => setF({ ...f, issuer: e.target.value })} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={tr("Ngày hiệu lực", "Effective date")}><input type="date" value={f.effective} onChange={(e) => setF({ ...f, effective: e.target.value })} className={inputCls} /></Field>
            <Field label={tr("Đường dẫn gốc", "Source URL")}><input type="url" value={f.url} onChange={(e) => setF({ ...f, url: e.target.value })} className={inputCls} /></Field>
          </div>
          <Field label={tr("Tệp (PDF, DOCX, TXT, MD)", "File (PDF, DOCX, TXT, MD)")}><input type="file" accept=".pdf,.docx,.txt,.md" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></Field>
          <Field label={tr("Hoặc dán nội dung", "Or paste the text")} hint={tr("Văn bản pháp luật được cắt theo Điều và khoản.", "Legal texts are split by article and clause.")}><textarea rows={6} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} className={inputCls + " py-2"} /></Field>
          {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
          <Button type="submit">{tr("Nạp vào kho", "Add to knowledge base")}</Button>
        </form>
      </Card>
    </div>
  );
}

function Banks() {
  const { tr } = useI18n();
  const { data, reload } = useApi<any[]>("/banks");
  const [edit, setEdit] = useState<any>(null);
  const [err, setErr] = useState("");
  async function save() {
    setErr("");
    try {
      const body = { ...edit, reviewed_at: null };
      if (edit.id) await api(`/admin/banks/${edit.id}`, { method: "PUT", json: body });
      else await api("/admin/banks", { json: body });
      setEdit(null);
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    }
  }
  return (
    <Card className="flex flex-col gap-3">
      <div className="flex items-center justify-between"><h2 className="m-0 text-[18px] font-semibold">{tr("Danh bạ ngân hàng và gói tín dụng xanh", "Banks and green credit products")}</h2><Button onClick={() => setEdit({ bank: "", product: "", product_type: "loan", target: "", conditions: "", url: "", source: "", industries: [], sizes: [] })}>{tr("Thêm gói", "Add product")}</Button></div>
      {!data ? <Loading /> : data.map((b) => (
        <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2 text-[14px]">
          <span><b>{b.bank}</b> · {b.product} <span className="text-muted">· {tr("cập nhật", "updated")} {fmtDate(b.reviewed_at)}</span></span>
          <span className="flex items-center gap-3">{b.sample && <Badge tone="warn">{tr("Dữ liệu mẫu", "Sample")}</Badge>}{b.needs_review && <Badge tone="warn" icon="alert">{tr("Quá 90 ngày", "Over 90 days")}</Badge>}
            <button className="font-semibold text-brand underline" onClick={() => setEdit(b)}>{tr("Sửa và đánh dấu đã rà soát", "Edit and mark reviewed")}</button>
            <button className="font-semibold text-bad underline" onClick={async () => { if (confirm(tr("Xoá mục này?", "Delete?"))) { await api(`/admin/banks/${b.id}`, { method: "DELETE" }); reload(); } }}>{tr("Xoá", "Delete")}</button></span>
        </div>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? tr("Sửa gói", "Edit product") : tr("Thêm gói", "Add product")} wide>
        {edit && (
          <div className="grid gap-3 md:grid-cols-2">
            <Field label={tr("Ngân hàng", "Bank")}><input value={edit.bank} onChange={(e) => setEdit({ ...edit, bank: e.target.value })} className={inputCls} /></Field>
            <Field label={tr("Gói tín dụng", "Product")}><input value={edit.product} onChange={(e) => setEdit({ ...edit, product: e.target.value })} className={inputCls} /></Field>
            <Field label={tr("Đối tượng", "Target")}><input value={edit.target} onChange={(e) => setEdit({ ...edit, target: e.target.value })} className={inputCls} /></Field>
            <Field label={tr("Loại", "Type")}><select value={edit.product_type} onChange={(e) => setEdit({ ...edit, product_type: e.target.value })} className={inputCls}><option value="loan">{tr("Vay vốn", "Loan")}</option><option value="investment">{tr("Vay đầu tư", "Investment")}</option><option value="trade_finance">{tr("Tài trợ thương mại", "Trade finance")}</option></select></Field>
            <Field label={tr("Điều kiện đã công bố", "Published conditions")}><textarea rows={3} value={edit.conditions} onChange={(e) => setEdit({ ...edit, conditions: e.target.value })} className={inputCls + " py-2"} /></Field>
            <div className="flex flex-col gap-3">
              <Field label={tr("Trang chính thức", "Official URL")}><input type="url" value={edit.url} onChange={(e) => setEdit({ ...edit, url: e.target.value })} className={inputCls} /></Field>
              <Field label={tr("Nguồn", "Source")}><input value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} className={inputCls} /></Field>
            </div>
            <Field label={tr("Ngành phù hợp (trống = mọi ngành)", "Industries (empty = all)")}><select multiple value={edit.industries} onChange={(e) => setEdit({ ...edit, industries: Array.from(e.target.selectedOptions).map((o) => o.value) })} className={inputCls + " h-28"}>{Object.entries(INDUSTRY).map(([k, x]) => <option key={k} value={k}>{tr(...x)}</option>)}</select></Field>
            <Field label={tr("Quy mô phù hợp (trống = mọi quy mô)", "Sizes (empty = all)")}><select multiple value={edit.sizes} onChange={(e) => setEdit({ ...edit, sizes: Array.from(e.target.selectedOptions).map((o) => o.value) })} className={inputCls + " h-28"}>{Object.entries(SIZE).map(([k, x]) => <option key={k} value={k}>{tr(...x)}</option>)}</select></Field>
            {err && <div className="md:col-span-2"><Notice tone="bad">{err}</Notice></div>}
            <div className="flex justify-end gap-3 md:col-span-2"><Button variant="secondary" onClick={() => setEdit(null)}>{tr("Huỷ", "Cancel")}</Button><Button onClick={save}>{tr("Lưu", "Save")}</Button></div>
          </div>
        )}
      </Modal>
    </Card>
  );
}

function Verifiers() {
  const { tr } = useI18n();
  const { data, reload } = useApi<any[]>("/admin/verifiers");
  if (!data) return <Loading />;
  if (!data.length) return <Empty>{tr("Chưa có chuyên viên.", "No verifiers yet.")}</Empty>;
  return (
    <Card className="flex flex-col gap-3">
      {data.map((u) => (
        <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-3 text-[14px] first:border-0 first:pt-0">
          <div className="flex flex-col"><span className="font-semibold">{u.name} · {u.email}</span><span className="text-muted">{u.expertise.join(", ")} · {u.certificate}</span><span className="text-[13px] text-muted">{u.free_slots} {tr("ngày rảnh sắp tới", "upcoming free days")} · {u.contractor_agreed_at ? tr(`Đã đồng ý hợp đồng cộng tác ${fmtDate(u.contractor_agreed_at)}`, `Contractor agreement accepted ${fmtDate(u.contractor_agreed_at)}`) : tr("Chưa đồng ý hợp đồng cộng tác", "Contractor agreement not accepted")}</span></div>
          <span className="flex items-center gap-2">
            <Badge tone={u.verifier_status === "approved" ? "ok" : u.verifier_status === "pending" ? "warn" : "bad"}>{{ approved: tr("Đã duyệt", "Approved"), pending: tr("Chờ duyệt", "Pending"), rejected: tr("Từ chối", "Rejected") }[u.verifier_status as string]}</Badge>
            {u.verifier_status !== "approved" && <Button className="!min-h-9" onClick={async () => { await api(`/admin/verifiers/${u.id}/status`, { json: { status: "approved" } }); reload(); }}>{tr("Duyệt", "Approve")}</Button>}
            {u.verifier_status !== "rejected" && <Button variant="danger" className="!min-h-9" onClick={async () => { await api(`/admin/verifiers/${u.id}/status`, { json: { status: "rejected" } }); reload(); }}>{u.verifier_status === "approved" ? tr("Thu hồi duyệt", "Revoke") : tr("Từ chối", "Reject")}</Button>}
          </span>
        </div>
      ))}
    </Card>
  );
}

function Bookings() {
  const { tr } = useI18n();
  const bookings = useApi<any[]>("/admin/bookings");
  const orders = useApi<any[]>("/admin/orders");
  const [refund, setRefund] = useState<any>(null);
  const [err, setErr] = useState("");
  return (
    <>
      <Card className="flex flex-col gap-2 overflow-x-auto">
        <h2 className="m-0 mb-1 text-[18px] font-semibold">{tr("Lịch thẩm tra", "Bookings")}</h2>
        {!bookings.data ? <Loading /> : (
          <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Doanh nghiệp", "Company")}</th><th className="font-semibold">{tr("Chuyên viên", "Verifier")}</th><th className="font-semibold">{tr("Hẹn", "Date")}</th><th className="font-semibold">{tr("Trạng thái", "Status")}</th><th /></tr></thead>
            <tbody>{bookings.data.map((b) => (
              <tr key={b.id} className="border-t border-line"><td className="py-2">{b.company} · {b.period}</td><td>{b.verifier.name}</td><td>{fmtDate(b.appointment)}</td><td>{b.status}</td>
                <td>{b.status === "confirmed" && <button className="font-semibold text-bad underline" onClick={async () => { if (confirm(tr("Huỷ do chuyên viên huỷ hoặc trễ hẹn? Doanh nghiệp được hoàn đủ.", "Cancel because the verifier cancelled or is late? Full refund."))) { await api(`/admin/bookings/${b.id}/cancel`, { method: "POST" }); bookings.reload(); orders.reload(); } }}>{tr("Huỷ, hoàn đủ", "Cancel, full refund")}</button>}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      <Card className="flex flex-col gap-2 overflow-x-auto">
        <h2 className="m-0 mb-1 text-[18px] font-semibold">{tr("Giao dịch", "Transactions")}</h2>
        {!orders.data ? <Loading /> : (
          <table className="w-full min-w-[760px] border-collapse text-left text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Mã đơn", "Order")}</th><th className="font-semibold">{tr("Doanh nghiệp", "Company")}</th><th className="font-semibold">{tr("Dịch vụ", "Service")}</th><th className="font-semibold">{tr("Số tiền", "Amount")}</th><th className="font-semibold">{tr("Trạng thái", "Status")}</th><th /></tr></thead>
            <tbody>{orders.data.map((o) => (
              <tr key={o.code} className="border-t border-line"><td className="py-2 font-mono">{o.code}</td><td>{o.company}</td><td>{o.service === "deep_check" ? tr("Chuyên sâu", "Deep check") : tr("Thẩm tra", "Verification")}</td><td>{money(o.amount)}{o.refund_amount ? ` (${tr("hoàn", "refunded")} ${money(o.refund_amount)})` : ""}</td><td><OrderStatus status={o.status} /></td>
                <td>{o.status === "paid" && <button className="font-semibold text-brand underline" onClick={() => setRefund({ code: o.code, amount: o.amount, max: o.amount, note: "" })}>{tr("Hoàn tiền", "Refund")}</button>}</td></tr>
            ))}</tbody>
          </table>
        )}
      </Card>
      <Modal open={!!refund} onClose={() => setRefund(null)} title={tr("Hoàn tiền", "Refund")}>
        {refund && (
          <div className="flex flex-col gap-3">
            <Field label={tr(`Số tiền (tối đa ${money(refund.max)})`, `Amount (max ${money(refund.max)})`)}><input type="number" min={1} max={refund.max} value={refund.amount} onChange={(e) => setRefund({ ...refund, amount: Number(e.target.value) })} className={inputCls} /></Field>
            <Field label={tr("Lý do", "Reason")}><input value={refund.note} onChange={(e) => setRefund({ ...refund, note: e.target.value })} className={inputCls} /></Field>
            {err && <Notice tone="bad">{err}</Notice>}
            <div className="flex justify-end gap-3"><Button variant="secondary" onClick={() => setRefund(null)}>{tr("Huỷ", "Cancel")}</Button>
              <Button onClick={async () => { setErr(""); try { await api(`/admin/orders/${refund.code}/refund`, { json: { amount: refund.amount, note: refund.note } }); setRefund(null); orders.reload(); } catch (e) { setErr(errorText(e, tr)); } }}>{tr("Xác nhận hoàn", "Confirm refund")}</Button></div>
          </div>
        )}
      </Modal>
    </>
  );
}

function SettingsTab() {
  const { tr } = useI18n();
  const { data } = useApi<any>("/admin/settings");
  const [f, setF] = useState<any>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "bad"; text: string } | null>(null);
  useEffect(() => {
    if (data) setF({ fees: data.fees, refund_early_rate: data.refund_early_rate.value, weights: data.weights, durations: data.durations, confidence: data.confidence.threshold });
  }, [data]);
  if (!f) return <Loading />;
  const num = (path: string[], v: string) => setF((x: any) => { const n = structuredClone(x); let o = n; for (const k of path.slice(0, -1)) o = o[k]; o[path.at(-1)!] = Number(v); return n; });
  return (
    <Card className="flex flex-col gap-5">
      <Notice tone="warn">{tr("Mức phí, tỷ lệ hoàn sớm hơn 7 ngày và trọng số hiện là số mẫu; Đặc tả ghi các con số này chưa chốt.", "Fees, the >7-day refund rate and weights are placeholders; the specification marks them as undecided.")}</Notice>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label={tr("Phí kiểm tra chuyên sâu / lần (đ)", "Deep check fee / run (VND)")}><input type="number" min={0} value={f.fees.deep_check} onChange={(e) => num(["fees", "deep_check"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Phí thẩm tra trên hồ sơ (đ)", "Desk verification fee (VND)")}><input type="number" min={0} value={f.fees.verification_desk} onChange={(e) => num(["fees", "verification_desk"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Phí thẩm tra tại cơ sở (đ)", "On-site verification fee (VND)")}><input type="number" min={0} value={f.fees.verification_onsite} onChange={(e) => num(["fees", "verification_onsite"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Tỷ lệ hoàn khi huỷ sớm hơn 7 ngày", "Refund rate, >7 days before")} hint={tr("Phải lớn hơn 0,5", "Must be above 0.5")}><input type="number" min={0.51} max={1} step={0.05} value={f.refund_early_rate} onChange={(e) => setF({ ...f, refund_early_rate: Number(e.target.value) })} className={inputCls} /></Field>
        <Field label={tr("Thời lượng gói trên hồ sơ (ngày)", "Desk duration (days)")}><input type="number" min={1} value={f.durations.desk} onChange={(e) => num(["durations", "desk"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Thời lượng gói tại cơ sở (ngày)", "On-site duration (days)")}><input type="number" min={1} value={f.durations.onsite} onChange={(e) => num(["durations", "onsite"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Trọng số bắt buộc", "Mandatory weight")}><input type="number" min={0} max={100} value={f.weights.mandatory} onChange={(e) => num(["weights", "mandatory"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Trọng số tự nguyện", "Voluntary weight")} hint={tr("Hai trọng số cộng lại bằng 100", "Weights must add to 100")}><input type="number" min={0} max={100} value={f.weights.voluntary} onChange={(e) => num(["weights", "voluntary"], e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Ngưỡng độ tin cậy để kết luận “Đạt”", "Confidence threshold for “Met”")} hint={tr("Dưới ngưỡng thì ghi “Cần người xem”", "Below it: “Needs review”")}><input type="number" min={0.3} max={0.95} step={0.05} value={f.confidence} onChange={(e) => setF({ ...f, confidence: Number(e.target.value) })} className={inputCls} /></Field>
      </div>
      {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      <div><Button onClick={async () => { try { await api("/admin/settings", { method: "PUT", json: f }); setMsg({ tone: "ok", text: tr("Đã lưu. Áp dụng cho lần chạy và đơn hàng mới.", "Saved. Applies to new runs and orders.") }); } catch (e) { setMsg({ tone: "bad", text: errorText(e, tr) }); } }}>{tr("Lưu", "Save")}</Button></div>
    </Card>
  );
}

function ChatReview() {
  const { tr } = useI18n();
  const { data, reload } = useApi<any[]>("/admin/chat-review");
  if (!data) return <Loading />;
  if (!data.length) return <Empty>{tr("Không có câu trả lời nào đang chờ rà soát.", "Nothing waiting for review.")}</Empty>;
  return (
    <div className="flex flex-col gap-4">
      {data.map((m) => (
        <Card key={m.id} className="flex flex-col gap-2 text-[14px]">
          <p className="m-0 text-[13px] text-muted">{fmtDateTime(m.at)}</p>
          <p className="m-0"><b>{tr("Câu hỏi", "Question")}:</b> {m.question}</p>
          <p className="m-0 whitespace-pre-line"><b>{tr("Trả lời", "Answer")}:</b> {m.answer}</p>
          <p className="m-0 text-muted">{tr("Nguồn", "Sources")}: {m.sources.map((s: any) => s.label).join("; ") || "—"}</p>
          <div><Button variant="secondary" className="!min-h-9" onClick={async () => { await api(`/admin/chat-review/${m.id}/done`, { method: "POST" }); reload(); }}>{tr("Đã rà soát", "Mark reviewed")}</Button></div>
        </Card>
      ))}
    </div>
  );
}

function AuditTab() {
  const { tr } = useI18n();
  const [action, setAction] = useState("");
  const { data } = useApi<any[]>(`/admin/audit?limit=300${action ? `&action=${action}` : ""}`);
  return (
    <Card className="flex flex-col gap-3 overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Nhật ký thao tác (chỉ ghi thêm, không sửa xoá được)", "Audit log (append-only)")}</h2>
        <select aria-label={tr("Lọc thao tác", "Filter")} value={action} onChange={(e) => setAction(e.target.value)} className={inputCls + " max-w-60"}>
          <option value="">{tr("Mọi thao tác", "All actions")}</option>
          {["login", "document_upload", "document_view", "dossier_view", "code_issue", "code_revoke", "review", "report_signed", "refund", "version_publish", "settings_update", "assistant_ask"].map((x) => <option key={x}>{x}</option>)}
        </select>
      </div>
      {!data ? <Loading /> : (
        <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
          <thead><tr className="text-muted"><th className="py-2 font-semibold">{tr("Lúc", "At")}</th><th className="font-semibold">{tr("Ai", "Who")}</th><th className="font-semibold">{tr("Thao tác", "Action")}</th><th className="font-semibold">{tr("Đối tượng", "Target")}</th><th className="font-semibold">IP</th></tr></thead>
          <tbody>{data.map((a) => (
            <tr key={a.id} className="border-t border-line align-top"><td className="py-1.5 whitespace-nowrap">{fmtDateTime(a.at)}</td><td>{a.email || "—"}</td><td className="font-mono">{a.action}</td><td className="max-w-[420px] break-words">{a.target} <span className="text-muted">{Object.keys(a.detail).length ? JSON.stringify(a.detail).slice(0, 160) : ""}</span></td><td>{a.ip}</td></tr>
          ))}</tbody>
        </table>
      )}
    </Card>
  );
}
