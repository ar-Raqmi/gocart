import { AuditRepo } from "./audit-repo";
import { KpiRepo } from "./kpi-repo";
import { RequestRepo } from "./request-repo";
import { SettingsRepo } from "./settings-repo";
import { StockRepo } from "./stock-repo";
import { TableGateway } from "./table-gateway";
import { UserRepo } from "./user-repo";
import { WorkflowRepo } from "./workflow-repo";

export interface Repos {
  users: UserRepo; stock: StockRepo; requests: RequestRepo; settings: SettingsRepo; workflow: WorkflowRepo;
  kpi: KpiRepo; audit: AuditRepo; tables: TableGateway;
}

export function createRepos(db: D1Database): Repos {
  return {
    users: new UserRepo(db), stock: new StockRepo(db), requests: new RequestRepo(db), settings: new SettingsRepo(db),
    workflow: new WorkflowRepo(db), kpi: new KpiRepo(db), audit: new AuditRepo(db), tables: new TableGateway(db),
  };
}

export { AuditRepo, KpiRepo, RequestRepo, SettingsRepo, StockRepo, TableGateway, UserRepo, WorkflowRepo };
