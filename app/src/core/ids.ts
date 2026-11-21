const SEQUENCE = /\{bil(?::(\d+))?\}/;

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

/**
 * Next reference number for `format` (setting ref_format), e.g. GOCART/MPS/{tahun}/{bil:3}.
 * {tahun} = year, {bil} = running number per year, {bil:N} = zero-padded to N digits.
 */
export function nextRef(format: string, year: number, existing: string[]): string {
  const withYear = format.replaceAll("{tahun}", String(year));
  const width = Number(SEQUENCE.exec(withYear)?.[1] ?? 0);
  const [before, after = ""] = withYear.split(SEQUENCE).filter((_capture, index) => index !== 1);
  const pattern = new RegExp(`^${escapeRegExp(before)}(\\d+)${escapeRegExp(after)}$`);
  const highest = existing.reduce((max, ref) => Math.max(max, Number(pattern.exec(ref)?.[1] ?? 0)), 0);
  return `${before}${String(highest + 1).padStart(width, "0")}${after}`;
}
