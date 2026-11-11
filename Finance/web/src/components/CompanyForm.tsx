"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errorText, useI18n } from "@/lib/i18n";
import { Abbr, Button, Field, INDUSTRY, inputCls, Notice, SIZE } from "./ui";

const EMPTY = {
  name: "", tax_code: "", legal_type: "company", industry: "manufacturing", address: "", representative: "",
  employees: 0, revenue: 0, capital: 0, size_group: null as string | null, intl_standard: false,
  exports: false, export_markets: [] as string[], products: "", cbam_goods: false, logistics: false, members: [] as string[],
};

export function CompanyForm({ initial, onSaved, submitLabel }: { initial?: any; onSaved: (c: any) => void; submitLabel?: string }) {
  const { tr } = useI18n();
  const [f, setF] = useState<typeof EMPTY>({ ...EMPTY, ...(initial ?? {}) });
  const [override, setOverride] = useState<boolean>(!!initial && initial.size_group !== initial.suggested_size);
  const [preview, setPreview] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const set = (k: keyof typeof EMPTY, v: any) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    const t = setTimeout(() => {
      api("/company/size-preview", { json: { ...f, name: f.name || "x", tax_code: /^\d{10}(-\d{3})?$/.test(f.tax_code) ? f.tax_code : "0000000000", size_group: null } })
        .then(setPreview).catch(() => {});
    }, 300);
    return () => clearTimeout(t);
  }, [f]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr("");
    try {
      const c = await api("/company", { method: "PUT", json: { ...f, size_group: override ? f.size_group : null } });
      onSaved(c);
    } catch (e2) {
      setErr(errorText(e2, tr));
    } finally {
      setBusy(false);
    }
  }

  const effective = override && f.size_group ? f.size_group : preview?.size_group;
  const threshold = { household: 3, micro: 6, small: 6, medium: 12, large: 18 }[effective as string];

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <fieldset className="m-0 grid gap-4 rounded-[14px] border border-line bg-white p-6 md:grid-cols-2">
        <legend className="px-1 text-[16px] font-semibold">{tr("Thông tin pháp lý", "Legal information")}</legend>
        <Field label={tr("Tên doanh nghiệp", "Company name")}><input required minLength={2} value={f.name} onChange={(e) => set("name", e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Mã số thuế", "Tax code")} hint={tr("10 chữ số, hoặc 10 chữ số kèm -XXX cho chi nhánh", "10 digits, or 10 digits plus -XXX for a branch")}>
          <input required pattern="\d{10}(-\d{3})?" inputMode="numeric" value={f.tax_code} onChange={(e) => set("tax_code", e.target.value.trim())} className={inputCls} />
        </Field>
        <Field label={tr("Loại hình", "Legal type")}>
          <select value={f.legal_type} onChange={(e) => set("legal_type", e.target.value)} className={inputCls}>
            <option value="company">{tr("Doanh nghiệp", "Company")}</option>
            <option value="household">{tr("Hộ kinh doanh, cá nhân kinh doanh", "Household / individual business")}</option>
          </select>
        </Field>
        <Field label={tr("Ngành nghề chính", "Main industry")}>
          <select value={f.industry} onChange={(e) => set("industry", e.target.value)} className={inputCls}>
            {Object.entries(INDUSTRY).map(([k, [vi, en]]) => <option key={k} value={k}>{tr(vi, en)}</option>)}
          </select>
        </Field>
        <Field label={tr("Địa chỉ", "Address")}><input value={f.address} onChange={(e) => set("address", e.target.value)} className={inputCls} /></Field>
        <Field label={tr("Người đại diện theo pháp luật", "Legal representative")}><input value={f.representative} onChange={(e) => set("representative", e.target.value)} className={inputCls} /></Field>
      </fieldset>

      <fieldset className="m-0 grid gap-4 rounded-[14px] border border-line bg-white p-6 md:grid-cols-3">
        <legend className="px-1 text-[16px] font-semibold">{tr("Quy mô", "Size")}</legend>
        <Field label={tr("Số lao động", "Employees")}><input type="number" min={0} value={f.employees} onChange={(e) => set("employees", Number(e.target.value))} className={inputCls} /></Field>
        <Field label={tr("Doanh thu năm (tỷ đồng)", "Annual revenue (VND billion)")}><input type="number" min={0} step="0.1" value={f.revenue} onChange={(e) => set("revenue", Number(e.target.value))} className={inputCls} /></Field>
        <Field label={tr("Tổng nguồn vốn (tỷ đồng)", "Total capital (VND billion)")}><input type="number" min={0} step="0.1" value={f.capital} onChange={(e) => set("capital", Number(e.target.value))} className={inputCls} /></Field>
        <div className="md:col-span-3">
          <Notice tone="ok">
            {preview ? (
              <>
                {tr("Hệ thống đề xuất:", "Suggested:")} <b>{tr(...SIZE[preview.size_group])}</b>. {tr("Ngưỡng áp dụng:", "Threshold:")} <b>{threshold}</b> {tr("tiêu chí tự nguyện tối thiểu.", "voluntary criteria minimum.")}
              </>
            ) : tr("Nhập số liệu để hệ thống đề xuất nhóm quy mô.", "Enter figures to get a size suggestion.")}
            <label className="mt-2 flex items-center gap-2">
              <input type="checkbox" checked={override} onChange={(e) => { setOverride(e.target.checked); if (e.target.checked && !f.size_group) set("size_group", preview?.size_group ?? "small"); }} />
              {tr("Tôi muốn tự chọn nhóm quy mô", "I want to choose the size group myself")}
            </label>
            {override && (
              <select aria-label={tr("Nhóm quy mô", "Size group")} value={f.size_group ?? ""} onChange={(e) => set("size_group", e.target.value)} className={inputCls + " mt-2 max-w-xs"}>
                {Object.entries(SIZE).map(([k, [vi, en]]) => <option key={k} value={k}>{tr(vi, en)}</option>)}
              </select>
            )}
          </Notice>
        </div>
        <label className="flex items-start gap-2 text-[14px] md:col-span-3">
          <input type="checkbox" className="mt-1" checked={f.intl_standard} onChange={(e) => set("intl_standard", e.target.checked)} />
          <span>{tr("Doanh nghiệp đã áp dụng một chuẩn ESG quốc tế (được miễn ngưỡng tiêu chí tự nguyện tối thiểu; cần tải tài liệu chứng minh).", "We already apply an international ESG standard (exempt from the voluntary minimum; proof required).")}</span>
        </label>
      </fieldset>

      <fieldset className="m-0 grid gap-4 rounded-[14px] border border-line bg-white p-6 md:grid-cols-2">
        <legend className="px-1 text-[16px] font-semibold">{tr("Thị trường và vận tải", "Markets and transport")}</legend>
        <p className="m-0 text-[14px] text-muted md:col-span-2">{tr("Dùng để gợi ý khung mở rộng như CBAM, GLEC. Khung chưa bật không ảnh hưởng điểm.", "Used to suggest optional frameworks such as CBAM and GLEC. Frameworks you don't enable never affect the score.")}</p>
        <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={f.exports} onChange={(e) => set("exports", e.target.checked)} />{tr("Có xuất khẩu", "We export")}</label>
        <label className="flex items-center gap-2 text-[15px]"><input type="checkbox" checked={f.logistics} onChange={(e) => set("logistics", e.target.checked)} />{tr("Có hoạt động vận tải, kho bãi", "We run transport or warehousing")}</label>
        {f.exports && (
          <>
            <Field label={tr("Xuất sang (cách nhau bằng dấu phẩy)", "Export markets (comma separated)")} hint={tr("Ví dụ: EU, Nhật Bản, Hoa Kỳ", "e.g. EU, Japan, USA")}>
              <input value={f.export_markets.join(", ")} onChange={(e) => set("export_markets", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} className={inputCls} />
            </Field>
            <Field label={tr("Mặt hàng chính", "Main products")}><input value={f.products} onChange={(e) => set("products", e.target.value)} className={inputCls} /></Field>
            <label className="flex items-start gap-2 text-[14px] md:col-span-2">
              <input type="checkbox" className="mt-1" checked={f.cbam_goods} onChange={(e) => set("cbam_goods", e.target.checked)} />
              <span>{tr("Mặt hàng thuộc diện", "Goods are covered by")} <Abbr t="CBAM" title={tr("Cơ chế điều chỉnh biên giới carbon của EU", "EU Carbon Border Adjustment Mechanism")} /> {tr("(sắt thép, nhôm, xi măng, phân bón, điện, hydro)", "(iron and steel, aluminium, cement, fertilisers, electricity, hydrogen)")}</span>
            </label>
          </>
        )}
      </fieldset>

      <fieldset className="m-0 flex flex-col gap-3 rounded-[14px] border border-line bg-white p-6">
        <legend className="px-1 text-[16px] font-semibold">{tr("Thành viên", "Members")}</legend>
        <Field label={tr("Mời thêm thành viên bằng email (cách nhau bằng dấu phẩy)", "Invite members by email (comma separated)")} hint={tr("Người được mời đăng nhập bằng Google với đúng email này là thấy hồ sơ của doanh nghiệp.", "Invitees who sign in with Google using this email will see the company's dossiers.")}>
          <input value={f.members.join(", ")} onChange={(e) => set("members", e.target.value.split(",").map((s) => s.trim()).filter(Boolean))} className={inputCls} />
        </Field>
      </fieldset>

      {err && <Notice tone="bad">{err}</Notice>}
      <div className="flex justify-end">
        <Button type="submit" busy={busy} className="min-w-40">{submitLabel ?? tr("Lưu", "Save")}</Button>
      </div>
    </form>
  );
}
