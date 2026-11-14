"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useRef, useState } from "react";
import { SimpleShell } from "@/components/SimpleShell";
import { Badge, Button, Card, cx, Empty, ErrorNote, Field, GainChip, GROUP, Icon, INDUSTRY, inputCls, Loading, Notice, Progress, SIZE, Stat, StatusBadge } from "@/components/ui";
import { api, uploadFile } from "@/lib/api";
import { useGuest } from "@/lib/guest";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDateTime, fmtSize, useI18n } from "@/lib/i18n";

const busyOf = (a: any) => !!a?.progress && !a.progress.failed;

export default function Home() {
  return (
    <SimpleShell>
      <Inner />
    </SimpleShell>
  );
}

function Inner() {
  const { tr } = useI18n();
  const { guest, error: guestError, set } = useGuest();
  const aid = guest?.assessment_id;
  const { data: a, error, reload } = useApi<any>(aid ? `/assessments/${aid}` : null, busyOf);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  if (guestError) return <ErrorNote error={errorText(guestError, tr)} />;
  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;

  const running = busyOf(a);
  const docs = a.documents.filter((d: any) => !d.superseded);
  const named = !!a.company.name?.trim();

  async function run(kind: string, fn: () => Promise<void>) {
    setBusy(kind);
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }
  const score = () =>
    run("score", async () => {
      await api("/simple/score", { method: "POST" });
      await reload();
    });
  const sample = (scenario: string, scoreNow: boolean) => {
    if (docs.length && !window.confirm(tr("Thay hồ sơ đang làm bằng bộ dữ liệu mẫu?", "Replace the current dossier with sample data?"))) return;
    run(`sample-${scenario}`, async () => set(await api("/simple/sample", { json: { scenario, score: scoreNow } })));
  };
  const reset = () => {
    if (!window.confirm(tr("Bắt đầu một hồ sơ mới, trống? Hồ sơ hiện tại sẽ không hiện nữa.", "Start a new, empty dossier? The current one will be hidden."))) return;
    run("reset", async () => set(await api("/simple/reset", { method: "POST" })));
  };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex max-w-3xl flex-col gap-2">
          <h1 className="m-0 text-[28px] font-bold leading-tight">{tr("Tải hồ sơ ESG, nhận điểm ngay", "Upload your ESG dossier, get a score")}</h1>
          <p className="m-0 text-[15px] leading-relaxed text-muted">
            {tr("Hệ thống đọc từng tài liệu, tự gắn với tiêu chí của khung ESG Việt Nam, kiểm tra tên, mã số thuế và hạn hiệu lực, rồi cho điểm 0–100 kèm lý do. Không cần đăng nhập; hồ sơ gắn với trình duyệt này.",
              "The system reads each document, links it to Vietnamese ESG criteria, checks the company name, tax code and expiry dates, then gives a 0–100 score with reasons. No sign-in; the dossier stays with this browser.")}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" busy={busy === "reset"} disabled={running} onClick={reset}>{tr("Hồ sơ mới", "New dossier")}</Button>
        </div>
      </header>

      <SamplePanel key={`s-${a.id}`} hasDocs={docs.length > 0} disabled={running} busy={busy} onLoad={sample} />
      <CompanyCard key={`${a.id}-${a.company.name}`} company={a.company} disabled={running} onSaved={reload} />
      <DocumentsCard aid={a.id} docs={docs} criteria={a.criteria} disabled={running} onChanged={reload} />

      <Card className="flex flex-wrap items-center justify-between gap-4 border-brand !bg-brand-soft">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold">{tr("3. Chấm điểm", "3. Score")}</h2>
          <p className="m-0 text-[14px] text-muted">
            {!named ? tr("Hãy nhập tên doanh nghiệp ở bước 1 trước.", "Enter the company name in step 1 first.")
              : !docs.length ? tr("Hãy tải ít nhất một tài liệu ở bước 2.", "Upload at least one document in step 2.")
                : a.deep ? tr(`Đã chấm ${a.deep.runs} lần, gần nhất ${fmtDateTime(a.deep.at)}. Chấm lại sau khi bổ sung tài liệu.`, `Scored ${a.deep.runs} time(s), last at ${fmtDateTime(a.deep.at)}. Score again after adding documents.`)
                  : tr(`${docs.length} tài liệu sẵn sàng. Mất khoảng vài giây.`, `${docs.length} documents ready. Takes a few seconds.`)}
          </p>
        </div>
        <Button busy={busy === "score" || running} disabled={!named || !docs.length} onClick={score} className="min-w-40">
          {running ? tr("Đang chấm…", "Scoring…") : a.deep ? tr("Chấm điểm lại", "Score again") : tr("Chấm điểm", "Score")}
        </Button>
        {running && (
          <div className="flex w-full flex-col gap-2">
            <Progress value={(100 * (a.progress.step || 0)) / (a.progress.total || 6)} label={tr("Tiến độ chấm", "Scoring progress")} />
            <span className="text-[13px] text-muted">{tr("Bước", "Step")} {a.progress.step || 0}/{a.progress.total || 6}: {a.progress.label ? tr(a.progress.label.vi, a.progress.label.en) : ""}</span>
          </div>
        )}
      </Card>
      {a.progress?.failed && <Notice tone="bad">{tr("Lần chấm vừa rồi bị lỗi. Hãy bấm Chấm điểm lại; nếu vẫn lỗi, thử bỏ tệp vừa tải lên.", "The last run failed. Press Score again; if it keeps failing, remove the file you just added.")}</Notice>}
      {err && <Notice tone="bad">{err}</Notice>}

      {a.summary && !running && <Results a={a} docs={docs} />}
    </>
  );
}

