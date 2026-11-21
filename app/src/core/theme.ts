import type { ThemeTokenRow } from "./types";

const HEX = /^#[0-9a-f]{6}$/i;
const WHITE = "#FFFFFF";
const BLACK = "#000000";

/** A token named `<base>-<suffix>` with an empty value is computed from `<base>` by mixing towards a pole. */
const DERIVATIONS: Record<string, { pole: string; amount: number }> = {
  tint: { pole: WHITE, amount: 0.88 },
  line: { pole: WHITE, amount: 0.7 },
  deep: { pole: BLACK, amount: 0.32 },
};

function channels(hex: string): number[] {
  return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
}

export function mix(base: string, pole: string, amount: number): string {
  const to = channels(pole);
  const mixed = channels(base).map((channel, i) => Math.round(channel + (to[i] - channel) * amount));
  return `#${mixed.map((channel) => channel.toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

/** theme_tokens -> CSS custom properties. Only #RRGGBB values are emitted, so a bad edit cannot break out of <style>. */
export class Theme {
  constructor(private readonly tokens: ThemeTokenRow[]) {}

  resolved(): Map<string, string> {
    const explicit = new Map(this.tokens.filter((token) => HEX.test(token.value)).map((token) => [token.name, token.value]));
    const resolved = new Map<string, string>();
    for (const token of this.tokens) {
      const value = explicit.get(token.name) ?? (token.value === "" ? Theme.derive(token.name, explicit) : undefined);
      if (value) resolved.set(token.name, value);
    }
    return resolved;
  }

  private static derive(name: string, explicit: Map<string, string>): string | undefined {
    const cut = name.lastIndexOf("-");
    const rule = DERIVATIONS[name.slice(cut + 1)];
    const base = explicit.get(name.slice(0, cut));
    return rule && base ? mix(base, rule.pole, rule.amount) : undefined;
  }

  css(): string {
    const declarations = [...this.resolved()].map(([name, value]) => `--${name}:${value}`);
    return `:root{${declarations.join(";")}}`;
  }
}
