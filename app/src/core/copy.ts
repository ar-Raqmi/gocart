export type Vars = Record<string, string | number>;
export type Translate = (key: string, vars?: Vars) => string;

/** UI text lookup (ui_text table). One instance per request; a missing key stays visible as ⟦key⟧. */
export class Copy {
  readonly missing = new Set<string>();

  constructor(private readonly texts: Map<string, string>, private readonly log: (message: string) => void = console.warn) {}

  readonly t: Translate = (key, vars = {}) => {
    const text = this.texts.get(key);
    if (text === undefined) return this.reportMissing(key);
    return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => (name in vars ? String(vars[name]) : placeholder));
  };

  has(key: string): boolean {
    return this.texts.has(key);
  }

  private reportMissing(key: string): string {
    if (!this.missing.has(key)) {
      this.missing.add(key);
      this.log(`[copy] missing ui_text key: ${key}`);
    }
    return `\u27E6${key}\u27E7`;
  }
}
