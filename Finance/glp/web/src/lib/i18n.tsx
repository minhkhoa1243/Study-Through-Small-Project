"use client";
/* eslint-disable @typescript-eslint/no-explicit-any */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

export type Lang = "vi" | "en";
type Ctx = { lang: Lang; setLang: (l: Lang) => void; tr: (vi: string, en: string) => string; pick: (o: any) => string };
const I18n = createContext<Ctx>({ lang: "vi", setLang: () => {}, tr: (vi) => vi, pick: (o) => o?.vi ?? "" });

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>("vi");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("lang");
      if (saved === "en" || saved === "vi") setLangState(saved);
    } catch {}
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem("lang", l);
    } catch {}
  }, []);
  const value = useMemo<Ctx>(
    () => ({
      lang,
      setLang,
      tr: (vi, en) => (lang === "vi" ? vi : en),
      pick: (o) => (o && typeof o === "object" ? o[lang] || o.vi || o.en || "" : o ?? ""),
    }),
    [lang, setLang],
  );
  return <I18n.Provider value={value}>{children}</I18n.Provider>;
}

export const useI18n = () => useContext(I18n);

export const money = (n: number) => `${Math.round(n).toLocaleString("vi-VN")} đ`;
const asDate = (iso: string) => new Date(iso.length > 10 && !/[zZ]|[+-]\d\d:\d\d$/.test(iso) ? iso + "Z" : iso);
export const fmtDate = (iso?: string | null) => (iso ? asDate(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—");
export const fmtDateTime = (iso?: string | null) =>
  iso ? asDate(iso).toLocaleString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const fmtSize = (b: number) => (b >= 1 << 20 ? `${(b / (1 << 20)).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/** Mã lỗi của API → câu cho người dùng. */
export function errorText(e: any, tr: Ctx["tr"]): string {
  const d = e?.detail;
  const map: Record<string, [string, string]> = {
    network: ["Mất kết nối mạng. Hãy thử lại.", "Network error. Please try again."],
    not_authenticated: ["Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.", "Your session has expired. Please sign in again."],
    forbidden: ["Tài khoản của bạn không có quyền làm việc này.", "Your account is not allowed to do this."],
    not_found: ["Không tìm thấy dữ liệu.", "Not found."],
    locked_for_verification: ["Phần hồ sơ này đang được thẩm tra nên bị khoá sửa.", "This part of the dossier is locked while under verification."],
    already_running: ["Hệ thống đang xử lý đợt này. Hãy chờ xong.", "This assessment is already being processed."],
    no_verifier_available: ["Chưa có chuyên viên còn lịch rảnh trong khoảng thời gian này. Hãy chọn ngày khác.", "No verifier is available in this period. Try another date."],
    nothing_to_verify: ["Không còn mục nào trong phạm vi đã chọn cần thẩm tra.", "Nothing in the chosen scope needs verification."],
    booking_exists: ["Đợt này đã có lịch thẩm tra.", "This assessment already has a booking."],
    cannot_cancel: ["Lịch đang ở trạng thái không huỷ được.", "This booking can no longer be cancelled."],
    check_required: ["Hãy chạy kiểm tra cơ bản trước khi phát hành mã.", "Run the basic check before issuing a code."],
    busy: ["Hồ sơ đang được xử lý hoặc chờ thanh toán.", "The dossier is being processed or awaiting payment."],
    invalid_code: ["Mã hoặc email không đúng. Hãy kiểm tra lại mã và dùng đúng email mà doanh nghiệp đã chỉ định.", "Wrong code or email. Check the code and use the email the company named as recipient."],
    invalid_otp: ["Mã xác thực không đúng.", "Wrong verification code."],
    otp_expired: ["Mã xác thực đã hết hạn hoặc nhập sai quá nhiều lần. Hãy gửi lại mã.", "The verification code expired or had too many attempts. Send a new one."],
    verification_required: ["Phiên xem đã hết hạn. Hãy xác thực lại bằng email.", "Your viewing session expired. Verify by email again."],
    reissue_required: ["Mã này được phát hành theo cách cũ, chưa gắn người nhận, nên không mở được nữa. Hãy đề nghị doanh nghiệp phát hành mã mới.", "This code was issued before recipients were required and no longer opens. Ask the company for a new code."],
    contractor_agreement_required: ["Bạn cần đồng ý hợp đồng cộng tác viên thẩm tra.", "You need to accept the verifier contractor agreement."],
    contractor_agreement_missing: ["Chuyên viên này chưa đồng ý hợp đồng cộng tác nên chưa duyệt được.", "This verifier has not accepted the contractor agreement, so they cannot be approved yet."],
    revoked: ["Mã này đã bị doanh nghiệp thu hồi.", "This code has been revoked by the company."],
    expired: ["Mã này đã hết hạn hiệu lực.", "This code has expired."],
    too_many_attempts: ["Bạn nhập sai quá nhiều lần. Hãy thử lại sau 15 phút.", "Too many wrong attempts. Try again in 15 minutes."],
    reason_required: ["Hãy ghi lý do (ít nhất 5 ký tự).", "Please give a reason (at least 5 characters)."],
    items_not_reviewed: ["Còn mục chưa có kết quả.", "Some items have not been reviewed."],
    supplement_pending: ["Còn mục đang yêu cầu bổ sung. Hãy trả hồ sơ về cho doanh nghiệp, hoặc đổi kết quả mục đó.", "Some items still request supplements. Return the dossier, or change those verdicts."],
    commitment_required: ["Bạn phải xác nhận bản cam kết trước khi ký.", "You must confirm the commitment before signing."],
    company_required: ["Hãy khai hồ sơ doanh nghiệp trước.", "Please complete the company profile first."],
    admin_not_allowed: ["Email này không có quyền quản trị.", "This email is not an administrator."],
    version_not_draft: ["Phiên bản đã công bố không sửa được. Hãy tạo phiên bản mới.", "A published version cannot be edited. Create a new version."],
    version_incomplete: ["Phiên bản cần có tiêu chí bắt buộc và tiêu chí tự nguyện ở đủ ba nhóm E, S, G.", "The version needs mandatory criteria and voluntary criteria in all of E, S and G."],
    only_draft_deletable: ["Chỉ xoá được đợt đang nháp.", "Only draft assessments can be deleted."],
    cannot_refund: ["Đơn này không hoàn được với số tiền đó.", "This order cannot be refunded with that amount."],
    weights_must_sum_100: ["Hai trọng số phải cộng lại bằng 100.", "The two weights must add up to 100."],
    no_documents: ["Hãy tải ít nhất một tài liệu trước khi chấm điểm.", "Upload at least one document before scoring."],
    company_name_required: ["Hãy nhập tên doanh nghiệp trước khi chấm điểm.", "Enter the company name before scoring."],
    no_published_criteria: ["Chưa có bộ tiêu chí nào được công bố.", "No criteria version has been published."],
  };
  if (typeof d === "string" && map[d]) return tr(...map[d]);
  if (d?.errors) return d.errors.join("\n");
  if (e?.status === 422) return tr("Dữ liệu nhập chưa hợp lệ. Hãy kiểm tra lại các ô.", "Some fields are invalid. Please check them.");
  if (e?.status >= 500 || e?.status === undefined) return tr("Máy chủ gặp lỗi. Hãy thử lại sau.", "Server error. Please try again later.");
  return typeof d === "string" ? d : tr("Không thực hiện được.", "The action failed.");
}
