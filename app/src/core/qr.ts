import { renderSVG } from "uqr";

export class Qr {
  /** Standalone SVG markup encoding `text` (the request's qr_token). */
  static svg(text: string, border = 2): string {
    return renderSVG(text, { border, ecc: "M" });
  }
}
