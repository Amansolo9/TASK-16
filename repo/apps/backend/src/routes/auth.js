import { registerAuthAdminRoutes } from "./auth/adminRoutes.js";
import { registerAuthPublicRoutes } from "./auth/publicRoutes.js";
import { registerAuthSessionRoutes } from "./auth/sessionRoutes.js";

export async function authRoutes(app) {
  registerAuthPublicRoutes(app);
  registerAuthSessionRoutes(app);
  registerAuthAdminRoutes(app);
}
