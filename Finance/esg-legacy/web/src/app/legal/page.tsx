"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { SimpleShell } from "@/components/SimpleShell";
import { Badge, Card, cx, Empty, ErrorNote, GROUP, Icon, inputCls, Loading, Notice } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { errorText, fmtDate, useI18n } from "@/lib/i18n";

/** Chuẩn hoá từng ký tự để vị trí trong chuỗi đã chuẩn hoá trùng với chuỗi gốc (dùng để tô sáng).
 *  Gõ không dấu thì tìm không phân biệt dấu; gõ có dấu thì phân biệt dấu ("bảo" không khớp "báo"). */
function norm(s: string, fold: boolean): string {
  let out = "";
  for (const ch of s) {
    const n = fold ? ch.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/đ/g, "d") : ch.toLowerCase();
    out += n.length === ch.length ? n : ch.toLowerCase();
  }
  return out;
}

type Query = { words: string[]; phrase: string; fold: boolean };

function terms(q: string): Query {
  const lower = q.trim().toLowerCase().replace(/\s+/g, " ");
  const fold = norm(lower, true) === lower; // không có dấu
  const phrase = norm(lower, fold);
  return { words: phrase.split(" ").filter((t) => t.length > 1), phrase, fold };
}

const isWord = (c: string | undefined) => !!c && /[\p{L}\p{N}]/u.test(c);

/** Vị trí khớp nguyên từ: "xa" không khớp giữa chữ "xây". */
function find(f: string, t: string): number[] {
  const out: number[] = [];
  for (let i = f.indexOf(t); i !== -1; i = f.indexOf(t, i + 1)) {
    if (!isWord(f[i - 1]) && !isWord(f[i + t.length])) out.push(i);
  }
  return out;
}

const matches = (text: string, q: Query) => {
  const f = norm(text, q.fold);
  return q.words.every((t) => find(f, t).length > 0);
};

function Highlight({ text, ts }: { text: string; ts: Query }) {
  if (!ts.words.length) return <>{text}</>;
  const f = norm(text, ts.fold);
  const marks = new Array(text.length).fill(false);
  // Có nguyên cụm thì chỉ tô cụm; không thì tô từng từ.
  const whole = ts.words.length > 1 ? find(f, ts.phrase) : [];
  const list = whole.length ? [ts.phrase] : ts.words;
  for (const t of list) for (const i of find(f, t)) marks.fill(true, i, i + t.length);
  const parts: React.ReactNode[] = [];
  let i = 0;
  while (i < text.length) {
    let j = i;
    while (j < text.length && marks[j] === marks[i]) j++;
    parts.push(marks[i] ? <mark key={i} className="rounded bg-warn-soft px-0.5 text-ink">{text.slice(i, j)}</mark> : text.slice(i, j));
    i = j;
  }
  return <>{parts}</>;
}

const GROUPS: Record<string, [string, string]> = {
  all: ["Tất cả", "All"],
  domestic: ["Văn bản trong nước", "Vietnamese law"],
  international: ["Khung quốc tế", "International frameworks"],
};

export default function LegalPage() {
  return (
    <SimpleShell>
      <Inner />
    </SimpleShell>
  );
}

