import { registerAdvisorReviewRoutes } from "./registration/advisorRoutes.js";
import { registerBindingRequestRoutes } from "./registration/bindingRequestRoutes.js";
import { registerRegistrationCatalogRoutes } from "./registration/catalogRoutes.js";
import { registerRegistrationLifecycleRoutes } from "./registration/lifecycleRoutes.js";
import { registerTeamRoutes } from "./registration/teamRoutes.js";

export async function registrationRoutes(app) {
  registerRegistrationCatalogRoutes(app);
  registerTeamRoutes(app);
  registerRegistrationLifecycleRoutes(app);
  registerBindingRequestRoutes(app);
  registerAdvisorReviewRoutes(app);
}
