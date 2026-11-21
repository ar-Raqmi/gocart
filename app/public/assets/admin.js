// Progressive enhancement for the admin panel; every form also works without it.
const HEX = /^#[0-9a-f]{6}$/i;
const themePreview = document.querySelector("[data-theme-preview]");
let themeTimer;
/** Repaints the preview strip: the edited token at once, then every derived shade as the server resolves it. */
function paint(input) {
  if (!themePreview || !input.name.startsWith("tok:")) return;
  if (HEX.test(input.value)) themePreview.style.setProperty("--" + input.name.slice(4), input.value);
  clearTimeout(themeTimer);
  themeTimer = setTimeout(async () => {
    const typed = new URLSearchParams();
    for (const field of document.querySelectorAll('input[type="text"][name^="tok:"]')) typed.set(field.name, field.value);
    const response = await fetch("/admin/tema/pratonton?" + typed.toString());
    if (!response.ok) return;
    for (const [name, value] of Object.entries(await response.json())) themePreview.style.setProperty("--" + name, value);
  }, 200);
}
let formatTimer;
function previewFormat(input) {
  clearTimeout(formatTimer);
  formatTimer = setTimeout(async () => {
    const out = document.querySelector('[data-preview-of="' + input.dataset.format + '"]');
    const response = await fetch("/admin/tetapan/pratonton?v=" + encodeURIComponent(input.value));
    if (out && response.ok) out.textContent = await response.text();
  }, 200);
}
document.addEventListener("input", (event) => {
  const el = event.target;
  if (!(el instanceof HTMLInputElement)) return;
  if (el.type === "color" && el.dataset.sync) {
    const text = el.parentElement.querySelector('input[type="text"]');
    text.value = el.value.toUpperCase();
    paint(text);
  } else if (el.closest(".ad-color")) {
    const picker = el.parentElement.querySelector('input[type="color"]');
    if (HEX.test(el.value)) picker.value = el.value;
    paint(el);
  }
  if (el.dataset.format) previewFormat(el);
});
document.addEventListener("change", (event) => {
  const el = event.target;
  if (!(el instanceof HTMLInputElement) || el.type !== "file" || !el.files || !el.files[0]) return;
  const box = el.closest(".ad-photo")?.querySelector("[data-preview]");
  if (!box) return;
  const img = document.createElement("img");
  img.src = URL.createObjectURL(el.files[0]);
  img.alt = "";
  box.replaceChildren(img);
});
