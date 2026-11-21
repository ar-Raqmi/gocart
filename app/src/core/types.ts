// Row shapes of the D1 tables. Columns added by JOINs are marked optional.
export type RoleCode = string;

export interface SettingRow { key: string; value: string; type: string; grp: string; label_key: string; sort: number }
export interface UiTextRow { key: string; text: string; module: string; note: string }
export interface ThemeTokenRow { name: string; value: string; label_key: string; grp: string; sort: number }
export interface DepartmentRow { id: number; code: string | null; name: string; active: number }
export interface CategoryRow { id: number; name: string; sort: number }
export interface RoleRow { code: RoleCode; label_key: string; sort: number }
export interface NavItemRow { id: number; role_code: RoleCode; path: string; label_key: string; icon: string; sort: number; also: string }

export interface UserRow {
  id: number; staff_no: string | null; name: string; title: string; department_id: number | null; role_code: RoleCode;
  active: number; pw_hash: string | null; demo: number; failed_logins: number; locked_until: string | null;
  department_name?: string | null;
}

export interface StockItemRow {
  id: number; code: string; name: string; category_id: number | null; unit: string; colour: string; spec: string;
  unit_price_sen: number | null; balance: number; min_level: number; warn_level: number; image_key: string | null;
  active: number; sort: number; category_name?: string | null;
}

export interface StatusRow { code: string; label: string; stamp_style: string; color_token: string; step_no: number; is_terminal: number; sort: number }
export interface WorkflowStepRow { no: number; title: string; actor_label: string; role_code: RoleCode | null }
export interface TransitionRow {
  id: number; from_status: string | null; action: string; role_code: RoleCode; to_status: string; label_key: string;
  needs_note: number; sort: number;
}

export interface RequestRow {
  id: number; ref_no: string; legacy_ref: string | null; applicant_id: number; department_id: number | null; purpose: string;
  status: string; created_at: string; qr_token: string | null;
  applicant_name?: string; applicant_title?: string; applicant_staff_no?: string | null; department_name?: string | null;
  /** Number of request lines; filled by every RequestRepo read. */
  item_count?: number;
}

export interface RequestItemRow {
  id: number; request_id: number; stock_item_id: number; qty_requested: number; qty_recommended: number | null;
  qty_approved: number | null; qty_issued: number | null; qty_received: number | null; remark: string;
  code: string; name: string; unit: string; balance: number; image_key: string | null;
}

export interface RequestEventRow {
  id: number; request_id: number; from_status: string | null; to_status: string; action: string; actor_id: number | null;
  note: string; at: string;
  /** Filled on `receive` events only: who took the goods, and whether by counter QR or by the applicant digitally. */
  receiver_name: string; receiver_title: string; received_via: "" | "qr" | "digital";
  actor_name?: string | null; actor_title?: string | null;
}

export interface CartLineRow { user_id: number; stock_item_id: number; qty: number; code: string; name: string; unit: string; image_key: string | null }
export interface KpiRow { code: string; label_key: string; target: string; baseline: string; unit: string; mode: string; manual_value: string | null; note_key: string; sort: number }
export interface StageBaselineRow { stage: string; label_key: string; manual_hours: number; sort: number; from_action: string | null; to_action: string | null }
export interface AuditRow { id: number; at: string; actor_id: number | null; action: string; detail: string; actor_name?: string | null }
