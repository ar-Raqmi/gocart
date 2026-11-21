import type { Translate } from "../../core/copy";
import type { RequestEventRow, RequestItemRow, RequestRow, StatusRow, TransitionRow, WorkflowStepRow } from "../../core/types";
import { pageHead, stamp, tracker } from "../../ui/components";
import { button, linkButton } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { dateTime, itemsLedger } from "./shared";

export interface PermohonanDetailData {
  request: RequestRow; items: RequestItemRow[]; events: RequestEventRow[]; steps: WorkflowStepRow[]; statuses: Map<string, StatusRow>;
  /** The applicant's own receive transition when it is allowed now (Kertas Kerja Jadual 3, fasa 6). */
  receive?: TransitionRow;
  /** True while the request waits at the counter: the page then shows its pickup QR (/qr/:id.svg). */
  atCounter: boolean;
}


function meta(t: Translate, data: PermohonanDetailData): SafeHtml {
  const { request } = data;
  return html`<div class="meta">
  <span class="eref">${request.ref_no}</span>
  <div>${stamp(data.statuses.get(request.status), "lg")}</div>
  <dl class="kv"><dt>${t("pemohon.detail.applicant")}</dt><dd class="who"><strong>${request.applicant_name}</strong><br><span class="muted">${request.department_name}</span></dd>
  <dt>${t("pemohon.detail.date")}</dt><dd class="mono">${dateTime(t, request.created_at)}</dd></dl>
  <div class="pd-actions">${linkButton(`/dokumen/kewps8/${request.id}`, t("pemohon.detail.kewps8"), { size: "sm", variant: "ghost", icon: "printer" })}</div>
</div>`;
}

/** Every recorded step with its officer's note (stor syor, pelulus ulasan) from request_events. */
function eventLog(t: Translate, data: PermohonanDetailData): SafeHtml {
  const entry = (event: RequestEventRow) => html`<div class="annot">
  <div><div class="who">${data.statuses.get(event.to_status)?.label ?? event.to_status} · ${event.actor_name ?? ""}</div>
  ${event.note ? html`<p class="what">${event.note}</p>` : ""}<span class="when">${dateTime(t, event.at)}</span></div>
</div>`;
  return html`<section class="pd-log"><h3 class="sec-h">${t("pemohon.detail.log")}</h3>${data.events.map(entry)}</section>`;
}

/** The pickup QR (design 15, left card) plus the applicant's own confirm-receipt button. */
function qrCard(t: Translate, data: PermohonanDetailData): SafeHtml {
  const { request } = data;
  const confirm = data.receive
    ? html`<form method="post" action="/permohonan/${request.id}/terima">${button(t(data.receive.label_key), { extra: "btn-sedia", icon: "check", confirm: t("pemohon.detail.receive_confirm") })}</form>` : "";
  return html`<aside class="pd-qr">
  <div class="bd"><div class="qrwrap"><img src="/qr/${request.id}.svg" alt="${request.qr_token}"></div><span class="tok">${request.qr_token}</span>${confirm}</div>
</aside>`;
}

export function permohonanDetailPage(t: Translate, data: PermohonanDetailData): SafeHtml {
  const { request } = data;
  const main = html`<article class="entry">
  ${meta(t, data)}
  <div><p class="micro">${t("pemohon.detail.purpose")}</p><p class="marg">${request.purpose}</p></div>
  <div class="full">${itemsLedger(t, data.items)}</div>
  <div class="full">${tracker(data.steps, data.statuses.get(request.status))}</div>
</article>`;
  const pickup = data.atCounter ? qrCard(t, data) : "";
  return html`${pageHead({ title: t("pemohon.detail.title"), action: linkButton("/permohonan", t("pemohon.detail.back"), { variant: "ghost" }) })}
${pickup}${main}${eventLog(t, data)}`;
}
