import type { Translate } from "../../core/copy";
import type { NavItemRow, UserRow } from "../../core/types";
import { type Flash, flashBanner } from "../../ui/components";
import { field, input } from "../../ui/forms";
import { type SafeHtml, html } from "../../ui/html";
import { icon } from "../../ui/icons";
import { documentHead, logoUrl, wordmark } from "../../ui/layout";

export interface LoginView {
  t: Translate; settings: Map<string, string>; themeCss: string; nav: NavItemRow[]; demoUsers: UserRow[];
  flash: Flash | null; error?: string; staffNo?: string;
}

const FEATURES = [["eye", "auth.feat.1"], ["qr", "auth.feat.2"], ["printer", "auth.feat.3"]];

function intro({ t, settings }: LoginView): SafeHtml {
  return html`<div class="lg-left">
    <div class="micro">${t("auth.kicker")}</div>
    <h1 class="big">${wordmark(settings.get("app_name") ?? "")}</h1>
    <div class="lg-sub"><span class="ver">${settings.get("app_badge")}</span></div>
    <h2 class="lg-h2">${settings.get("system_title")}</h2>
    <p class="lede">${t("auth.lede")}</p>
    <div class="cite">
      <div><div class="micro">${t("auth.cite.label")}</div></div>
      <p class="q">${t("auth.cite.before")} <strong>${settings.get("kewps8_circular")} ${settings.get("kewps8_annex")}</strong>${t("auth.cite.after")}</p>
      <ul class="feat">${FEATURES.map(([glyph, key]) => html`<li><span class="fi">${icon(glyph, "sm")}</span>${t(key)}</li>`)}</ul>
      <div class="unit micro">${t("auth.unit")}</div>
    </div>
  </div>`;
}

function form(view: LoginView): SafeHtml {
  const { t } = view;
  return html`<div class="form-sheet">
    <div class="ftabs"><div class="ftab on">${icon("shield")}<span>${t("auth.tab")}</span></div></div>
    <div class="fh2"><p>${t("auth.form.hint")}</p></div>
    <form class="fb" method="post" action="/login">
      ${view.error ? html`<p class="form-error" role="alert">${icon("alert")}<span>${view.error}</span></p>` : ""}
      <div class="two">
        ${field(t("auth.field.staff"), input({ name: "staff_no", value: view.staffNo, placeholder: t("auth.field.staff.placeholder"), icon: "id", required: true, autocomplete: "username" }))}
        ${field(t("auth.field.password"), input({ name: "password", type: "password", icon: "lock", required: true, autocomplete: "current-password" }))}
      </div>
      <button class="btn btn-primary btn-wide" type="submit">${icon("arrow")}<span>${t("auth.submit", { app: view.settings.get("app_name") ?? "" })}</span></button>
    </form>
    <div class="form-foot"><span>${t("auth.foot.rights")}</span><span>${icon("shield", "sm")}${t("auth.foot.secure")}</span></div>
  </div>`;
}

/** One-click cards for every demo user (rendered only while setting demo_mode is on). */
function demoCards({ t, nav, demoUsers }: LoginView): SafeHtml {
  if (!demoUsers.length) return html``;
  const cards = demoUsers.map((user) => {
    const glyph = nav.find((item) => item.role_code === user.role_code)?.icon ?? "user";
    return html`<form method="post" action="/login/demo/${user.id}"><button class="qcard" type="submit" data-role="${user.role_code}"><span class="qi">${icon(glyph, "lg")}</span><span><span class="qt">${t(`role.${user.role_code}.label`)}</span><span class="qn">${user.name}</span><span class="qd">${user.department_name}</span></span></button></form>`;
  });
  return html`<section class="bq">
  <div class="lead"><span class="stamp ss-disyor" style="--c:var(--st-disyor);--t:var(--st-disyor-tint)">${t("auth.demo.stamp")}</span><div class="h">${t("auth.demo.title")}</div><div class="micro">${t("auth.demo.hint")}</div></div>
  <div class="qgrid">${cards}</div>
</section>`;
}

export function loginPage(view: LoginView): SafeHtml {
  const { t, settings } = view;
  return html`${documentHead(`${t("auth.title")} · ${settings.get("app_name") ?? ""}`, view.themeCss, ["/assets/auth.css"])}
<body class="login">
<div class="lg-top">
  <img src="${logoUrl(settings)}" alt="">
  <div><div class="n">${settings.get("org_name")}</div><div class="d">${settings.get("dept_name")}</div></div>
  <div class="end"><span class="micro">${t("auth.top.standard")}</span></div>
</div>
${flashBanner(view.flash)}
<section class="lg-main">
  <div class="gl"></div>
  ${intro(view)}
  ${form(view)}
</section>
${demoCards(view)}
<div class="lg-foot"><span>${settings.get("copyright")}</span><span>${t("shell.foot.circular")}</span></div>
</body>
</html>
`;
}
