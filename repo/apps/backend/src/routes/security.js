import { registerSecurityAuditRoutes } from "./security/auditRoutes.js";
import { registerSecurityCheckinRoutes } from "./security/checkinRoutes.js";
import { registerSecurityLookupRoutes } from "./security/lookupRoutes.js";

export async function securityRoutes(app) {
  registerSecurityLookupRoutes(app);
  registerSecurityCheckinRoutes(app);
  registerSecurityAuditRoutes(app);
}