/* ---------- Dữ liệu mẫu: nhập tự động ---------- */

// Trùng với doanh nghiệp hư cấu trong bộ tài liệu mẫu (api/app/samples.py), để tên và mã số thuế khớp khi chấm.
const SAMPLE_COMPANY = { name: "Công ty TNHH Ví Dụ", tax_code: "0312345678", legal_type: "company", industry: "manufacturing", size_group: "medium" };
const SAMPLE_TONE: Record<string, string> = { missing: "text-bad", supplemented: "text-warn", eligible: "text-brand" };

function SamplePanel({ hasDocs, disabled, busy, onLoad }: { hasDocs: boolean; disabled: boolean; busy: string; onLoad: (scenario: string, scoreNow: boolean) => void }) {
  const { tr, pick } = useI18n();
  const { data: list } = useApi<any[]>("/simple/samples");
  const [scoreNow, setScoreNow] = useState(true);
  return (
    <Card className="!p-0">
      <details open={!hasDocs || undefined} className="group">
        <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-3 px-6 py-4">
          <span className="flex flex-col gap-0.5">
            <span className="text-[18px] font-bold">{tr("Dữ liệu mẫu: nhập tự động", "Sample data: auto-fill")}</span>
            <span className="text-[14px] text-muted">{tr("Chưa có tài liệu thật? Chọn một kịch bản: hệ thống tự điền doanh nghiệp mẫu, nạp bộ tài liệu và chấm điểm.", "No real documents? Pick a scenario: the system fills a sample company, loads documents and scores them.")}</span>
          </span>
          <span aria-hidden className="text-muted transition-transform group-open:rotate-180">▾</span>
        </summary>
        <div className="flex flex-col gap-4 border-t border-line px-6 py-5">
          {!list ? <Loading /> : (
            <div className="grid gap-3 md:grid-cols-3">
              {list.map((x) => (
                <div key={x.id} className="flex flex-col gap-2 rounded-[12px] border border-line bg-page p-4">
                  <span className={cx("text-[16px] font-bold", SAMPLE_TONE[x.id])}>{pick(x.title)}</span>
                  <span className="flex-1 text-[14px] leading-relaxed text-muted">{pick(x.description)}</span>
                  <Button busy={busy === `sample-${x.id}`} disabled={disabled || !!busy} onClick={() => onLoad(x.id, scoreNow)}>
                    {scoreNow ? tr("Nhập và chấm điểm", "Load and score") : tr("Nhập dữ liệu", "Load data")}
                  </Button>
                  <a href={`/api/simple/samples/${x.id}.zip`} className="text-center text-[13px] font-semibold">{tr("Tải bộ tài liệu về máy (.zip)", "Download the files (.zip)")}</a>
                </div>
              ))}
            </div>
          )}
          <label className="flex items-center gap-2 text-[14px]">
            <input type="checkbox" checked={scoreNow} onChange={(e) => setScoreNow(e.target.checked)} className="size-4 accent-[var(--color-brand)]" />
            {tr("Chấm điểm ngay sau khi nhập", "Score right after loading")}
          </label>
          <p className="m-0 text-[13px] text-muted">{tr("Tài liệu mẫu của một doanh nghiệp hư cấu, không có giá trị pháp lý. Nhập mẫu sẽ tạo hồ sơ mới thay cho hồ sơ đang làm.", "Documents of a fictitious company, with no legal value. Loading creates a new dossier in place of the current one.")}</p>
        </div>
      </details>
    </Card>
  );
}

