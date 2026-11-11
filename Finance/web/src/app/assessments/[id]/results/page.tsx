"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { AssessmentSteps } from "@/components/AssessmentSteps";
import { Badge, Button, Card, ErrorNote, GainChip, GROUP, Icon, LevelBadge, LinkButton, Loading, Notice, PageHeader, Progress, StatusBadge } from "@/components/ui";
import { api, apiBlob, openBlob } from "@/lib/api";
import { isBusy, useApi } from "@/lib/hooks";
import { errorText, fmtDateTime, money, useI18n } from "@/lib/i18n";

export default function ResultsPage() {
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
  const { data: a, error } = useApi<any>(`/assessments/${id}`, isBusy);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");

  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!a) return <Loading />;
  const crit = Object.fromEntries(a.criteria.map((c: any) => [c.id, c]));
  const s = a.summary;
  const fee = a.fees.deep_check;

  async function deepCheck() {
    setBusy("deep");
    setErr("");
    try {
      const o = await api(`/assessments/${id}/deep-check`, { method: "POST" });
      router.push(`/payments/${o.code}`);
    } catch (e) {
      setErr(errorText(e, tr));
      setBusy("");
    }
  }
  async function pdf() {
    setBusy("pdf");
    try {
      openBlob(await apiBlob(`/assessments/${id}/report.pdf`));
    } catch (e) {
      setErr(errorText(e, tr));
    } finally {
      setBusy("");
    }
  }

  const header = <PageHeader title={tr("Kết quả", "Results")} sub={`${a.period} · ${a.company.name} · ${a.version}`}
    actions={s ? (<>
      <Button variant="secondary" busy={busy === "pdf"} onClick={pdf}>{tr("Tải báo cáo PDF", "Download PDF report")}</Button>
      <LinkButton href={`/assessments/${id}/codes`}>{tr("Phát hành mã hồ sơ", "Issue dossier code")}</LinkButton>
    </>) : undefined} />;

  if (isBusy(a)) return (<>{header}<Notice>{tr("Hệ thống đang xử lý.", "Processing.")} <Link href={`/assessments/${id}/processing`} className="font-semibold">{tr("Xem tiến độ", "See progress")}</Link></Notice></>);

  const deepOffer = (
    <Card className="flex flex-wrap items-center justify-between gap-5 border-brand !bg-brand-soft">
      <div className="flex max-w-2xl flex-col gap-2">
        <h2 className="m-0 text-[18px] font-bold">{s ? tr("Chạy lại kiểm tra chuyên sâu", "Run the deep check again") : tr("Kiểm tra chuyên sâu: AI đọc và chấm hồ sơ", "Deep check: AI reads and scores your dossier")}</h2>
        <p className="m-0 text-[14px] leading-relaxed">{tr("Bạn nhận thêm: điểm 0–100 và điểm E, S, G; kết luận đủ hay chưa đủ điều kiện; lý do, bằng chứng có số trang cho từng tiêu chí; việc nên làm trước và số điểm tăng nếu khắc phục; báo cáo PDF; mức “Đã đối chiếu tự động”.", "You also get: a 0–100 score with E, S, G; an eligibility conclusion; reasons and page-cited evidence per criterion; what to fix first and points gained; a PDF report; the “Automatically cross-checked” level.")}</p>
        <p className="m-0 text-[13px] font-semibold text-warn">{tr("Phí tính theo từng lần chạy. Hãy bổ sung hết tài liệu trước khi chạy.", "Charged per run. Add all your documents before running.")}</p>
      </div>
      <div className="flex flex-col items-end gap-2">
        <span className="text-[24px] font-bold">{money(fee)}</span>
        {a.pending_deep_order ? <LinkButton href={`/payments/${a.pending_deep_order.code}`}>{tr("Tiếp tục thanh toán", "Continue to payment")}</LinkButton>
          : <Button busy={busy === "deep"} disabled={a.locked.length > 0} onClick={deepCheck}>{tr("Chạy kiểm tra chuyên sâu", "Run deep check")}</Button>}
      </div>
    </Card>
  );

  if (!s) {
    const b = a.basic_result;
    return (
      <>
        {header}
        <AssessmentSteps id={a.id} current={4} />
        {!b ? <Notice title={tr("Chưa có kết quả", "No result yet")}>{tr("Tải tài liệu rồi bấm “Bắt đầu kiểm tra”.", "Upload documents and click “Start check”.")} <Link href={`/assessments/${id}/upload`} className="font-semibold">{tr("Tới trang tải tài liệu", "Go to documents")}</Link></Notice> : (
          <>
            <Card className="flex flex-wrap items-center gap-6">
              <div className="flex flex-col">
                <span className="text-[13px] text-muted">{tr("Kiểm tra cơ bản, miễn phí", "Basic check, free")} · {fmtDateTime(b.at)}</span>
                <span className="text-[26px] font-bold">{tr(`${b.enough} đủ · ${b.missing} thiếu tài liệu`, `${b.enough} with documents · ${b.missing} missing`)}</span>
              </div>
              <LevelBadge level="self" />
              <p className="m-0 flex-[1_1_320px] text-[14px] text-muted">{tr("Kiểm tra cơ bản chỉ biết có tài liệu hay chưa, chưa biết tài liệu đúng hay không, nên chưa có điểm, lý do hay gợi ý và không nâng mức xác thực.", "The basic check only knows whether documents exist, not whether they are right, so there is no score, reason or suggestion, and the verification level does not change.")}</p>
            </Card>
            {b.infected?.length > 0 && <Notice tone="bad">{tr("Tệp bị chặn do nghi nhiễm mã độc:", "Blocked as possible malware:")} {b.infected.join(", ")}</Notice>}
            {err && <Notice tone="bad">{err}</Notice>}
            {deepOffer}
            <Card className="flex flex-col">
              <h2 className="m-0 mb-2 text-[18px] font-semibold">{tr("Từng tiêu chí", "Each criterion")}</h2>
              {a.in_scope.map((cid: number) => {
                const c = crit[cid];
                const v = b.items[cid] ?? "missing";
                return (
                  <div key={cid} className="flex flex-wrap items-center justify-between gap-3 border-t border-line py-3">
                    <span className="flex flex-col"><span className="font-semibold">{pick(c.title)}</span><span className="text-[13px] text-muted">{c.grp} · {c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</span></span>
                    <span className="flex items-center gap-3">
                      {v === "enough" ? <Badge tone="ok" icon="check">{tr("Đủ", "Enough")}</Badge> : v === "na" ? <StatusBadge status="na" /> : <Badge tone="warn" icon="alert">{tr("Thiếu", "Missing")}</Badge>}
                      {v === "missing" && <LinkButton variant="secondary" href={`/assessments/${id}/upload`} className="!min-h-10">{tr("Bổ sung", "Add")}</LinkButton>}
                    </span>
                  </div>
                );
              })}
            </Card>
          </>
        )}
      </>
    );
  }

  const res = a.results;
  const gaps = a.suggestions.first;
  const allGaps = Object.entries(s.gains as Record<string, number>).map(([cid, gain]) => ({ cid: Number(cid), gain })).sort((x, y) => (crit[x.cid].kind === crit[y.cid].kind ? y.gain - x.gain : crit[x.cid].kind === "mandatory" ? -1 : 1));
  const basicNewer = a.basic_result && a.deep && a.basic_result.at > a.deep.at;
  const verdictTone = s.eligible ? "bg-brand-soft border-[#b9d7c2]" : "bg-bad-soft border-bad-line";

  return (
    <>
      {header}
      <AssessmentSteps id={a.id} current={4} />
      <section aria-label={tr("Kết luận", "Conclusion")} className={`flex flex-wrap items-center gap-6 rounded-[14px] border p-6 ${verdictTone}`}>
        <div className="flex size-28 shrink-0 flex-col items-center justify-center rounded-full border-[6px] border-white bg-white/70">
          <span className="text-[34px] font-bold leading-none">{s.score}</span>
          <span className="text-[12px] text-muted">/ 100</span>
        </div>
        <div className="flex flex-[1_1_320px] flex-col gap-2">
          <h2 className={`m-0 flex items-center gap-2 text-[22px] font-bold ${s.eligible ? "text-brand" : "text-bad"}`}>
            <Icon name={s.eligible ? "check" : "x"} size={22} />{s.eligible ? tr("Đủ điều kiện theo khung ESG", "Eligible under the ESG framework") : tr("Chưa đủ điều kiện theo khung ESG", "Not yet eligible under the ESG framework")}
          </h2>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[15px]">
            <li>{s.conditions.mandatory_all_pass ? "✓" : "✗"} {tr(`Tiêu chí bắt buộc đạt ${s.mandatory.pass}/${s.mandatory.total}`, `Mandatory criteria met ${s.mandatory.pass}/${s.mandatory.total}`)}</li>
            <li>{s.conditions.voluntary_threshold ? "✓" : "✗"} {s.voluntary.exempt ? tr("Được miễn ngưỡng tự nguyện (đã áp dụng chuẩn quốc tế)", "Exempt from the voluntary minimum") : tr(`Tiêu chí tự nguyện đạt ${s.voluntary.pass}/${s.voluntary.threshold}`, `Voluntary criteria met ${s.voluntary.pass}/${s.voluntary.threshold}`)}</li>
            <li>{s.conditions.groups_covered ? "✓" : "✗"} {s.conditions.groups_covered ? tr("Tiêu chí tự nguyện bao quát đủ E, S, G", "Voluntary criteria cover E, S and G") : tr(`Thiếu nhóm ${s.missing_groups.join(", ")}`, `Missing group ${s.missing_groups.join(", ")}`)}</li>
          </ul>
        </div>
        <div className="flex flex-col items-start gap-2">
          <LevelBadge level={s.level} />
          <Badge tone="info">{tr("Đánh giá tự động", "Automated assessment")}</Badge>
          <span className="text-[12px] text-muted">{tr("Lần chạy", "Run")} {a.deep.runs} · {fmtDateTime(a.deep.at)}</span>
        </div>
        <p className="m-0 w-full text-[13px] text-muted">{tr("Điểm cao không bù được tiêu chí bắt buộc. Điểm và kết luận là đánh giá tự động, không thay quyết định cho vay của ngân hàng.", "A high score never offsets a mandatory criterion. Scores are automated and do not replace the bank's lending decision.")}</p>
      </section>
      {basicNewer && <Notice tone="warn">{tr("Bạn đã bổ sung tài liệu sau lần chấm gần nhất. Điểm dưới đây chưa tính các tài liệu mới; chạy lại kiểm tra chuyên sâu để cập nhật.", "You added documents after the last scoring. The score below doesn't include them yet; run the deep check again to update.")}</Notice>}
      {err && <Notice tone="bad">{err}</Notice>}

      <section aria-label={tr("Điểm thành phần", "Group scores")} className="grid gap-4 md:grid-cols-3">
        {(["E", "S", "G"] as const).map((g) => (
          <Card key={g} className="flex flex-col gap-2 !p-5">
            <span className="text-[13px] text-muted">{tr(...GROUP[g])} ({g})</span>
            <span className="text-[26px] font-bold">{s.groups[g].score}<span className="text-[14px] font-normal text-muted"> · {s.groups[g].pass}/{s.groups[g].total} {tr("đạt", "met")}</span></span>
            <Progress value={s.groups[g].score} label={tr(...GROUP[g])} />
          </Card>
        ))}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-[1.5fr_1fr]">
        <Card aria-label={tr("Chưa đủ những gì", "What is missing")} className="flex flex-col">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="m-0 text-[18px] font-semibold">{tr("Chưa đủ những gì", "What is missing")}</h2>
            <span className="text-[14px] text-muted">{tr("Tiêu chí bắt buộc xếp trước", "Mandatory criteria first")}</span>
          </div>
          {allGaps.length === 0 && <p className="m-0 py-3 text-[15px] text-muted">{tr("Không còn thiếu sót trong phạm vi đã chọn.", "No gaps within the selected scope.")}</p>}
          {allGaps.map(({ cid, gain }) => {
            const c = crit[cid];
            const r = res[cid];
            return (
              <article key={cid} className="flex flex-wrap items-center gap-4 border-t border-line py-4">
                <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-[16px] font-semibold"><Link href={`/assessments/${id}/criteria/${cid}`} className="text-ink">{pick(c.title)}</Link></h3>
                    <span className="rounded-md bg-page px-2 py-0.5 text-[12px] font-semibold text-muted">{c.grp} · {c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</span>
                    <GainChip gain={gain} />
                  </div>
                  <p className="m-0 text-[14px] leading-relaxed text-muted">{r ? pick(r.reason) : tr("Chưa có tài liệu.", "No documents yet.")}</p>
                </div>
                <StatusBadge status={r?.status ?? "missing"} />
                <LinkButton variant="secondary" href={`/assessments/${id}/criteria/${cid}`} className="!min-h-10">{tr("Bổ sung", "Fix")}</LinkButton>
              </article>
            );
          })}
          {a.suggestions.voluntary_needed > 0 && <p className="m-0 mt-2 text-[14px] text-muted">{tr(`Cần thêm ${a.suggestions.voluntary_needed} tiêu chí tự nguyện đạt để đủ ngưỡng ${s.voluntary.threshold}.`, `${a.suggestions.voluntary_needed} more voluntary criteria must be met to reach ${s.voluntary.threshold}.`)} <Link href={`/assessments/${id}/criteria`} className="font-semibold">{tr("Chọn tiêu chí", "Choose criteria")}</Link></p>}
        </Card>

        <Card aria-label={tr("Gợi ý hướng đi", "Next steps")} className="flex flex-col gap-4">
          <h2 className="m-0 text-[18px] font-semibold">{tr("Gợi ý hướng đi", "Next steps")}</h2>
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-[14px] font-semibold uppercase text-muted">1. {tr("Việc nên làm trước", "Do first")}</h3>
            {gaps.length === 0 ? <p className="m-0 text-[14px] text-muted">{tr("Không có.", "None.")}</p> : (
              <ol className="m-0 flex flex-col gap-1.5 pl-5 text-[14px]">
                {gaps.map((g: any) => <li key={g.criterion_id}><Link href={`/assessments/${id}/criteria/${g.criterion_id}`}>{pick(crit[g.criterion_id].title)}</Link> <GainChip gain={g.gain} /></li>)}
              </ol>
            )}
          </div>
          {a.suggestions.easy_voluntary.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="m-0 text-[14px] font-semibold uppercase text-muted">2. {tr("Tiêu chí tự nguyện dễ đạt thêm", "Easy voluntary criteria to add")}</h3>
              <ul className="m-0 flex flex-col gap-1.5 pl-5 text-[14px]">
                {a.suggestions.easy_voluntary.map((cid: number) => <li key={cid}>{pick(crit[cid].title)} <span className="text-muted">({crit[cid].grp})</span></li>)}
              </ul>
              <Link href={`/assessments/${id}/criteria`} className="text-[14px] font-semibold">{tr("Thêm vào bộ tiêu chí", "Add to the selection")}</Link>
            </div>
          )}
          <div className="flex flex-col gap-2">
            <h3 className="m-0 text-[14px] font-semibold uppercase text-muted">3. {tr("Khung mở rộng và tín dụng xanh", "Optional frameworks and green credit")}</h3>
            {a.suggestions.frameworks.length > 0 && (
              <p className="m-0 text-[14px]">{tr("Khung nên cân nhắc:", "Consider:")} {a.suggestions.frameworks.map((f: string) => pick(a.framework_options.find((o: any) => o.id === f)?.name)).join("; ")}. <Link href={`/assessments/${id}/criteria`} className="font-semibold">{tr("Bật khung", "Enable")}</Link></p>
            )}
            <p className="m-0 text-[14px]">{tr(`${a.suggestions.banks} gói tín dụng xanh có vẻ phù hợp với ngành và quy mô của bạn.`, `${a.suggestions.banks} green credit products look relevant to your industry and size.`)} <Link href="/banks" className="font-semibold">{tr("Xem danh bạ ngân hàng", "Open bank directory")}</Link></p>
          </div>
          <hr className="m-0 border-0 border-t border-line" />
          <div className="flex flex-wrap gap-3">
            <LinkButton href={`/assessments/${id}/booking`}>{tr("Đặt lịch thẩm tra", "Book verification")}</LinkButton>
            <LinkButton variant="secondary" href={`/assessments/${id}/codes`}>{tr("Phát hành mã hồ sơ", "Issue dossier code")}</LinkButton>
          </div>
        </Card>
      </div>

      <Card className="flex flex-col">
        <h2 className="m-0 mb-2 text-[18px] font-semibold">{tr("Tất cả tiêu chí", "All criteria")}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
            <thead><tr className="text-[13px] text-muted"><th className="py-2 font-semibold">{tr("Tiêu chí", "Criterion")}</th><th className="font-semibold">{tr("Loại", "Type")}</th><th className="font-semibold">{tr("Trạng thái", "Status")}</th><th className="font-semibold">{tr("Mức xác thực", "Level")}</th><th className="font-semibold">{tr("Độ tin cậy", "Confidence")}</th></tr></thead>
            <tbody>
              {a.in_scope.map((cid: number) => {
                const r = res[cid];
                return (
                  <tr key={cid} className="border-t border-line">
                    <td className="py-2.5 pr-2"><Link href={`/assessments/${id}/criteria/${cid}`} className="font-semibold">{pick(crit[cid].title)}</Link></td>
                    <td className="pr-2 text-muted">{crit[cid].grp} · {crit[cid].kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</td>
                    <td className="pr-2"><StatusBadge status={r?.status ?? "missing"} /></td>
                    <td className="pr-2">{r ? <LevelBadge level={r.level} /> : "—"}</td>
                    <td className="text-muted">{r ? `${Math.round(r.confidence * 100)}%` : "—"} {r?.source === "ai" && <span className="text-[12px]">· {tr("Đề xuất tự động", "Automated")}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
      {deepOffer}
    </>
  );
}
