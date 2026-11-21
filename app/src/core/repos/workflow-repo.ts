import { BaseRepository } from "../db";
import type { StatusRow, TransitionRow, WorkflowStepRow } from "../types";

export class WorkflowRepo extends BaseRepository {
  statuses(): Promise<StatusRow[]> {
    return this.all<StatusRow>("SELECT * FROM statuses ORDER BY sort");
  }

  steps(): Promise<WorkflowStepRow[]> {
    return this.all<WorkflowStepRow>("SELECT * FROM workflow_steps ORDER BY no");
  }

  transitions(): Promise<TransitionRow[]> {
    return this.all<TransitionRow>("SELECT * FROM transitions ORDER BY sort");
  }
}
