"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useMemo, useState } from "react";
import { Shell } from "@/components/Shell";
import { Badge, Card, Icon, inputCls, Loading, Notice } from "@/components/ui";
import { useApi } from "@/lib/hooks";
import { useI18n } from "@/lib/i18n";

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/đ/g, "d");

export default function LegalPage() {
  const { tr } = useI18n();
  return (
    <Shell eyebrow={tr("Tham chiếu", "Reference")} title={tr("Tra cứu pháp lý", "Legal library")}
      sub={tr("Văn bản và tiêu chuẩn mà đặc tả GLP v1.1 dẫn chiếu, nhóm theo chủ đề, kèm gate pháp lý liên quan và các điểm còn chưa xác minh.", "Regulations and standards referenced by the GLP v1.1 specification, grouped by topic, with related legal gates and points not yet verified.")}>
      <Inner />
    </Shell>
  );
}

function Inner() {
  const { tr, lang } = useI18n();
  const { data } = useApi<any[]>("/legal");
  const [q, setQ] = useState("");
  const list = useMemo(() => (data ?? []).filter((x) => !q.trim() || fold(q).split(/\s+/).every((t) => fold(`${x.code} ${x.title} ${x.summary} ${x.group}`).includes(t))), [data, q]);
  if (!data) return <Loading />;
  const groups = [...new Set(list.map((x) => x.group))];
  return (
    <>
      <Notice tone="warn">{tr("Đây là rà soát cấp sản phẩm theo đặc tả, không phải ý kiến pháp lý. Luật sư cần đối chiếu số điều với văn bản gốc trên Công báo trước khi dùng làm căn cứ.", "This is a product-level review based on the specification, not legal advice. Counsel must check article numbers against the official gazette before relying on them.")}
        {lang === "en" && <span className="block">The documents are Vietnamese regulations, so titles and summaries are in Vietnamese.</span>}</Notice>
      <label className="relative block">
        <span className="sr-only">{tr("Tìm", "Search")}</span>
        <Icon name="search" size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} className={`${inputCls} pl-10`} placeholder={tr("Tìm, có dấu hoặc không: hệ số, dữ liệu cá nhân, QĐ 46, GPS…", "Search (Vietnamese keywords, with or without accents): hệ số, QĐ 46, GPS…")} />
      </label>
      {groups.map((g) => (
        <section key={g} className="flex flex-col gap-3">
          <h2 className="m-0 text-[18px] font-bold">{g}</h2>
          {list.filter((x) => x.group === g).map((x) => (
            <Card key={x.code} className="flex flex-col gap-1.5 !p-4">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-[15.5px]">{x.title}</b>
                {x.gate && <Badge tone="info">Gate {x.gate}</Badge>}
                {x.unverified && <Badge tone="warn">{tr("Chưa xác minh", "Not verified")}</Badge>}
              </div>
              <p className="m-0 text-[14px] leading-relaxed">{x.summary}</p>
              {x.unverified && <p className="m-0 text-[13px] text-warn">{x.unverified}</p>}
              {x.url && <a href={x.url} target="_blank" rel="noreferrer" className="text-[13.5px] font-semibold">{tr("Mở nguồn", "Open source")}</a>}
            </Card>
          ))}
        </section>
      ))}
      {list.length === 0 && <Notice>{tr("Không có văn bản nào khớp.", "No matching documents.")}</Notice>}
    </>
  );
}
