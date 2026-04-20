import { registerFacilitiesAuditRoutes } from "./facilities/auditRoutes.js";
import { registerFacilitiesImportRoutes } from "./facilities/importRoutes.js";
import { registerFacilitiesRoomRoutes } from "./facilities/roomRoutes.js";
import { registerFacilitiesSchedulingRoutes } from "./facilities/schedulingRoutes.js";

export async function facilitiesRoutes(app) {
  registerFacilitiesRoomRoutes(app);
  registerFacilitiesSchedulingRoutes(app);
  registerFacilitiesAuditRoutes(app);
  registerFacilitiesImportRoutes(app);
}
