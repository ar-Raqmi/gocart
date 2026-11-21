import type { Translate } from "./copy";
import { receiverOf } from "./receipt";
import type { RequestEventRow, RequestItemRow, RequestRow } from "./types";

export interface KewPs8Row {
  no: number | null; code: string; description: string; qtyRequested: number | null; requestNote: string;
  balance: number | null; qtyApproved: number | null; approvalNote: string; qtyReceived: number | null; receiptNote: string;
}
export interface KewPs8Signatory { name: string; title: string; date: string }
export interface KewPs8Header { circular: string; annex: string; code: string; title: string; subtitle: string }
/** The three Catatan columns that are the same on every line of one request. */
interface RequestNotes { approval: string; receipt: string }

const BLANK_SIGNATORY: KewPs8Signatory = { name: "", title: "", date: "" };
const BLANK_ROW: KewPs8Row = {
  no: null, code: "", description: "", qtyRequested: null, requestNote: "", balance: null, qtyApproved: null,
  approvalNote: "", qtyReceived: null, receiptNote: "",
};

function last(events: RequestEventRow[], action: string): RequestEventRow | undefined {
  return events.findLast((event) => event.action === action);
}

/**
 * Model of AM 6.5 Lampiran B (KEW.PS-8): 9 data columns in three bands (Permohonan, Pegawai Pelulus, Perakuan
 * Penerimaan) plus the three signatories. Header texts and the printed row count come from settings.
 *
 * Catatan columns follow prototype B: Permohonan = the line's remark, else the Stor recommendation
 * (`kewps8.note.recommended`); Pegawai Pelulus = the approver's note (`kewps8.note.approved` when left blank);
 * Perakuan Penerimaan = how receipt was confirmed (`kewps8.note.receipt.<qr|digital>`).
 */
export class KewPs8Document {
  readonly header: KewPs8Header;
  readonly refNo: string;
  readonly department: string;
  readonly purpose: string;
  readonly rows: KewPs8Row[];
  readonly applicant: KewPs8Signatory;
  readonly approver: KewPs8Signatory;
  readonly receiver: KewPs8Signatory;
  /** '' until received; picks the caption above the receiver's signature. */
  readonly receivedVia: RequestEventRow["received_via"];

  constructor(request: RequestRow, items: RequestItemRow[], events: RequestEventRow[], settings: Map<string, string>, private readonly t: Translate) {
    const setting = (key: string) => settings.get(key) ?? "";
    const approval = last(events, "approve");
    const receipt = last(events, "receive");
    this.header = { circular: setting("kewps8_circular"), annex: setting("kewps8_annex"), code: setting("kewps8_code"), title: setting("kewps8_title"), subtitle: setting("kewps8_subtitle") };
    this.refNo = request.ref_no;
    this.department = request.department_name ?? "";
    this.purpose = request.purpose;
    this.receivedVia = receipt?.received_via ?? "";
    this.rows = this.buildRows(items, Number(setting("kewps8_rows")) || items.length, {
      approval: approval ? approval.note || t("kewps8.note.approved") : "",
      receipt: this.receivedVia ? t(`kewps8.note.receipt.${this.receivedVia}`) : "",
    });
    this.applicant = KewPs8Document.signatory(last(events, "submit"));
    this.approver = KewPs8Document.signatory(approval);
    this.receiver = receipt ? { ...receiverOf(receipt), date: receipt.at } : { ...BLANK_SIGNATORY };
  }

  private requestNote(item: RequestItemRow): string {
    if (item.remark) return item.remark;
    return item.qty_recommended === null ? "" : this.t("kewps8.note.recommended", { qty: item.qty_recommended });
  }

  private buildRows(items: RequestItemRow[], minimum: number, notes: RequestNotes): KewPs8Row[] {
    const filled: KewPs8Row[] = items.map((item, index) => ({
      no: index + 1, code: item.code, description: item.name, qtyRequested: item.qty_requested, requestNote: this.requestNote(item),
      balance: item.balance, qtyApproved: item.qty_approved, approvalNote: item.qty_approved === null ? "" : notes.approval,
      qtyReceived: item.qty_received, receiptNote: item.qty_received === null ? "" : notes.receipt,
    }));
    const padding = Array.from({ length: Math.max(0, minimum - filled.length) }, () => ({ ...BLANK_ROW }));
    return [...filled, ...padding];
  }

  private static signatory(event: RequestEventRow | undefined): KewPs8Signatory {
    if (!event) return { ...BLANK_SIGNATORY };
    return { name: event.actor_name ?? "", title: event.actor_title ?? "", date: event.at };
  }
}
