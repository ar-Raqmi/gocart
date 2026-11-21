import type { Translate } from "../../core/copy";
import type { KewPs8Document, KewPs8Row, KewPs8Signatory } from "../../core/kewps8";
import { documentHead } from "../../ui/layout";
import { type SafeHtml, html, raw } from "../../ui/html";
import { icon } from "../../ui/icons";
import { stamped } from "../stor/format";

// /dokumen/kewps8/:id — AM 6.5 Lampiran B (design 18), a standalone print page: A4 landscape, Arial, one sheet.

/** Column widths of the official 9-column form (percent), in column order. */
const COLUMN_WIDTHS = [9, 23, 8, 12, 8, 9, 11, 9, 11];
const BANDS: { key: string; span: number }[] = [{ key: "request", span: 4 }, { key: "approver", span: 3 }, { key: "receipt", span: 2 }];
const COLUMNS = ["code", "desc", "requested", "note", "balance", "approved", "note", "received", "note"];
const SIGNERS = [{ key: "applicant", span: 4 }, { key: "approver", span: 3 }, { key: "receiver", span: 2 }] as const;

const CSS = `
body.kew{background:var(--paper-deep);margin:0}
.docm{max-width:1140px;margin:24px auto;border:1px solid var(--ink);border-radius:4px;box-shadow:var(--sh-desk);overflow:hidden;background:var(--paper-deep)}
.docbar{display:flex;align-items:center;gap:14px;padding:16px 22px;background:var(--ink);color:var(--white)}
.docbar h1{margin:0;font:600 17px/22px var(--f-display)}
.docbar p{margin:2px 0 0;font-size:12px;color:var(--rule)}
.docbar .seal{width:40px;height:40px;color:var(--tembaga-tint);background:transparent}
.docbar .push{margin-left:auto}
.docbar .btn-print{background:var(--tembaga-tint);border-color:var(--tembaga-tint);color:var(--ink)}
.docbar .btn-back{color:var(--white);border-color:var(--rule)}
.desk{padding:30px 34px 36px;background:var(--paper-dark);overflow-x:auto}
.paper{background:white;margin:0 auto;color:black;font-family:Arial,"Liberation Sans",Helvetica,sans-serif;box-shadow:0 18px 36px -14px var(--ink-3)}
.paper table{border-collapse:collapse;width:100%;table-layout:fixed}
.paper th,.paper td{border:1px solid black;word-wrap:break-word}
.fb{width:1060px;min-height:750px;box-sizing:border-box;padding:34px 40px 30px;font-size:11px;line-height:1.35}
.fb .top{display:flex;justify-content:space-between;align-items:flex-start;font-weight:700}
.fb .top .r{text-align:right;line-height:1.45}.fb .top .k8{font-size:14px;font-weight:800}
.fb .ttl{text-align:center;margin:10px 0 12px}.fb .ttl .a{font-size:14px;font-weight:800;letter-spacing:.03em}.fb .ttl .b{font-size:12px;font-weight:700}
.fb th{padding:6px 5px;text-align:center;font-weight:700}
.fb thead tr:first-child th{background:color-mix(in srgb,black 6%,white)}
.fb td{padding:6px 7px;text-align:center}.fb td.l{text-align:left}
.fb tbody tr.e td{height:24px;padding:0 7px}
.fb tfoot td{text-align:left;vertical-align:top;padding:6px 10px}.fb tfoot .h td{font-weight:700;padding:5px 10px}
.fb .sg .cap{font-style:italic;font-size:10px;font-weight:700;color:var(--ink-2);margin-bottom:6px;min-height:13px}
.fb .sg .dots{border-bottom:1.5px dotted black;width:230px;max-width:100%;height:22px}
.fb .sg .tt{font-size:10px;margin:3px 0 6px}
.fb .sg .skv{display:grid;grid-template-columns:62px minmax(0,1fr);gap:2px 8px}
.fb .sg .skv .k{text-align:justify;text-align-last:justify}
.docbar{flex-wrap:wrap}
@media (max-width:1187px){.docm{margin:0;border-width:0 0 1px;border-radius:0}}
@media (max-width:767px){.docbar{padding:14px 16px}.docbar .push{display:none}.desk{padding:16px}}
@page{size:A4 landscape;margin:8mm}
@media print{
  body.kew{background:white}
  .docbar{display:none}
  .docm,.desk{width:auto;max-width:none;margin:0;padding:0;border:0;box-shadow:none;background:none;overflow:visible}
  .paper{box-shadow:none}
  .fb{width:auto;min-height:0;padding:0}
  .fb thead tr:first-child th{-webkit-print-color-adjust:exact;print-color-adjust:exact}
}`;

