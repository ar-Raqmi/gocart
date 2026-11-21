import { BaseRepository } from "../db";
import type { CategoryRow, DepartmentRow, NavItemRow, RoleRow, SettingRow, ThemeTokenRow, UiTextRow } from "../types";

export interface Boot { settings: Map<string, string>; texts: Map<string, string>; tokens: ThemeTokenRow[]; nav: NavItemRow[]; roles: RoleRow[] }

/** settings, ui_text, theme_tokens, departments, categories, roles and nav_items. */
export class SettingsRepo extends BaseRepository {
  /** Everything a page needs before rendering, in a single D1 round trip. */
  async boot(): Promise<Boot> {
    const [settings, texts, tokens, nav, roles] = await this.batch([
      this.stmt("SELECT key, value FROM settings"),
      this.stmt("SELECT key, text FROM ui_text"),
      this.stmt("SELECT * FROM theme_tokens ORDER BY sort"),
      this.stmt("SELECT * FROM nav_items ORDER BY sort"),
      this.stmt("SELECT * FROM roles ORDER BY sort"),
    ]);
    return {
      settings: new Map((settings.results as SettingRow[]).map((row) => [row.key, row.value])),
      texts: new Map((texts.results as UiTextRow[]).map((row) => [row.key, row.text])),
      tokens: tokens.results as ThemeTokenRow[],
      nav: nav.results as NavItemRow[],
      roles: roles.results as RoleRow[],
    };
  }

  settings(): Promise<SettingRow[]> {
    return this.all<SettingRow>("SELECT * FROM settings ORDER BY grp, sort");
  }

  async setSetting(key: string, value: string): Promise<void> {
    await this.run("UPDATE settings SET value = ? WHERE key = ?", value, key);
  }

  texts(search = ""): Promise<UiTextRow[]> {
    if (!search) return this.all<UiTextRow>("SELECT * FROM ui_text ORDER BY module, key");
    return this.all<UiTextRow>("SELECT * FROM ui_text WHERE key LIKE ? OR text LIKE ? ORDER BY module, key", `%${search}%`, `%${search}%`);
  }

  async setText(key: string, text: string): Promise<void> {
    await this.run("UPDATE ui_text SET text = ? WHERE key = ?", text, key);
  }

  themeTokens(): Promise<ThemeTokenRow[]> {
    return this.all<ThemeTokenRow>("SELECT * FROM theme_tokens ORDER BY sort");
  }

  async setThemeToken(name: string, value: string): Promise<void> {
    await this.run("UPDATE theme_tokens SET value = ? WHERE name = ?", value, name);
  }

  departments(): Promise<DepartmentRow[]> {
    return this.all<DepartmentRow>("SELECT * FROM departments ORDER BY name");
  }

  categories(): Promise<CategoryRow[]> {
    return this.all<CategoryRow>("SELECT * FROM categories ORDER BY sort, name");
  }

  roles(): Promise<RoleRow[]> {
    return this.all<RoleRow>("SELECT * FROM roles ORDER BY sort");
  }

  nav(): Promise<NavItemRow[]> {
    return this.all<NavItemRow>("SELECT * FROM nav_items ORDER BY sort");
  }
}
