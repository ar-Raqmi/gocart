import type { Translate } from "../../core/copy";
import { receiverOf } from "../../core/receipt";
import type { RequestEventRow, RequestItemRow, RequestRow, StatusRow } from "../../core/types";
import { note, pageHead, stamp } from "../../ui/components";
import { field, input, linkButton } from "../../ui/forms";
import { type SafeHtml, html, raw } from "../../ui/html";
import { icon } from "../../ui/icons";
import { dateTime, itemsLedger } from "../pemohon/shared";

/** The request's pickup QR, served by /qr/:id.svg (nothing when it has no token yet). */
export function qrImage(request: RequestRow): SafeHtml | "" {
  return request.qr_token ? html`<img src="/qr/${request.id}.svg" alt="${request.qr_token}">` : "";
}

export interface ScanPreview { request: RequestRow; items: RequestItemRow[]; status?: StatusRow }
export interface ImbasData { token: string; name: string; title: string; receiveLabel: string; preview?: ScanPreview; error?: string }
export interface SelesaiData { request: RequestRow; items: RequestItemRow[]; status?: StatusRow; receipt?: RequestEventRow }


/** Progressive camera scan: BarcodeDetector + getUserMedia when available; otherwise the manual form is the path. */
const SCAN_SCRIPT = `(() => {
  const root = document.querySelector("[data-scanner]");
  const form = document.querySelector("[data-scan-form]");
  if (!root || !form || !("BarcodeDetector" in window) || !navigator.mediaDevices?.getUserMedia) return;
  const start = root.querySelector("[data-scan-start]"), video = root.querySelector("video"), status = root.querySelector("[data-scan-status]");
  start.hidden = false;
  start.addEventListener("click", async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      root.querySelector("[data-scan-idle]")?.remove();
      video.hidden = false; video.srcObject = stream; await video.play();
      status.textContent = root.dataset.scanning;
      const tick = async () => {
        const codes = await detector.detect(video).catch(() => []);
        if (!codes.length) return void setTimeout(tick, 250);
        stream.getTracks().forEach((track) => track.stop());
        form.elements.token.value = codes[0].rawValue;
        status.textContent = root.dataset.found;
        form.requestSubmit(form.querySelector("[data-scan-lookup]"));
      };
      tick();
    } catch {
      status.textContent = root.dataset.denied;
    }
  });
})();`;

function scanPanel(t: Translate, data: ImbasData): SafeHtml {
  const frame = data.preview ? qrImage(data.preview.request) : html`<span data-scan-idle>${icon("qr", "lg")}</span>`;
  const status = data.token ? t("penerima.scan.verifying", { token: data.token }) : t("penerima.scan.idle");
  return html`<section class="scan-panel" data-scanner data-scanning="${t("penerima.scan.scanning")}" data-found="${t("penerima.scan.found")}" data-denied="${t("penerima.scan.denied")}">
  <div class="scanner"><div class="laser"></div><div class="sframe"><video muted playsinline hidden></video>${frame}</div><p class="scan-tk" data-scan-status>${status}</p></div>
  <button class="btn btn-sedia" type="button" data-scan-start hidden>${icon("eye")}<span>${t("penerima.scan.camera")}</span></button>
  <p class="small muted">${t("penerima.scan.fallback")}</p>
</section>`;
}

function preview(t: Translate, found: ScanPreview): SafeHtml {
  const { request } = found;
  return html`<div class="scan-req">
  <div class="row"><span class="ref">${request.ref_no}</span>${stamp(found.status)}</div>
  <p class="small muted">${t("penerima.slip.dept")} <strong>${request.department_name}</strong> ${t("penerima.slip.applicant", { name: request.applicant_name ?? "" })}</p>
  ${itemsLedger(t, found.items, ["qty_approved", "qty_issued"])}
</div>`;
}

function confirmForm(t: Translate, data: ImbasData): SafeHtml {
  const token = field(t("penerima.scan.token"), input({ name: "token", value: data.token, icon: "qr", required: true, placeholder: t("penerima.scan.token_placeholder") }), { required: true });
  return html`<form method="post" action="/stor/serahan/sahkan" data-scan-form class="bd">
  ${data.error ? note("alert", t("penerima.scan.error_title"), data.error, "red") : ""}
  <div class="token-row">${token}
    <button class="btn" type="submit" formaction="/stor/serahan/imbas" formnovalidate data-scan-lookup>${icon("search")}<span>${t("penerima.scan.lookup")}</span></button></div>
  ${data.preview ? preview(t, data.preview) : ""}
  <div class="two">${field(t("penerima.scan.name"), input({ name: "name", value: data.name, required: true }), { required: true })}${field(t("penerima.scan.title"), input({ name: "title", value: data.title }))}</div>
  <button class="btn btn-sedia" type="submit">${icon("check")}<span>${data.receiveLabel}</span></button>
</form>`;
}

export function imbasPage(t: Translate, data: ImbasData): SafeHtml {
  return html`${pageHead({ title: t("penerima.scan.page_title") })}
<div class="scan-grid">
  ${scanPanel(t, data)}
  <section class="qm">
    ${confirmForm(t, data)}
  </section>
</div>
<script>${raw(SCAN_SCRIPT)}</script>`;
}

/** Receipt confirmed: what was handed over, to whom and when. */
export function selesaiPage(t: Translate, data: SelesaiData): SafeHtml {
  const { request, receipt } = data;
  const text = t("penerima.done.text", { ref: request.ref_no, name: receiverOf(receipt).name, at: receipt ? dateTime(t, receipt.at) : "" });
  return html`${pageHead({ title: t("penerima.done.page_title") })}
${note("check", t("penerima.done.note_title"), text, "green")}
<article class="entry">
  <div class="meta"><span class="eref">${request.ref_no}</span><div>${stamp(data.status, "lg")}</div>
  <dl class="kv"><dt>${t("pemohon.detail.applicant")}</dt><dd class="who"><strong>${request.applicant_name}</strong><br><span class="muted">${request.department_name}</span></dd></dl>
  ${receipt?.note ? html`<p class="small">${receipt.note}</p>` : ""}</div>
  <div>${itemsLedger(t, data.items, ["qty_approved", "qty_issued", "qty_received"])}</div>
</article>
<div class="done-acts">${linkButton("/stor/serahan/imbas", t("penerima.done.next"), { variant: "primary", icon: "qr" })}${linkButton("/stor/serahan?tab=serah", t("penerima.done.back"), { variant: "ghost" })}${linkButton(`/dokumen/kewps8/${request.id}`, t("penerima.done.kewps8"), { icon: "printer" })}</div>`;
}