function cell(value: number | string | null, bold = false): SafeHtml {
  const text = value ?? "";
  return bold && text !== "" ? html`<td><b>${text}</b></td>` : html`<td>${text}</td>`;
}

function row(entry: KewPs8Row): SafeHtml {
  if (entry.no === null) return html`<tr class="e">${COLUMNS.map(() => html`<td></td>`)}</tr>`;
  return html`<tr>${cell(entry.code)}<td class="l">${entry.description}</td>${cell(entry.qtyRequested)}${cell(entry.requestNote)}${cell(entry.balance)}${cell(entry.qtyApproved, true)}${cell(entry.approvalNote)}${cell(entry.qtyReceived, true)}${cell(entry.receiptNote)}</tr>`;
}

/** Copy keys for one signature block; the receiver's pair depends on how receipt was confirmed (QR or digital). */
interface SignatureLabels { caption: string; sign: string }

function signature(t: Translate, person: KewPs8Signatory, span: number, labels: SignatureLabels): SafeHtml {
  const signed = Boolean(person.name);
  return html`<td colspan="${span}"><div class="sg"><div class="cap">${signed ? t(labels.caption) : ""}</div><div class="dots"></div><div class="tt">${t(labels.sign)}</div>
<div class="skv"><span class="k">${t("kewps8.sig.name")}</span><strong>${person.name}</strong><span class="k">${t("kewps8.sig.title")}</span><span>${person.title}</span><span class="k">${t("kewps8.sig.date")}</span><span>${person.date ? stamped(t, person.date) : ""}</span></div></div></td>`;
}

function form(t: Translate, doc: KewPs8Document): SafeHtml {
  const { header } = doc;
  const people = { applicant: doc.applicant, approver: doc.approver, receiver: doc.receiver };
  const via = doc.receivedVia || "qr";
  const labels: Record<keyof typeof people, SignatureLabels> = {
    applicant: { caption: "kewps8.sig.applicant.cap", sign: "kewps8.sig.applicant.sign" },
    approver: { caption: "kewps8.sig.approver.cap", sign: "kewps8.sig.approver.sign" },
    receiver: { caption: `kewps8.sig.receiver.cap.${via}`, sign: `kewps8.sig.receiver.sign.${via}` },
  };
  return html`<div class="paper fb" data-fixed-layout>
<div class="top"><div>${header.circular}</div><div class="r"><div>${header.annex}</div><div class="k8">${header.code}</div><div><span>${t("kewps8.ref")}</span> <u>${doc.refNo}</u></div></div></div>
<div class="ttl"><div class="a">${header.title}</div><div class="b">${header.subtitle}</div></div>
<table><colgroup>${COLUMN_WIDTHS.map((width) => html`<col style="width:${width}%">`)}</colgroup>
<thead><tr>${BANDS.map((band) => html`<th colspan="${band.span}">${t(`kewps8.band.${band.key}`)}</th>`)}</tr>
<tr>${COLUMNS.map((key) => html`<th>${t(`kewps8.col.${key}`)}</th>`)}</tr></thead>
<tbody>${doc.rows.map(row)}</tbody>
<tfoot><tr class="h">${SIGNERS.map((signer) => html`<td colspan="${signer.span}">${t(`kewps8.sig.${signer.key}`)}</td>`)}</tr>
<tr>${SIGNERS.map((signer) => signature(t, people[signer.key], signer.span, labels[signer.key]))}</tr></tfoot></table>
</div>`;
}

export interface KewPs8View { t: Translate; doc: KewPs8Document; themeCss: string; back: string; appName: string }

export function kewps8Page(view: KewPs8View): SafeHtml {
  const { t, doc } = view;
  const title = t("kewps8.bar.title", { code: doc.header.code, annex: doc.header.annex });
  return html`${documentHead(`${doc.refNo} · ${doc.header.code} · ${view.appName}`, view.themeCss)}
<body class="kew"><style>${raw(CSS)}</style>
<section class="docm">
<div class="docbar"><div class="seal">${icon("file", "lg")}</div><div><h1>${title}</h1><p>${t("kewps8.bar.sub")}</p></div><span class="push"></span>
<a class="btn btn-ghost btn-back" href="${view.back}">${icon("arrow")}<span>${t("kewps8.back")}</span></a>
<button class="btn btn-print" type="button" onclick="window.print()">${icon("printer")}<span>${t("kewps8.print")}</span></button></div>
<div class="desk">${form(t, doc)}</div>
</section>
</body>
</html>`;
}
