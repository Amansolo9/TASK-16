import { registerSearchAdminRoutes } from "./search/adminRoutes.js";
import { registerSearchQueryRoutes } from "./search/queryRoutes.js";

export async function searchRoutes(app) {
  registerSearchQueryRoutes(app);
  registerSearchAdminRoutes(app);
}
