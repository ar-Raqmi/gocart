// Progressive enhancement only: every action also works with this file blocked (plain forms, POST -> 303).
// Parts: confirm prompts, the quantity stepper ([data-qty]), cart changes without a reload ([data-cart-add],
// [data-cart-line]) with toasts in the page's [data-toasts] live region, pending submit buttons, table scroll cues.
(() => {
  const HOLD_DELAY = 400;
  const HOLD_FIRST = 170;
  const HOLD_FASTEST = 35;
  const HOLD_SPEEDUP = 0.82;
  const SAVE_DELAY = 450;
  const TOAST_MS = 4500;
  const TOAST_MAX = 3;
  const DONE_MS = 1800;
  const body = document.body;
  const toasts = document.querySelector("[data-toasts]");

  const closest = (event, selector) => (event.target instanceof Element ? event.target.closest(selector) : null);

  /* ---- Confirm prompts */
  document.addEventListener("click", (event) => {
    const target = closest(event, "[data-confirm]");
    if (target && !window.confirm(target.getAttribute("data-confirm"))) event.preventDefault();
  });

  /* ---- Quantity stepper: click, press-and-hold (accelerating), keyboard */
  /** Moves the stepper's box by the button's data-step within min/max; false when it was already at the limit. */
  function step(button) {
    const box = button?.closest("[data-qty]")?.querySelector("input");
    if (!box) return false;
    const min = box.min === "" ? -Infinity : Number(box.min);
    const max = box.max === "" ? Infinity : Number(box.max);
    const current = Number.parseInt(box.value, 10);
    const next = Math.min(max, Math.max(min, (Number.isNaN(current) ? min : current) + Number(button.dataset.step)));
    if (String(next) === box.value) return false;
    box.value = String(next);
    box.dispatchEvent(new Event("input", { bubbles: true }));
    return true;
  }

  let hold = 0;
  const stopHold = () => { clearTimeout(hold); hold = 0; };
  function repeat(button, wait) {
    hold = setTimeout(() => (step(button) ? repeat(button, Math.max(HOLD_FASTEST, wait * HOLD_SPEEDUP)) : stopHold()), wait);
  }

  document.addEventListener("pointerdown", (event) => {
    const button = closest(event, "[data-qty] [data-step]");
    if (!button || event.button !== 0) return;
    event.preventDefault();
    button.setPointerCapture?.(event.pointerId);
    stopHold();
    step(button);
    hold = setTimeout(() => repeat(button, HOLD_FIRST), HOLD_DELAY);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) document.addEventListener(type, stopHold, true);
  window.addEventListener("blur", stopHold);
  document.addEventListener("contextmenu", (event) => { if (closest(event, "[data-qty] [data-step]")) event.preventDefault(); });
  // Pointer presses already stepped on pointerdown; a click with detail 0 is Enter/Space on the focused button.
  document.addEventListener("click", (event) => {
    const button = closest(event, "[data-qty] [data-step]");
    if (button && event.detail === 0) step(button);
  });
  document.addEventListener("keydown", (event) => {
    const group = closest(event, "[data-qty]");
    if (!group || event.target instanceof HTMLInputElement || !["ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    step(group.querySelector(`[data-step="${event.key === "ArrowUp" ? 1 : -1}"]`));
  });

  /* ---- Toasts (one persistent role=status region per page) */
  function toast(message, kind = "ok") {
    if (!toasts || !message) return;
    const item = document.createElement("p");
    item.className = `toast toast-${kind}`;
    item.textContent = message;
    toasts.append(item);
    while (toasts.children.length > TOAST_MAX) toasts.firstElementChild.remove();
    setTimeout(() => item.remove(), TOAST_MS);
  }

  /* ---- Cart changes without a reload */
  function showCart(data) {
    for (const element of document.querySelectorAll("[data-cart-count]")) element.textContent = String(data.count);
    for (const element of document.querySelectorAll("[data-cart-lines]")) element.textContent = String(data.lines);
    for (const badge of document.querySelectorAll(".badge[data-cart-count]")) {
      badge.classList.remove("is-bumped");
      void badge.offsetWidth; // restarts the animation
      badge.classList.add("is-bumped");
    }
  }

  /** POSTs the form (its CSRF field included) asking for JSON; resolves to {ok, count, lines, message}. */
  async function post(form) {
    const response = await fetch(form.action, {
      method: "POST", body: new URLSearchParams(new FormData(form)), headers: { Accept: "application/json" }, credentials: "same-origin",
    });
    const data = await response.json().catch(() => null);
    if (!data || typeof data.message !== "string") throw new Error(`cart: HTTP ${response.status}`);
    return data;
  }

  function busy(button, on) {
    if (!button) return;
    button.disabled = on;
    button.classList.toggle("is-pending", on);
    if (on) button.setAttribute("aria-busy", "true");
    else button.removeAttribute("aria-busy");
  }

  function showAdded(form, button) {
    form.closest(".plate")?.classList.add("in-cart");
    const label = button?.querySelector("span");
    if (!label || !form.dataset.doneLabel) return;
    label.dataset.label ??= label.textContent;
    label.textContent = form.dataset.doneLabel;
    button.classList.add("btn-primary", "is-done");
    clearTimeout(Number(button.dataset.doneTimer));
    button.dataset.doneTimer = String(setTimeout(() => {
      label.textContent = label.dataset.label;
      button.classList.remove("is-done");
    }, DONE_MS));
  }

  async function addToCart(form) {
    const button = form.querySelector("button[type=submit]");
    if (button?.disabled) return;
    busy(button, true);
    try {
      const data = await post(form);
      if (data.ok) {
        showCart(data);
        showAdded(form, button);
      }
      toast(data.message, data.ok ? "ok" : "error");
    } catch {
      toast(body.dataset.errorText, "error");
    } finally {
      busy(button, false);
    }
  }

  // Saves of one troli line run one after another, so the last quantity typed is the one the server keeps.
  const saves = new WeakMap();
  const timers = new WeakMap();
  function saveLine(form) {
    clearTimeout(timers.get(form));
    const box = form.querySelector("input[name=qty]");
    if (!box || box.value === "" || !box.checkValidity()) return;
    const run = async () => {
      form.classList.add("is-saving");
      try {
        const data = await post(form);
        if (data.ok) showCart(data);
        toast(data.message, data.ok ? "ok" : "error");
      } catch {
        toast(body.dataset.errorText, "error");
      } finally {
        form.classList.remove("is-saving");
      }
    };
    saves.set(form, (saves.get(form) ?? Promise.resolve()).then(run));
  }

  document.addEventListener("input", (event) => {
    const form = closest(event, "form[data-cart-line]");
    if (!form || event.target.name !== "qty") return;
    clearTimeout(timers.get(form));
    timers.set(form, setTimeout(() => saveLine(form), SAVE_DELAY));
  });
  document.addEventListener("keydown", (event) => {
    const form = closest(event, "form[data-cart-line]");
    if (!form || event.key !== "Enter" || event.target.name !== "qty") return;
    event.preventDefault();
    saveLine(form);
  });

  /* ---- A select marked [data-autosubmit] applies its filter as soon as it changes */
  document.addEventListener("change", (event) => {
    const select = event.target;
    if (select instanceof HTMLSelectElement && select.hasAttribute("data-autosubmit")) select.form?.requestSubmit();
  });

  /* ---- Submits: cart forms go through fetch; every other POST marks its button pending and blocks a double submit */
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || event.defaultPrevented) return;
    if (form.matches("[data-cart-add]")) {
      event.preventDefault();
      addToCart(form);
      return;
    }
    if (form.matches("[data-cart-line]") && !event.submitter?.name) {
      event.preventDefault();
      saveLine(form);
      return;
    }
    if (form.method !== "post" || form.target) return;
    if (form.dataset.pending) {
      event.preventDefault();
      return;
    }
    form.dataset.pending = "1";
    event.submitter?.classList.add("is-pending");
    event.submitter?.setAttribute("aria-busy", "true");
  });
  // Coming back through the history cache must not leave buttons stuck pending.
  window.addEventListener("pageshow", () => {
    for (const form of document.querySelectorAll("form[data-pending]")) delete form.dataset.pending;
    for (const button of document.querySelectorAll(".is-pending")) {
      button.classList.remove("is-pending");
      button.removeAttribute("aria-busy");
    }
  });

  /* ---- Tables that scroll sideways: edge fade + keyboard scrolling, only while they really overflow */
  function markScroll(box) {
    const over = box.scrollWidth > box.clientWidth + 1;
    box.classList.toggle("can-left", over && box.scrollLeft > 1);
    box.classList.toggle("can-right", over && box.scrollLeft + box.clientWidth < box.scrollWidth - 1);
    if (over && !box.hasAttribute("tabindex")) {
      box.tabIndex = 0;
      box.setAttribute("role", "region");
      box.setAttribute("aria-label", body.dataset.scrollLabel ?? "");
    } else if (!over && box.hasAttribute("tabindex")) {
      for (const name of ["tabindex", "role", "aria-label"]) box.removeAttribute(name);
    }
  }
  const markAll = () => document.querySelectorAll(".table-scroll").forEach(markScroll);
  document.addEventListener("scroll", (event) => {
    if (event.target instanceof Element && event.target.matches(".table-scroll")) markScroll(event.target);
  }, true);
  window.addEventListener("resize", markAll);
  markAll();
})();
