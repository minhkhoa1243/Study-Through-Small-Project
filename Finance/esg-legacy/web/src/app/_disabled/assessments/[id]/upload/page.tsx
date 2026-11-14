"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentSteps } from "@/components/AssessmentSteps";
import { Badge, Button, Card, cx, ErrorNote, GROUP, inputCls, Loading, Modal, Notice, PageHeader, Progress } from "@/components/ui";
import { api, ApiError, uploadFile } from "@/lib/api";
import { isBusy, useApi } from "@/lib/hooks";
import { errorText, fmtDateTime, fmtSize, useI18n } from "@/lib/i18n";

type Up = { key: string; file: File; pct: number; state: "queued" | "uploading" | "done" | "error"; error?: string; criterion?: number; kind: string };
const ACCEPT = ".pdf,.jpg,.jpeg,.png,.docx,.xlsx,.zip";

async function filesFromDrop(e: React.DragEvent): Promise<File[]> {
  const items = Array.from(e.dataTransfer.items ?? []);
  const entries = items.map((i) => (i as any).webkitGetAsEntry?.()).filter(Boolean);
  if (!entries.length) return Array.from(e.dataTransfer.files);
  const out: File[] = [];
  async function walk(entry: any): Promise<void> {
    if (entry.isFile) out.push(await new Promise<File>((res, rej) => entry.file(res, rej)));
    else if (entry.isDirectory) {
      const reader = entry.createReader();
      let batch: any[];
      do {
        batch = await new Promise<any[]>((res, rej) => reader.readEntries(res, rej));
        for (const child of batch) await walk(child);
      } while (batch.length);
    }
  }
  for (const en of entries) await walk(en);
  return out;
}