/* ---------- Bước 1: doanh nghiệp ---------- */

function CompanyCard({ company, disabled, onSaved }: { company: any; disabled: boolean; onSaved: () => void }) {
  const { tr } = useI18n();
  const [f, setF] = useState({
    name: company.name || "", tax_code: company.tax_code || "", legal_type: company.legal_type || "company",
    industry: company.industry || "manufacturing", size_group: company.size_group === "household" ? "small" : company.size_group || "small",
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const up = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => (setF({ ...f, [k]: e.target.value }), setMsg(null));
  const taxBad = !!f.tax_code && !/^\d{10}(-\d{3})?$/.test(f.tax_code);
  const fillSample = () => (setF(SAMPLE_COMPANY), setMsg({ ok: true, text: tr("Đã điền thông tin mẫu, bấm “Lưu thông tin” để dùng.", "Sample details filled in; press Save to use them.") }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/simple/company", { method: "PUT", json: f });
      setMsg({ ok: true, text: tr("Đã lưu.", "Saved.") });
      onSaved();
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, tr) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={save} className="flex flex-col gap-4">
        <div className="flex flex-col gap-1">
          <h2 className="m-0 text-[18px] font-bold">{tr("1. Doanh nghiệp", "1. Company")}</h2>
          <p className="m-0 text-[14px] text-muted">{tr("Dùng để đối chiếu tên và mã số thuế trong tài liệu, và chọn ngưỡng tiêu chí tự nguyện theo quy mô.", "Used to match the name and tax code in documents and to set the voluntary threshold by size.")}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          <Field label={tr("Tên doanh nghiệp", "Company name")}>
            <input required value={f.name} onChange={up("name")} maxLength={255} className={inputCls} placeholder={tr("Ví dụ: Công ty TNHH ABC", "e.g. ABC Co., Ltd")} />
          </Field>
          <Field label={tr("Mã số thuế", "Tax code")} hint={tr("10 chữ số, hoặc 10 số kèm -xxx. Có thể bỏ trống.", "10 digits, or 10 digits plus -xxx. Optional.")}
            error={taxBad ? tr("Mã số thuế chưa đúng định dạng.", "Invalid tax code format.") : undefined}>
            <input value={f.tax_code} onChange={up("tax_code")} inputMode="numeric" maxLength={14} className={inputCls} placeholder="0312345678" />
          </Field>
          <Field label={tr("Loại hình", "Legal type")}>
            <select value={f.legal_type} onChange={up("legal_type")} className={inputCls}>
              <option value="company">{tr("Doanh nghiệp", "Company")}</option>
              <option value="household">{tr("Hộ kinh doanh", "Household business")}</option>
            </select>
          </Field>
          <Field label={tr("Ngành", "Industry")}>
            <select value={f.industry} onChange={up("industry")} className={inputCls}>
              {Object.entries(INDUSTRY).map(([k, [vi, en]]) => <option key={k} value={k}>{tr(vi, en)}</option>)}
            </select>
          </Field>
          {f.legal_type === "company" && (
            <Field label={tr("Quy mô", "Size")} hint={tr("Theo Nghị định 80/2021/NĐ-CP. Xem chi tiết ở trang Tra cứu pháp lý.", "Per Decree 80/2021. See the Legal library for details.")}>
              <select value={f.size_group} onChange={up("size_group")} className={inputCls}>
                {Object.entries(SIZE).filter(([k]) => k !== "household").map(([k, [vi, en]]) => <option key={k} value={k}>{tr(vi, en)}</option>)}
              </select>
            </Field>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" variant="secondary" busy={busy} disabled={disabled || taxBad || !f.name.trim()}>{tr("Lưu thông tin", "Save")}</Button>
          <Button variant="ghost" disabled={disabled} onClick={fillSample}>{tr("Điền thông tin mẫu", "Fill sample details")}</Button>
          <span className="text-[13px] text-muted">{tr(`Ngưỡng hiện tại: cần ${company.threshold} tiêu chí tự nguyện đạt.`, `Current threshold: ${company.threshold} voluntary criteria.`)}</span>
          {msg && <span className={cx("text-[13px] font-semibold", msg.ok ? "text-brand" : "text-bad")}>{msg.text}</span>}
        </div>
      </form>
    </Card>
  );
}

/* ---------- Bước 2: tài liệu ---------- */

const REJECT: Record<string, [string, string]> = {
  bad_type: ["định dạng không hỗ trợ", "unsupported type"],
  too_big: ["tệp quá lớn", "file too large"],
  empty: ["tệp rỗng", "empty file"],
  quota: ["vượt dung lượng của hồ sơ", "dossier storage limit reached"],
  duplicate: ["trùng tệp đã tải", "duplicate of an uploaded file"],
  locked: ["đang bị khoá", "locked"],
};
const FLAG: Record<string, [string, string]> = {
  image: ["Ảnh: chưa đọc được chữ", "Image: text not readable"],
  low_resolution: ["Độ phân giải thấp", "Low resolution"],
  password: ["Có mật khẩu", "Password-protected"],
  corrupt: ["Tệp hỏng", "Damaged file"],
  no_text: ["Bản quét, không có lớp chữ", "Scan without text layer"],
  archive: ["Tệp nén", "Archive"],
};

function DocumentsCard({ aid, docs, criteria, disabled, onChanged }: { aid: number; docs: any[]; criteria: any[]; disabled: boolean; onChanged: () => void }) {
  const { tr } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [uploading, setUploading] = useState<{ name: string; pct: number; i: number; n: number } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const code = Object.fromEntries(criteria.map((c: any) => [c.id, c.code]));
  useEffect(() => setNotes([]), [aid]);

  async function upload(files: File[]) {
    if (!files.length || disabled) return;
    const out: string[] = [];
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      setUploading({ name: f.name, pct: 0, i: i + 1, n: files.length });
      try {
        const r = await uploadFile(aid, f, {}, (pct) => setUploading({ name: f.name, pct, i: i + 1, n: files.length }));
        for (const x of r.rejected ?? []) out.push(`${x.filename}: ${tr(...((REJECT[x.reason] ?? [x.reason, x.reason]) as [string, string]))}`);
      } catch (e) {
        out.push(`${f.name}: ${errorText(e, tr)}`);
      }
    }
    setUploading(null);
    setNotes(out);
    onChanged();
  }

  async function remove(id: number) {
    try {
      await api(`/documents/${id}`, { method: "DELETE" });
    } catch (e) {
      setNotes([errorText(e, tr)]);
    }
    onChanged();
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[18px] font-bold">{tr("2. Tài liệu", "2. Documents")}</h2>
        <p className="m-0 text-[14px] text-muted">{tr("PDF có lớp chữ cho kết quả tốt nhất. Nhận PDF, JPG, PNG, DOCX, XLSX, ZIP; tối đa 20 MB mỗi tệp.", "Text PDFs work best. Accepts PDF, JPG, PNG, DOCX, XLSX, ZIP; up to 20 MB each.")}</p>
      </div>
      <div
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => (e.preventDefault(), setDrag(false), upload(Array.from(e.dataTransfer.files)))}
        className={cx("flex flex-col items-center gap-3 rounded-[12px] border-2 border-dashed px-4 py-8 text-center", drag ? "border-brand bg-brand-soft" : "border-line bg-page")}
      >
        <Icon name="upload" size={22} className="text-brand" />
        <p className="m-0 text-[15px]">{tr("Kéo thả tệp vào đây, hoặc", "Drag files here, or")}</p>
        <Button variant="secondary" disabled={disabled || !!uploading} onClick={() => input.current?.click()}>{tr("Chọn tệp", "Choose files")}</Button>
        <input ref={input} type="file" multiple hidden accept=".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.zip"
          onChange={(e) => (upload(Array.from(e.target.files ?? [])), (e.target.value = ""))} />
        {uploading && (
          <div className="flex w-full max-w-md flex-col gap-1.5">
            <Progress value={uploading.pct} label={tr("Tiến độ tải lên", "Upload progress")} />
            <span className="truncate text-[13px] text-muted">{uploading.i}/{uploading.n} · {uploading.name}</span>
          </div>
        )}
      </div>
      {notes.length > 0 && <Notice tone="warn" title={tr("Một số tệp không được nhận", "Some files were not accepted")}>{notes.map((n) => <div key={n}>{n}</div>)}</Notice>}
      {docs.length === 0 ? <Empty>{tr("Chưa có tài liệu. Tải tài liệu của bạn, hoặc chọn một bộ ở mục “Dữ liệu mẫu” phía trên để thử.", "No documents yet. Upload yours, or pick a set under “Sample data” above.")}</Empty> : (
        <ul className="m-0 flex list-none flex-col p-0">
          {docs.map((d: any) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-2.5 first:border-t-0">
              <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1">
                <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="truncate font-semibold">{d.filename}</a>
                <span className="flex flex-wrap items-center gap-1.5 text-[13px] text-muted">
                  {fmtSize(d.size)}
                  {(d.flags || []).filter((f: string) => FLAG[f]).map((f: string) => <Badge key={f} tone="warn">{tr(...FLAG[f])}</Badge>)}
                  {(d.criteria || []).map((cid: number) => code[cid] && <Badge key={cid} tone="info">{code[cid]}</Badge>)}
                </span>
              </div>
              <Button variant="ghost" disabled={disabled} onClick={() => remove(d.id)} aria-label={tr(`Xoá ${d.filename}`, `Remove ${d.filename}`)} className="!min-h-9 text-[14px]">{tr("Xoá", "Remove")}</Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ---------- Kết quả ---------- */

function Results({ a, docs }: { a: any; docs: any[] }) {
  const { tr, pick } = useI18n();
  const s = a.summary;
  const crit: Record<string, any> = Object.fromEntries(a.criteria.map((c: any) => [c.id, c]));
  const inScope = new Set<number>(a.in_scope);
  const mand = a.criteria.filter((c: any) => c.kind === "mandatory");
  const vol = a.criteria.filter((c: any) => c.kind === "voluntary" && inScope.has(c.id));
  const notYet = a.criteria.filter((c: any) => c.kind === "voluntary" && !inScope.has(c.id));
  const stale = docs.some((d: any) => d.uploaded_at > a.deep.at);
  const v = s.voluntary;

  const conds: [boolean, string][] = [
    [s.conditions.mandatory_all_pass, tr(`Tiêu chí bắt buộc đạt ${s.mandatory.pass}/${s.mandatory.total}`, `Mandatory criteria met ${s.mandatory.pass}/${s.mandatory.total}`)],
    [s.conditions.voluntary_threshold, v.exempt ? tr("Miễn ngưỡng tiêu chí tự nguyện", "Exempt from the voluntary threshold") : tr(`Tiêu chí tự nguyện đạt ${v.pass}/${v.threshold} (ngưỡng theo quy mô)`, `Voluntary criteria met ${v.pass}/${v.threshold} (size threshold)`)],
    [s.conditions.groups_covered, s.missing_groups.length ? tr(`Chưa có tiêu chí tự nguyện ở nhóm ${s.missing_groups.join(", ")}`, `No voluntary criterion in group ${s.missing_groups.join(", ")}`) : tr("Tiêu chí tự nguyện có ở cả ba nhóm E, S, G", "Voluntary criteria cover E, S and G")],
  ];

  return (
    <section id="ket-qua" aria-label={tr("Kết quả", "Results")} className="flex scroll-mt-24 flex-col gap-6">
      {stale && <Notice tone="warn">{tr("Có tài liệu mới hoặc đã đổi sau lần chấm gần nhất. Bấm “Chấm điểm lại” để cập nhật kết quả.", "Documents changed after the last run. Press “Score again” to update.")}</Notice>}
      <div className={cx("flex flex-wrap items-center gap-6 rounded-[14px] border p-6", s.eligible ? "border-[#b9d7c2] bg-brand-soft" : "border-bad-line bg-bad-soft")}>
        <div className="flex size-28 shrink-0 flex-col items-center justify-center rounded-full border-[6px] border-white bg-white/70">
          <span className="text-[34px] font-bold leading-none">{s.score}</span>
          <span className="text-[12px] text-muted">/ 100</span>
        </div>
        <div className="flex flex-[1_1_320px] flex-col gap-2">
          <h2 className={cx("m-0 flex items-center gap-2 text-[22px] font-bold", s.eligible ? "text-brand" : "text-bad")}>
            <Icon name={s.eligible ? "check" : "x"} size={22} />
            {s.eligible ? tr("Đủ điều kiện theo khung ESG", "Eligible under the ESG framework") : tr("Chưa đủ điều kiện theo khung ESG", "Not yet eligible under the ESG framework")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
            {conds.map(([ok, text]) => (
              <li key={text} className="flex items-center gap-2">
                <Icon name={ok ? "check" : "x"} className={ok ? "text-brand" : "text-bad"} />
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {(["E", "S", "G"] as const).map((g) => (
          <Stat key={g} label={tr(...GROUP[g])} value={`${s.groups[g].score}%`} sub={tr(`${s.groups[g].pass}/${s.groups[g].total} tiêu chí đạt`, `${s.groups[g].pass}/${s.groups[g].total} met`)} />
        ))}
      </div>

      {a.suggestions?.first?.length > 0 && (
        <Card className="flex flex-col gap-3">
          <h2 className="m-0 text-[18px] font-bold">{tr("Nên khắc phục trước", "Fix these first")}</h2>
          <ol className="m-0 flex flex-col gap-2 pl-5">
            {a.suggestions.first.map((x: any) => {
              const c = crit[x.criterion_id];
              return (
                <li key={x.criterion_id} className="text-[15px]">
                  <a href={`#c-${c.code}`} className="font-semibold">{c.code} · {pick(c.title)}</a> <GainChip gain={x.gain} />
                  <span className="block text-[14px] text-muted">{pick(a.results[x.criterion_id]?.reason) || tr("Chưa có tài liệu.", "No document yet.")}</span>
                </li>
              );
            })}
          </ol>
          {a.suggestions.voluntary_needed > 0 && (
            <p className="m-0 text-[14px] text-muted">
              {tr(`Cần thêm ${a.suggestions.voluntary_needed} tiêu chí tự nguyện đạt. Xem danh sách tiêu chí tự nguyện chưa có tài liệu ở cuối trang.`, `${a.suggestions.voluntary_needed} more voluntary criteria are needed. See the voluntary criteria without documents at the bottom.`)}
            </p>
          )}
        </Card>
      )}

      <CriteriaTable title={tr("Tiêu chí bắt buộc", "Mandatory criteria")} list={mand} a={a} />
      <CriteriaTable title={tr("Tiêu chí tự nguyện có tài liệu", "Voluntary criteria with documents")} list={vol} a={a}
        empty={tr("Chưa tài liệu nào khớp với tiêu chí tự nguyện.", "No document matched a voluntary criterion.")} />

      {notYet.length > 0 && (
        <Card className="flex flex-col gap-2">
          <details>
            <summary className="cursor-pointer text-[18px] font-bold">{tr(`Tiêu chí tự nguyện chưa có tài liệu (${notYet.length})`, `Voluntary criteria without documents (${notYet.length})`)}</summary>
            <p className="mb-2 mt-2 text-[14px] text-muted">{tr("Tải thêm tài liệu cho các tiêu chí dưới đây để tăng số tiêu chí tự nguyện đạt, rồi chấm lại.", "Upload documents for these to raise the voluntary count, then score again.")}</p>
            <ul className="m-0 flex list-none flex-col p-0">
              {notYet.map((c: any) => (
                <li key={c.id} id={`c-${c.code}`} className="flex scroll-mt-24 flex-col gap-0.5 border-t border-line py-2.5">
                  <span className="font-semibold">{c.code} · {pick(c.title)} <span className="font-normal text-muted">({tr(...GROUP[c.grp])})</span></span>
                  {pick(c.evidence) && <span className="text-[14px] text-muted">{tr("Tài liệu chấp nhận:", "Accepted evidence:")} {pick(c.evidence)}</span>}
                </li>
              ))}
            </ul>
          </details>
        </Card>
      )}
    </section>
  );
}

function CriteriaTable({ title, list, a, empty }: { title: string; list: any[]; a: any; empty?: string }) {
  const { tr, pick } = useI18n();
  const gains = a.summary.gains as Record<string, number>;
  return (
    <Card className="flex flex-col">
      <h2 className="m-0 mb-2 text-[18px] font-bold">{title}</h2>
      {list.length === 0 && empty && <p className="m-0 text-[14px] text-muted">{empty}</p>}
      {list.map((c: any) => {
        const r = a.results[c.id];
        const status = r?.status ?? (c.applicable ? "missing" : "na");
        return (
          <div key={c.id} id={`c-${c.code}`} className="flex scroll-mt-24 flex-col gap-1.5 border-t border-line py-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-semibold">{c.code} · {pick(c.title)} <span className="font-normal text-muted">({tr(...GROUP[c.grp])})</span></span>
              <span className="flex items-center gap-2">
                {!!gains[c.id] && <GainChip gain={gains[c.id]} />}
                <StatusBadge status={status} />
              </span>
            </div>
            {r?.reason && <p className="m-0 text-[14px] leading-relaxed">{pick(r.reason)}</p>}
            {(r?.evidence || []).filter((e: any) => e.excerpt).map((e: any, i: number) => (
              <p key={i} className="m-0 rounded-[8px] bg-page px-3 py-2 text-[13px] text-muted">
                <a href={`/api/documents/${e.doc_id}/file#page=${e.page || 1}`} target="_blank" rel="noreferrer" className="font-semibold">{e.filename}, {tr("trang", "page")} {e.page}</a>: “{e.excerpt}”
              </p>
            ))}
            {status === "missing" && pick(c.evidence) && <p className="m-0 text-[13px] text-muted">{tr("Tài liệu chấp nhận:", "Accepted evidence:")} {pick(c.evidence)}{c.legal_basis ? ` · ${tr("Căn cứ", "Basis")}: ${c.legal_basis}` : ""}</p>}
          </div>
        );
      })}
    </Card>
  );
}
