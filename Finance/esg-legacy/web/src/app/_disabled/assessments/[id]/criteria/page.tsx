"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentSteps } from "@/components/AssessmentSteps";
import { Badge, Button, Card, cx, ErrorNote, GROUP, Loading, Notice, PageHeader } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { errorText, useI18n } from "@/lib/i18n";

export default function CriteriaPage() {
  return (
    <AppShell roles={["business"]} wide>
      <Inner />
    </AppShell>
  );
}

function Inner() {
  const { id } = useParams<{ id: string }>();
  const { tr, pick } = useI18n();
  const router = useRouter();
  const { data: a, error } = useApi<any>(`/assessments/${id}`);
  const [sel, setSel] = useState<number[]>([]);
  const [fw, setFw] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (a) {
      setSel(a.selected);
      setFw(a.frameworks);
    }
  }, [a]);

  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const locked = a.locked.length > 0;
  const vol = a.criteria.filter((c: any) => c.kind === "voluntary");
  const mand = a.criteria.filter((c: any) => c.kind === "mandatory");
  const byGroup = (g: string) => vol.filter((c: any) => c.grp === g);
  const emptyGroups = (["E", "S", "G"] as const).filter((g) => !byGroup(g).some((c: any) => sel.includes(c.id)));
  const exempt = a.company.intl_standard;
  const toggle = (cid: number) => { setSaved(false); setSel((s) => (s.includes(cid) ? s.filter((x) => x !== cid) : [...s, cid])); };

  async function save(next: boolean) {
    setBusy(true);
    setErr("");
    try {
      await api(`/assessments/${id}/selection`, { method: "PUT", json: { selected: sel, frameworks: fw } });
      setSaved(true);
      if (next) router.push(`/assessments/${id}/upload`);
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title={tr("Chọn bộ tiêu chí", "Choose criteria")} sub={`${a.period} · ${a.company.name} · ${a.version}`} />
      <AssessmentSteps id={a.id} current={2} />
      {locked && <Notice tone="warn">{tr("Hồ sơ đang được thẩm tra nên không đổi được tiêu chí.", "The dossier is under verification, so criteria cannot change.")}</Notice>}

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="m-0 text-[18px] font-semibold">{tr("Khung ESG Việt Nam theo Quyết định 46/2026/QĐ-TTg", "Vietnam ESG framework (Decision 46/2026/QD-TTg)")}</h2>
          <Badge tone="ok" icon="lock">{tr("Luôn bật", "Always on")}</Badge>
        </div>
        <p className="m-0 text-[14px] text-muted">{tr(`${mand.length} tiêu chí bắt buộc theo pháp luật luôn được tính. Tiêu chí không áp dụng cho ngành hoặc loại hình của bạn được ghi “Không áp dụng”.`, `${mand.length} legally mandatory criteria always count. Criteria that don't apply to your industry or legal type are marked “Not applicable”.`)}</p>
        <details className="text-[14px]">
          <summary className="cursor-pointer font-semibold text-brand">{tr("Xem tiêu chí bắt buộc", "Show mandatory criteria")}</summary>
          <ul className="m-0 mt-2 grid list-none gap-2 p-0 md:grid-cols-2">
            {mand.map((c: any) => (
              <li key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-page px-3 py-2">
                <span><b>{c.grp}</b> · {pick(c.title)}</span>
                {!c.applicable && <Badge>{tr("Không áp dụng", "N/A")}</Badge>}
              </li>
            ))}
          </ul>
        </details>
      </Card>

      <Card className="flex flex-col gap-4">
        <h2 className="m-0 text-[18px] font-semibold">{tr("Khung mở rộng gợi ý", "Suggested optional frameworks")}</h2>
        <p className="m-0 text-[14px] text-muted">{tr("Khung mở rộng có điểm riêng, không cộng vào điểm ESG Việt Nam. Chỉ khung bạn bật mới được tính.", "Optional frameworks have their own scores and never add to the Vietnam ESG score. Only enabled frameworks count.")}</p>
        <div className="grid gap-3 md:grid-cols-2">
          {a.framework_options.map((f: any) => (
            <label key={f.id} className={cx("flex cursor-pointer flex-col gap-2 rounded-[12px] border-2 p-4", fw.includes(f.id) ? "border-brand bg-brand-soft" : "border-line", locked && "pointer-events-none opacity-70")}>
              <span className="flex items-start justify-between gap-2">
                <span className="flex items-start gap-2 font-semibold">
                  <input type="checkbox" className="mt-1" disabled={locked} checked={fw.includes(f.id)} onChange={() => { setSaved(false); setFw((x) => (x.includes(f.id) ? x.filter((y) => y !== f.id) : [...x, f.id])); }} />
                  {pick(f.name)}
                </span>
                {f.suggested && <Badge tone="ok">{tr("Gợi ý", "Suggested")}</Badge>}
              </span>
              <span className="text-[13px] text-muted">{pick(f.nature)}</span>
              {f.why && <span className="text-[14px]"><b>{tr("Vì sao:", "Why:")}</b> {pick(f.why)}</span>}
              <span className="text-[14px]"><b>{tr("Cần thêm:", "Needs:")}</b> {pick(f.data)}</span>
              <span className="text-[14px]"><b>{tr("Thời gian:", "Time:")}</b> {pick(f.time)}</span>
            </label>
          ))}
        </div>
        <p className="m-0 text-[12px] text-muted">{tr("Phạm vi và hiệu lực của từng khung cần đối chiếu văn bản gốc trước khi dùng thật. Điểm riêng của khung mở rộng sẽ có ở giai đoạn sau.", "Each framework's scope must be checked against the original texts. Framework-specific scoring comes in a later phase.")}</p>
      </Card>

      <section aria-label={tr("Tiêu chí tự nguyện", "Voluntary criteria")} className="flex flex-col gap-4">
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-white/95 px-5 py-4 backdrop-blur">
          <div className="flex flex-col gap-1">
            <span className="text-[18px] font-bold" aria-live="polite">{tr(`Đã chọn ${sel.length} / cần ${a.threshold}`, `Selected ${sel.length} / need ${a.threshold}`)}{exempt ? tr(" (được miễn ngưỡng)", " (exempt)") : ""}</span>
            {emptyGroups.length > 0 ? (
              <span className="text-[14px] font-semibold text-warn">⚠ {tr("Chưa có tiêu chí nào ở nhóm", "No criterion selected in")} {emptyGroups.map((g) => tr(...GROUP[g])).join(", ")}. {tr("Phải bao quát đủ ba nhóm E, S, G.", "All three groups E, S, G must be covered.")}</span>
            ) : sel.length < a.threshold && !exempt ? (
              <span className="text-[14px] text-muted">{tr("Nên chọn nhiều hơn ngưỡng một chút để có dư khi một tiêu chí không đạt.", "Pick a few more than the threshold in case one is not met.")}</span>
            ) : <span className="text-[14px] text-brand">✓ {tr("Đủ số lượng và đủ ba nhóm", "Enough criteria covering all three groups")}</span>}
          </div>
          <div className="flex gap-3">
            <Button variant="secondary" busy={busy} disabled={locked} onClick={() => save(false)}>{saved ? tr("Đã lưu", "Saved") : tr("Lưu", "Save")}</Button>
            <Button busy={busy} disabled={locked} onClick={() => save(true)}>{tr("Lưu và tải tài liệu", "Save and upload documents")}</Button>
          </div>
        </div>
        {err && <Notice tone="bad">{err}</Notice>}
        <div className="grid gap-4 lg:grid-cols-3">
          {(["E", "S", "G"] as const).map((g) => (
            <Card key={g} className="flex flex-col gap-2 !p-4">
              <h3 className="m-0 flex items-center justify-between text-[15px] font-semibold">
                <span>{tr(...GROUP[g])} ({g})</span>
                <span className="text-[13px] text-muted">{byGroup(g).filter((c: any) => sel.includes(c.id)).length} {tr("đã chọn", "selected")}</span>
              </h3>
              {byGroup(g).map((c: any) => (
                <label key={c.id} className={cx("flex cursor-pointer items-start gap-3 rounded-[10px] border p-3", sel.includes(c.id) ? "border-brand bg-brand-soft" : "border-line hover:border-brand", locked && "pointer-events-none")}>
                  <input type="checkbox" className="mt-1" disabled={locked} checked={sel.includes(c.id)} onChange={() => toggle(c.id)} />
                  <span className="flex flex-col gap-0.5">
                    <span className="text-[15px] font-semibold">{pick(c.title)}</span>
                    {pick(c.evidence) && <span className="text-[13px] text-muted">{tr("Tài liệu:", "Evidence:")} {pick(c.evidence)}</span>}
                  </span>
                </label>
              ))}
            </Card>
          ))}
        </div>
      </section>
    </>
  );
}