export default function UploadPage() {
  return (
    <AppShell roles={["business"]} wide>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const aid = Number(id);
  const { tr, pick } = useI18n();
  const router = useRouter();
  const { data: a, error, reload } = useApi<any>(`/assessments/${id}`, isBusy);
  const [ups, setUps] = useState<Up[]>([]);
  const [drag, setDrag] = useState(false);
  const [target, setTarget] = useState<{ criterion?: number; kind: string } | null>(null);
  const [linkDoc, setLinkDoc] = useState<any>(null);
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const dirInput = useRef<HTMLInputElement>(null);

  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;

  const crit = Object.fromEntries(a.criteria.map((c: any) => [c.id, c]));
  const scope = a.in_scope.map((cid: number) => crit[cid]);
  const live = a.documents.filter((d: any) => !d.superseded);
  const evidence = live.filter((d: any) => d.kind === "evidence");
  const locked = new Set<number>(a.locked);
  const covered = scope.filter((c: any) => evidence.some((d: any) => d.criteria.includes(c.id) && d.scan !== "infected"));

  function reasonText(r: string) {
    const m: Record<string, [string, string]> = {
      bad_type: ["Định dạng không nhận", "File type not accepted"], too_big: ["Quá 50 MB", "Over 50 MB"], empty: ["Tệp rỗng", "Empty file"],
      quota: ["Vượt 500 MB của đợt", "Over the 500 MB assessment limit"], duplicate: ["Trùng tệp đã có", "Duplicate of an existing file"], locked: ["Đang bị khoá do thẩm tra", "Locked for verification"],
    };
    return m[r] ? tr(...m[r]) : r;
  }

  async function runOne(u: Up) {
    setUps((x) => x.map((y) => (y.key === u.key ? { ...y, state: "uploading", pct: 0, error: undefined } : y)));
    try {
      const extra: Record<string, string> = { kind: u.kind };
      if (u.criterion) extra.criterion_id = String(u.criterion);
      const res = await uploadFile(aid, u.file, extra, (pct) => setUps((x) => x.map((y) => (y.key === u.key ? { ...y, pct } : y))));
      const rej = res.rejected?.[0];
      setUps((x) => x.map((y) => (y.key === u.key ? { ...y, pct: 100, state: rej ? "error" : "done", error: rej ? reasonText(rej.reason) : undefined } : y)));
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 0 ? tr("Mất kết nối. Bấm “Tải lại”.", "Connection lost. Click “Retry”.") : errorText(e, tr);
      setUps((x) => x.map((y) => (y.key === u.key ? { ...y, state: "error", error: msg } : y)));
    }
  }

  async function addFiles(files: File[], t: { criterion?: number; kind: string } = { kind: "evidence" }) {
    const ok = files.filter((f) => !f.name.startsWith("."));
    const batch: Up[] = ok.map((file, i) => ({ key: `${Date.now()}-${i}-${file.name}`, file, pct: 0, state: "queued", criterion: t.criterion, kind: t.kind }));
    setUps((x) => [...batch, ...x.filter((y) => y.state !== "done")]);
    const queue = [...batch];
    const worker = async () => {
      for (let u = queue.shift(); u; u = queue.shift()) await runOne(u);
    };
    await Promise.all([worker(), worker(), worker()]);
    reload();
  }

  function pick1(t: { criterion?: number; kind: string }) {
    setTarget(t);
    setTimeout(() => fileInput.current?.click(), 0);
  }

  async function removeDoc(d: any) {
    if (!confirm(tr(`Xoá tệp ${d.filename} khỏi đợt này?`, `Remove ${d.filename} from this assessment?`))) return;
    try {
      await api(`/documents/${d.id}`, { method: "DELETE" });
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    }
  }

  async function start() {
    setStarting(true);
    setErr("");
    try {
      await api(`/assessments/${id}/basic-check`, { method: "POST" });
      router.push(`/assessments/${id}/processing`);
    } catch (e) {
      setErr(errorText(e, tr));
      setStarting(false);
    }
  }

  const flagText = (f: string) =>
    ({ password: tr("Có mật khẩu", "Password-protected"), corrupt: tr("Tệp hỏng", "Damaged"), image: tr("Ảnh, cần người xem", "Image, needs review"), low_resolution: tr("Ảnh quá mờ", "Low resolution"), no_text: tr("Bản quét chưa có lớp chữ", "Scan without text layer"), archive: tr("Tệp nén", "Archive") })[f] ?? f;

  return (
    <>
      <PageHeader title={tr("Tải tài liệu và nhập số liệu", "Documents and figures")} sub={`${a.period} · ${a.company.name}`} />
      <AssessmentSteps id={a.id} current={3} />
      {locked.size > 0 && <Notice tone="warn" title={tr("Một phần hồ sơ đang được thẩm tra", "Part of the dossier is under verification")}>{tr("Các tiêu chí có biểu tượng khoá không sửa được cho tới khi chuyên viên xong, trừ mục được yêu cầu bổ sung.", "Criteria with a lock cannot be edited until the verifier finishes, except items returned for supplements.")}</Notice>}
      <input ref={fileInput} type="file" multiple accept={ACCEPT} className="hidden" onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) addFiles(f, target ?? { kind: "evidence" }); }} />
      <input ref={dirInput} type="file" multiple className="hidden" {...({ webkitdirectory: "", directory: "" } as any)} onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) addFiles(f); }} />

      <div className="grid items-start gap-6 lg:grid-cols-[1fr_320px]">
        <div className="flex min-w-0 flex-col gap-6">
          <section aria-label={tr("Vùng tải tệp", "Drop zone")}
            onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
            onDrop={async (e) => { e.preventDefault(); setDrag(false); addFiles(await filesFromDrop(e)); }}
            className={cx("flex flex-col items-center gap-3 rounded-[14px] border-2 border-dashed p-8 text-center transition-colors", drag ? "border-brand bg-brand-soft" : "border-[#9fc4ad] bg-white")}>
            <svg aria-hidden width="40" height="40" viewBox="0 0 40 40" fill="none" stroke="#1F6B45" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 27V11" /><path d="M13 17l7-7 7 7" /><path d="M8 27v3a3 3 0 003 3h18a3 3 0 003-3v-3" /></svg>
            <p className="m-0 text-[17px] font-semibold">{tr("Kéo thả tệp hoặc cả thư mục vào đây", "Drag files or a whole folder here")}</p>
            <p className="m-0 text-[14px] text-muted">{tr("PDF, JPG, PNG, DOCX, XLSX, ZIP · tối đa 50 MB mỗi tệp, 500 MB mỗi đợt. Hệ thống tự xếp tài liệu vào đúng tiêu chí; bạn sửa được.", "PDF, JPG, PNG, DOCX, XLSX, ZIP · max 50 MB per file, 500 MB per assessment. Files are sorted into criteria automatically; you can change it.")}</p>
            <div className="flex flex-wrap justify-center gap-3">
              <Button onClick={() => pick1({ kind: "evidence" })}>{tr("Chọn tệp từ máy", "Choose files")}</Button>
              <Button variant="secondary" onClick={() => dirInput.current?.click()}>{tr("Chọn cả thư mục", "Choose a folder")}</Button>
            </div>
          </section>

          {ups.length > 0 && (
            <Card className="flex flex-col gap-3 !p-5" aria-live="polite">
              <div className="flex items-center justify-between">
                <h2 className="m-0 text-[16px] font-semibold">{tr("Tiến trình tải", "Upload progress")}</h2>
                <button className="text-[13px] font-semibold text-brand underline" onClick={() => setUps((x) => x.filter((u) => u.state !== "done"))}>{tr("Ẩn tệp đã xong", "Hide finished")}</button>
              </div>
              {ups.map((u) => (
                <div key={u.key} className="flex flex-wrap items-center gap-3 border-t border-line pt-3 text-[14px]">
                  <span className="min-w-0 flex-[1_1_200px] truncate font-semibold">{u.file.name} <span className="font-normal text-muted">· {fmtSize(u.file.size)}</span></span>
                  {u.state === "uploading" || u.state === "queued" ? <Progress value={u.pct} className="flex-[1_1_120px]" label={u.file.name} /> : null}
                  {u.state === "done" && <Badge tone="ok" icon="check">{tr("Đã tải", "Uploaded")}</Badge>}
                  {u.state === "error" && (<><Badge tone="bad" icon="x">{u.error}</Badge>{u.error && !/Trùng|Duplicate|Định dạng|type|50 MB|rỗng|Empty/.test(u.error) && <Button variant="secondary" className="!min-h-9" onClick={() => runOne(u).then(reload)}>{tr("Tải lại", "Retry")}</Button>}</>)}
                  {u.state === "queued" && <span className="text-muted">{tr("Đang chờ", "Queued")}</span>}
                </div>
              ))}
            </Card>
          )}
          {err && <Notice tone="bad">{err}</Notice>}

          <Card className="flex flex-col gap-2" aria-label={tr("Danh mục tài liệu theo tiêu chí", "Documents by criterion")}>
            <h2 className="m-0 mb-1 text-[18px] font-semibold">{tr("Danh mục tài liệu theo tiêu chí", "Documents by criterion")}</h2>
            {(["E", "S", "G"] as const).map((g) => {
              const items = scope.filter((c: any) => c.grp === g);
              if (!items.length) return null;
              return (
                <div key={g}>
                  <h3 className="m-0 mt-4 text-[13px] font-semibold uppercase text-muted">{tr(...GROUP[g])} ({g})</h3>
                  {items.map((c: any) => {
                    const docs = live.filter((d: any) => d.criteria.includes(c.id));
                    const isLocked = locked.has(c.id);
                    const na = c.kind === "mandatory" && !c.applicable;
                    return (
                      <div key={c.id} className="flex flex-col gap-2 border-t border-line py-3">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div className="flex min-w-0 flex-col">
                            <span className="text-[15px] font-semibold">{pick(c.title)} {isLocked && <span title={tr("Đang khoá do thẩm tra", "Locked for verification")}>🔒</span>}</span>
                            <span className="text-[13px] text-muted">{c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}{pick(c.evidence) ? ` · ${pick(c.evidence)}` : ""}</span>
                          </div>
                          {na ? <Badge>{tr("Không áp dụng", "Not applicable")}</Badge> : docs.length === 0 ? (
                            <Button variant="secondary" className="!min-h-10" disabled={isLocked} onClick={() => pick1({ criterion: c.id, kind: "evidence" })}>{tr("Tải lên", "Upload")}</Button>
                          ) : (
                            <Button variant="ghost" className="!min-h-10" disabled={isLocked} onClick={() => pick1({ criterion: c.id, kind: "evidence" })}>{tr("Thêm tệp", "Add file")}</Button>
                          )}
                        </div>
                        {docs.map((d: any) => (
                          <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-page px-3 py-2 text-[14px]">
                            <span className="min-w-0 truncate">
                              <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="font-semibold">{d.filename}</a>
                              <span className="text-muted"> · {fmtSize(d.size)}{d.version > 1 ? ` · ${tr("bản", "v")}${d.version}` : ""}{d.auto_linked ? ` · ${tr("tự xếp", "auto-sorted")}` : ""}</span>
                            </span>
                            <span className="flex flex-wrap items-center gap-2">
                              {d.scan === "infected" && <Badge tone="bad" icon="x">{tr("Nhiễm mã độc, đã chặn", "Malware, blocked")}</Badge>}
                              {d.flags.map((f: string) => <Badge key={f} tone="warn" icon="alert">{flagText(f)}</Badge>)}
                              {d.scan !== "infected" && d.flags.length === 0 && <Badge tone="ok" icon="check">{tr("Đã tải", "Uploaded")}</Badge>}
                              <button className="font-semibold text-brand underline disabled:opacity-50" disabled={isLocked} onClick={() => setLinkDoc(d)}>{tr("Gắn tiêu chí", "Criteria")}</button>
                              <button className="font-semibold text-bad underline disabled:opacity-50" disabled={isLocked} onClick={() => removeDoc(d)}>{tr("Xoá", "Remove")}</button>
                            </span>
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {evidence.filter((d: any) => d.criteria.length === 0).length > 0 && (
              <div className="mt-4">
                <h3 className="m-0 text-[13px] font-semibold uppercase text-warn">{tr("Chưa xếp được vào tiêu chí", "Not yet sorted")}</h3>
                {evidence.filter((d: any) => d.criteria.length === 0).map((d: any) => (
                  <div key={d.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-warn-soft px-3 py-2 text-[14px]">
                    <span className="font-semibold">{d.filename}</span>
                    <span className="flex gap-3"><button className="font-semibold text-brand underline" onClick={() => setLinkDoc(d)}>{tr("Gắn tiêu chí", "Assign criteria")}</button><button className="font-semibold text-bad underline" onClick={() => removeDoc(d)}>{tr("Xoá", "Remove")}</button></span>
                  </div>
                ))}
                <p className="m-0 mt-1 text-[13px] text-muted">{tr("Kiểm tra cơ bản sẽ thử tự xếp lại các tệp này.", "The basic check will try to sort these again.")}</p>
              </div>
            )}
          </Card>

          <Metrics a={a} reload={reload} />

          <Card className="flex flex-col gap-3">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Hợp đồng vay (nếu ngân hàng yêu cầu)", "Loan contract (if the bank asks)")}</h2>
            <p className="m-0 text-[14px] text-muted">{tr("Đính kèm để đưa vào bộ hồ sơ khi phát hành mã. Không dùng để chấm điểm.", "Attached to the dossier when you issue a code. Not used for scoring.")}</p>
            {live.filter((d: any) => d.kind === "loan_contract").map((d: any) => (
              <div key={d.id} className="flex items-center justify-between rounded-[10px] bg-page px-3 py-2 text-[14px]">
                <a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer" className="font-semibold">{d.filename}</a>
                <button className="font-semibold text-bad underline" onClick={() => removeDoc(d)}>{tr("Xoá", "Remove")}</button>
              </div>
            ))}
            <div><Button variant="secondary" onClick={() => pick1({ kind: "loan_contract" })}>{tr("Đính kèm hợp đồng vay", "Attach loan contract")}</Button></div>
          </Card>

          {a.documents.some((d: any) => d.superseded) && (
            <details className="rounded-[14px] border border-line bg-white p-5 text-[14px]">
              <summary className="cursor-pointer font-semibold">{tr("Bản cũ đã được thay", "Replaced versions")}</summary>
              <ul className="m-0 mt-2 list-none p-0">
                {a.documents.filter((d: any) => d.superseded).map((d: any) => (
                  <li key={d.id} className="border-t border-line py-2"><a href={`/api/documents/${d.id}/file`} target="_blank" rel="noreferrer">{d.filename}</a> <span className="text-muted">· {tr("bản", "v")}{d.version} · {fmtDateTime(d.uploaded_at)}</span></li>
                ))}
              </ul>
            </details>
          )}
        </div>

        <aside aria-label={tr("Tiến độ hồ sơ", "Dossier progress")} className="flex flex-col gap-4 rounded-[14px] border border-line bg-white p-6 lg:sticky lg:top-4">
          <h2 className="m-0 text-[18px] font-semibold">{tr("Tiến độ hồ sơ", "Dossier progress")}</h2>
          <span className="text-[28px] font-bold">{covered.length} / {scope.length} <span className="text-[15px] font-normal text-muted">{tr("tiêu chí có tài liệu", "criteria with documents")}</span></span>
          <Progress value={(100 * covered.length) / Math.max(1, scope.length)} label={tr("Tiến độ", "Progress")} />
          <p className="m-0 text-[14px] leading-relaxed text-muted">{tr("Bạn có thể kiểm tra ngay cả khi còn thiếu. Tiêu chí chưa có tài liệu sẽ ghi “Thiếu bằng chứng” và bổ sung sau được.", "You can check even with gaps. Criteria without documents show “Missing evidence” and can be filled later.")}</p>
          <Button busy={starting || isBusy(a)} onClick={start} className="min-h-12">{isBusy(a) ? tr("Đang kiểm tra…", "Checking…") : tr("Bắt đầu kiểm tra", "Start check")}</Button>
          <p className="m-0 text-[13px] text-muted">{tr("Kiểm tra cơ bản miễn phí, chạy lại không giới hạn.", "The basic check is free and unlimited.")}</p>
          <hr className="m-0 border-0 border-t border-line" />
          <p className="m-0 text-[13px] leading-relaxed text-muted">{tr("Tài liệu được mã hoá, chỉ bạn và chuyên viên được giao xem được. Ngân hàng chỉ thấy khi bạn gửi mã hồ sơ.", "Documents are encrypted; only you and the assigned verifier can see them. Banks see them only when you send a dossier code.")}</p>
        </aside>
      </div>

      <LinkModal doc={linkDoc} a={a} onClose={() => setLinkDoc(null)} onSaved={() => { setLinkDoc(null); reload(); }} />
    </>
  );
}

function LinkModal({ doc, a, onClose, onSaved }: { doc: any; a: any; onClose: () => void; onSaved: () => void }) {
  const { tr, pick } = useI18n();
  const [sel, setSel] = useState<number[]>([]);
  const [err, setErr] = useState("");
  const [key, setKey] = useState<number | null>(null);
  if (doc && key !== doc.id) {
    setKey(doc.id);
    setSel(doc.criteria);
  }
  if (!doc) return null;
  const crit = Object.fromEntries(a.criteria.map((c: any) => [c.id, c]));
  async function save() {
    try {
      await api(`/documents/${doc.id}`, { method: "PATCH", json: { criteria: sel } });
      onSaved();
    } catch (e) {
      setErr(errorText(e, tr));
    }
  }
  return (
    <Modal open title={tr(`Gắn ${doc.filename} vào tiêu chí`, `Attach ${doc.filename} to criteria`)} onClose={onClose} wide>
      <p className="m-0 mb-3 text-[14px] text-muted">{tr("Một tài liệu gắn được vào nhiều tiêu chí.", "One document can support several criteria.")}</p>
      <div className="grid max-h-[50vh] gap-2 overflow-auto md:grid-cols-2">
        {a.in_scope.map((cid: number) => (
          <label key={cid} className="flex items-start gap-2 rounded-lg border border-line p-2 text-[14px]">
            <input type="checkbox" className="mt-1" checked={sel.includes(cid)} disabled={a.locked.includes(cid)} onChange={() => setSel((s) => (s.includes(cid) ? s.filter((x) => x !== cid) : [...s, cid]))} />
            <span><b>{crit[cid].grp}</b> · {pick(crit[cid].title)}</span>
          </label>
        ))}
      </div>
      {err && <div className="mt-3"><Notice tone="bad">{err}</Notice></div>}
      <div className="mt-4 flex justify-end gap-3"><Button variant="secondary" onClick={onClose}>{tr("Huỷ", "Cancel")}</Button><Button onClick={save}>{tr("Lưu", "Save")}</Button></div>
    </Modal>
  );
}

const METRICS = [
  { key: "electricity", vi: "Điện tiêu thụ", en: "Electricity", unit: "kWh" },
  { key: "water", vi: "Nước sử dụng", en: "Water", unit: "m³" },
  { key: "fuel", vi: "Nhiên liệu", en: "Fuel", unit: "lít" },
  { key: "waste", vi: "Chất thải phát sinh", en: "Waste", unit: "tấn" },
];

function Metrics({ a, reload }: { a: any; reload: () => void }) {
  const { tr } = useI18n();
  const init = Object.fromEntries(a.metrics.map((m: any) => [m.key, m]));
  const [rows, setRows] = useState<Record<string, { value: string; unit: string; document_id: number | null }>>(() =>
    Object.fromEntries(METRICS.map((m) => [m.key, { value: init[m.key]?.value?.toString() ?? "", unit: init[m.key]?.unit ?? m.unit, document_id: init[m.key]?.document_id ?? null }])));
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const docs = a.documents.filter((d: any) => !d.superseded);
  async function save() {
    setErr("");
    try {
      const body = Object.entries(rows).filter(([, r]) => r.value !== "").map(([key, r]) => ({ key, value: Number(r.value), unit: r.unit, document_id: r.document_id }));
      await api(`/assessments/${a.id}/metrics`, { method: "PUT", json: body });
      setSaved(true);
      reload();
    } catch (e) {
      setErr(errorText(e, tr));
    }
  }
  return (
    <Card className="flex flex-col gap-3">
      <h2 className="m-0 text-[18px] font-semibold">{tr("Số liệu định lượng", "Quantitative figures")}</h2>
      <p className="m-0 text-[14px] text-muted">{tr("Mỗi số liệu nên gắn chứng từ (hoá đơn, bảng kê). Số liệu không có chứng từ vẫn lưu nhưng mang nhãn “Tự khai”.", "Each figure should link to a supporting document. Figures without one are saved as “Self-declared”.")}</p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse text-left text-[14px]">
          <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Chỉ số", "Metric")}</th><th className="font-semibold">{tr("Giá trị năm", "Annual value")}</th><th className="font-semibold">{tr("Đơn vị", "Unit")}</th><th className="font-semibold">{tr("Chứng từ", "Evidence")}</th><th /></tr></thead>
          <tbody>
            {METRICS.map((m) => {
              const r = rows[m.key];
              const upd = (k: string, v: any) => { setSaved(false); setRows((x) => ({ ...x, [m.key]: { ...x[m.key], [k]: v } })); };
              return (
                <tr key={m.key} className="border-t border-line">
                  <td className="py-2 pr-2 font-semibold">{tr(m.vi, m.en)}</td>
                  <td className="pr-2"><input type="number" min={0} step="any" aria-label={tr(m.vi, m.en)} value={r.value} onChange={(e) => upd("value", e.target.value)} className={inputCls + " !min-h-10 max-w-36"} /></td>
                  <td className="pr-2"><input aria-label={tr("Đơn vị", "Unit")} value={r.unit} onChange={(e) => upd("unit", e.target.value)} className={inputCls + " !min-h-10 max-w-24"} /></td>
                  <td className="pr-2">
                    <select aria-label={tr("Chứng từ", "Evidence")} value={r.document_id ?? ""} onChange={(e) => upd("document_id", e.target.value ? Number(e.target.value) : null)} className={inputCls + " !min-h-10 max-w-56"}>
                      <option value="">{tr("— Chưa gắn —", "— None —")}</option>
                      {docs.map((d: any) => <option key={d.id} value={d.id}>{d.filename}</option>)}
                    </select>
                  </td>
                  <td>{r.value !== "" && (r.document_id ? <Badge tone="ok" icon="check">{tr("Có chứng từ", "Evidenced")}</Badge> : <Badge tone="warn" icon="alert">{tr("Tự khai", "Self-declared")}</Badge>)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {err && <Notice tone="bad">{err}</Notice>}
      <div><Button variant="secondary" onClick={save}>{saved ? tr("Đã lưu số liệu", "Figures saved") : tr("Lưu số liệu", "Save figures")}</Button></div>
    </Card>
  );
}
