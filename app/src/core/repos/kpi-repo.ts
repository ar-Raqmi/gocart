import { BaseRepository } from "../db";
import type { KpiRow, StageBaselineRow } from "../types";

export interface EventTime { request_id: number; action: string; at: string }

export class KpiRepo extends BaseRepository {
  kpis(): Promise<KpiRow[]> {
    return this.all<KpiRow>("SELECT * FROM kpis ORDER BY sort");
  }

  baselines(): Promise<StageBaselineRow[]> {
    return this.all<StageBaselineRow>("SELECT * FROM stage_baselines ORDER BY sort");
  }

  /** Raw material for computed KPIs: when each action happened on each request. */
  eventTimes(): Promise<EventTime[]> {
    return this.all<EventTime>("SELECT request_id, action, at FROM request_events ORDER BY request_id, at, id");
  }

  async setManualValue(code: string, value: string | null): Promise<void> {
    await this.run("UPDATE kpis SET manual_value = ? WHERE code = ?", value, code);
  }

  async setBaselineHours(stage: string, hours: number): Promise<void> {
    await this.run("UPDATE stage_baselines SET manual_hours = ? WHERE stage = ?", hours, stage);
  }
}
