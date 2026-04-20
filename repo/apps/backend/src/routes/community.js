import { registerCommunityContentRoutes } from "./community/contentRoutes.js";
import { registerCommunityEngagementRoutes } from "./community/engagementRoutes.js";
import { registerCommunityModerationRoutes } from "./community/moderationRoutes.js";

export async function communityRoutes(app) {
  registerCommunityContentRoutes(app);
  registerCommunityEngagementRoutes(app);
  registerCommunityModerationRoutes(app);
}
