import { type SafeHtml, html, raw } from "./html";

// Line icons and rail engravings, drawn with currentColor.
const ICONS: Record<string, string> = {
  "cart": "<circle cx=\"9\" cy=\"20\" r=\"1.4\"/><circle cx=\"18\" cy=\"20\" r=\"1.4\"/><path d=\"M2.5 3.5h2.6l2.4 12h11.2l2-8.5H6.2\"/>",
  "reset": "<path d=\"M4 12a8 8 0 1 0 2.6-5.9\"/><path d=\"M4 4v5h5\"/>",
  "search": "<circle cx=\"11\" cy=\"11\" r=\"6.5\"/><path d=\"m20.5 20.5-4.8-4.8\"/>",
  "user": "<circle cx=\"12\" cy=\"8\" r=\"4\"/><path d=\"M4 21c1-4.4 4.2-6.5 8-6.5s7 2.1 8 6.5\"/>",
  "logout": "<path d=\"M14 4h5v16h-5\"/><path d=\"M10 8l-4 4 4 4\"/><path d=\"M6 12h10\"/>",
  "trash": "<path d=\"M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13\"/><path d=\"M10 11v6M14 11v6\"/>",
  "plus": "<path d=\"M12 5v14M5 12h14\"/>",
  "minus": "<path d=\"M5 12h14\"/>",
  "send": "<path d=\"M21 3 10 14\"/><path d=\"M21 3l-6.5 18-4.5-7-7-4.5z\"/>",
  "check": "<path d=\"m5 12.5 4.5 4.5L19 7.5\"/>",
  "x": "<path d=\"M6 6l12 12M18 6 6 18\"/>",
  "qr": "<rect x=\"3.5\" y=\"3.5\" width=\"6.5\" height=\"6.5\"/><rect x=\"14\" y=\"3.5\" width=\"6.5\" height=\"6.5\"/><rect x=\"3.5\" y=\"14\" width=\"6.5\" height=\"6.5\"/><path d=\"M14 14h3v3h-3zM17 17h3.5v3.5M14 20.5h2\"/>",
  "printer": "<path d=\"M7 9V3.5h10V9\"/><rect x=\"3.5\" y=\"9\" width=\"17\" height=\"8\" rx=\"1\"/><path d=\"M7 14h10v6.5H7z\"/>",
  "eye": "<path d=\"M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "shield": "<path d=\"M12 3 4.5 6v5.5c0 4.6 3.2 8.2 7.5 9.5 4.3-1.3 7.5-4.9 7.5-9.5V6z\"/><path d=\"m8.8 12.2 2.3 2.3 4.2-4.6\"/>",
  "lock": "<rect x=\"5\" y=\"10.5\" width=\"14\" height=\"10\" rx=\"1\"/><path d=\"M8 10.5V7.5a4 4 0 0 1 8 0v3\"/>",
  "id": "<rect x=\"3.5\" y=\"5\" width=\"17\" height=\"14\" rx=\"1\"/><circle cx=\"9\" cy=\"11\" r=\"2.2\"/><path d=\"M5.8 16.2c.6-1.6 1.8-2.4 3.2-2.4s2.6.8 3.2 2.4M14.5 10h3.5M14.5 13.5h3.5\"/>",
  "flask": "<path d=\"M9 3.5h6M10 3.5v5.5L4.8 18.3A1.5 1.5 0 0 0 6.1 20.5h11.8a1.5 1.5 0 0 0 1.3-2.2L14 9V3.5\"/><path d=\"M7.2 14.5h9.6\"/>",
  "boxes": "<path d=\"M3.5 13.5h7.5v7H3.5zM13 13.5h7.5v7H13zM8.2 4.5h7.5v7H8.2z\"/>",
  "stamp": "<path d=\"M9.5 3.5h5l-.8 7h-3.4z\"/><path d=\"M5 13.5h14v3.5H5zM6.5 20.5h11\"/>",
  "chart": "<path d=\"M12 3.5v8.5h8.5A8.5 8.5 0 1 1 12 3.5z\"/><path d=\"M15 3.8A8.5 8.5 0 0 1 20.2 9H15z\"/>",
  "clock": "<circle cx=\"12\" cy=\"12\" r=\"8.5\"/><path d=\"M12 7.5V12l3 2\"/>",
  "truck": "<path d=\"M3 6.5h11v9.5H3zM14 10h4l3 3v3h-7z\"/><circle cx=\"7\" cy=\"18\" r=\"1.8\"/><circle cx=\"17.5\" cy=\"18\" r=\"1.8\"/>",
  "clip": "<rect x=\"5\" y=\"4.5\" width=\"14\" height=\"16.5\" rx=\"1\"/><path d=\"M9 4.5V3h6v1.5M8.5 12l2.5 2.5 4.5-5\"/>",
  "file": "<path d=\"M6 3h8.5L19 7.5V21H6z\"/><path d=\"M14 3v5h5M9 12h7M9 15.5h7\"/>",
  "alert": "<path d=\"M12 3.5 21 19.5H3z\"/><path d=\"M12 10v4.5M12 17v.3\"/>",
  "key": "<circle cx=\"8\" cy=\"15\" r=\"4\"/><path d=\"m11 12 8.5-8.5M16 7l2.5 2.5\"/>",
  "warehouse": "<path d=\"M3 9.5 12 4l9 5.5V20H3z\"/><path d=\"M7 20v-7h10v7M7 16.5h10\"/>",
  "users": "<circle cx=\"9\" cy=\"8.5\" r=\"3.5\"/><path d=\"M2.8 20c.8-3.6 3.3-5.5 6.2-5.5s5.4 1.9 6.2 5.5\"/><path d=\"M15.5 5.2a3.5 3.5 0 0 1 0 6.6M17.5 14.8c2 .6 3.2 2.4 3.7 5.2\"/>",
  "edit": "<path d=\"M4 20h4.5L19.5 9 15 4.5 4 15.5z\"/><path d=\"m13 6.5 4.5 4.5\"/>",
  "bag": "<path d=\"M5 8h14l-1.2 12.5H6.2z\"/><path d=\"M9 10V6.5a3 3 0 0 1 6 0V10\"/>",
  "arrow": "<path d=\"M5 12h14M13 6l6 6-6 6\"/>",
  "down": "<path d=\"M12 4v15M6 13l6 6 6-6\"/>"
};

export type IconSize = "" | "sm" | "lg";

/** Unknown names render nothing, so an icon typed in the admin panel can never break a page. */
export function icon(name: string, size: IconSize = ""): SafeHtml {
  const paths = ICONS[name];
  return paths ? html`<svg class="i ${size}" viewBox="0 0 24 24" aria-hidden="true">${raw(paths)}</svg>` : raw("");
}