function Inner() {
  const { tr, pick } = useI18n();
  const { data, error } = useApi<any>("/legal");
  const [q, setQ] = useState("");
  const [grp, setGrp] = useState("all");
  const [tab, setTab] = useState<"docs" | "criteria">("docs");
  const ts = useMemo(() => terms(q), [q]);

  const docs = useMemo(() => {
    if (!data) return [];
    return data.docs
      .filter((d: any) => grp === "all" || d.grp === grp)
      .map((d: any) => {
        if (!ts.words.length) return { ...d, hits: d.chunks };
        const inTitle = matches(d.title, ts);
        return { ...d, hits: d.chunks.filter((c: any) => inTitle || matches(`${c.ref} ${c.text}`, ts)) };
      })
      .filter((d: any) => d.hits.length > 0);
  }, [data, grp, ts]);

  const criteria = useMemo(() => {
    if (!data) return [];
    return data.criteria.filter((c: any) => !ts.words.length || matches(`${c.code} ${pick(c.title)} ${pick(c.evidence)} ${c.legal_basis}`, ts));
  }, [data, ts, pick]);

  if (error) return <ErrorNote error={errorText(error, tr)} />;
  if (!data) return <Loading />;

  return (
    <>
      <header className="flex max-w-3xl flex-col gap-2">
        <h1 className="m-0 text-[28px] font-bold leading-tight">{tr("Tra cứu pháp lý", "Legal library")}</h1>
        <p className="m-0 text-[15px] leading-relaxed text-muted">
          {tr("Các văn bản pháp luật và khung tham chiếu mà bộ tiêu chí ESG dựa vào, tóm tắt theo từng mục, kèm tiêu chí liên quan. Trợ lý ESG trả lời dựa trên chính kho này.",
            "The laws and frameworks behind the ESG criteria, summarised by section with related criteria. The ESG assistant answers from this same library.")}
        </p>
      </header>
      <Notice tone="warn">{tr("Đây là bản tóm tắt để tra cứu nhanh, chưa phải văn bản gốc. Hãy đối chiếu Công báo hoặc Cơ sở dữ liệu quốc gia về văn bản pháp luật trước khi dùng làm căn cứ.",
        "These are summaries for quick reference, not official texts. Check the Official Gazette or the national legal database before relying on them.")}</Notice>

      <div className="flex flex-col gap-3">
        <label className="relative block">
          <span className="sr-only">{tr("Tìm trong văn bản", "Search")}</span>
          <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={cx(inputCls, "pl-10")}
            placeholder={tr("Tìm theo từ khoá, có dấu hoặc không: giấy phép môi trường, bảo hiểm xã hội, M-S4…", "Search: environmental permit, social insurance, M-S4…")} />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <div role="tablist" className="inline-flex rounded-full border border-line bg-white p-0.5 text-[14px] font-semibold">
            {([["docs", tr(`Văn bản (${docs.length})`, `Documents (${docs.length})`)], ["criteria", tr(`Tiêu chí và căn cứ (${criteria.length})`, `Criteria and basis (${criteria.length})`)]] as const).map(([k, label]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx("rounded-full px-4 py-1.5", tab === k ? "bg-brand text-white" : "text-ink")}>{label}</button>
            ))}
          </div>
          {tab === "docs" && Object.entries(GROUPS).map(([k, [vi, en]]) => (
            <button key={k} aria-pressed={grp === k} onClick={() => setGrp(k)}
              className={cx("rounded-full border px-3 py-1.5 text-[13px]", grp === k ? "border-brand bg-brand-soft font-semibold text-brand" : "border-line bg-white")}>{tr(vi, en)}</button>
          ))}
        </div>
      </div>

      {tab === "docs" ? (
        docs.length === 0 ? <Empty>{tr("Không có văn bản nào khớp từ khoá.", "No document matches.")}</Empty> : (
          <div className="flex flex-col gap-4">
            {docs.map((d: any) => (
              <Card key={d.id} className="!p-0">
                <details open={ts.words.length > 0 || undefined} className="group">
                  <summary className="flex cursor-pointer list-none flex-wrap items-start justify-between gap-3 p-5">
                    <span className="flex min-w-0 flex-col gap-1">
                      <span className="text-[17px] font-bold"><Highlight text={d.title} ts={ts} /></span>
                      <span className="text-[13px] text-muted">
                        {d.issuer}{d.effective ? ` · ${tr("hiệu lực từ", "effective")} ${fmtDate(d.effective)}` : ""} · {tr(`${d.hits.length} mục`, `${d.hits.length} section(s)`)}
                      </span>
                    </span>
                    <span className="flex items-center gap-2">
                      <Badge tone={d.grp === "domestic" ? "ok" : "info"}>{tr(...((GROUPS[d.grp] ?? [d.grp, d.grp]) as [string, string]))}</Badge>
                      <span aria-hidden className="text-muted transition-transform group-open:rotate-180">▾</span>
                    </span>
                  </summary>
                  <div className="flex flex-col gap-3 border-t border-line px-5 py-4">
                    {d.hits.map((c: any, i: number) => (
                      <div key={i} className="flex flex-col gap-1">
                        {c.ref && <h3 className="m-0 text-[15px] font-semibold"><Highlight text={c.ref} ts={ts} /></h3>}
                        <p className="m-0 text-[14px] leading-relaxed"><Highlight text={c.text} ts={ts} /></p>
                      </div>
                    ))}
                    {d.url && <a href={d.url} target="_blank" rel="noreferrer" className="text-[14px] font-semibold">{tr("Xem văn bản gốc", "Open the official text")}</a>}
                  </div>
                </details>
              </Card>
            ))}
          </div>
        )
      ) : criteria.length === 0 ? <Empty>{tr("Không có tiêu chí nào khớp từ khoá.", "No criterion matches.")}</Empty> : (
        <Card className="overflow-x-auto !p-0">
          <table className="w-full min-w-[720px] border-collapse text-left text-[14px]">
            <thead className="bg-page text-[13px] text-muted">
              <tr>
                <th className="px-4 py-3 font-semibold">{tr("Mã", "Code")}</th>
                <th className="px-4 py-3 font-semibold">{tr("Tiêu chí", "Criterion")}</th>
                <th className="px-4 py-3 font-semibold">{tr("Tài liệu chấp nhận", "Accepted evidence")}</th>
                <th className="px-4 py-3 font-semibold">{tr("Căn cứ", "Legal basis")}</th>
              </tr>
            </thead>
            <tbody>
              {criteria.map((c: any) => (
                <tr key={c.code} className="border-t border-line align-top">
                  <td className="whitespace-nowrap px-4 py-3 font-semibold"><Highlight text={c.code} ts={ts} /></td>
                  <td className="px-4 py-3">
                    <span className="block font-semibold"><Highlight text={pick(c.title)} ts={ts} /></span>
                    <span className="text-[13px] text-muted">{tr(...GROUP[c.grp])} · {c.kind === "mandatory" ? tr("Bắt buộc", "Mandatory") : tr("Tự nguyện", "Voluntary")}</span>
                  </td>
                  <td className="px-4 py-3"><Highlight text={pick(c.evidence)} ts={ts} /></td>
                  <td className="px-4 py-3 text-muted">{c.legal_basis ? <Highlight text={c.legal_basis} ts={ts} /> : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.version && <p className="m-0 border-t border-line px-4 py-3 text-[13px] text-muted">{data.version}</p>}
        </Card>
      )}
    </>
  );
}
