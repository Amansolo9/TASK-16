import { closeAssetQueue } from "../services/assetRouteService.js";
import { registerAssetManageRoutes } from "./assets/manageRoutes.js";
import { registerAssetReadRoutes } from "./assets/readRoutes.js";
import { registerAssetUploadRoutes } from "./assets/uploadRoutes.js";

export async function assetRoutes(app) {
  app.addHook("onClose", async () => {
    await closeAssetQueue();
  });

  registerAssetUploadRoutes(app);
  registerAssetReadRoutes(app);
  registerAssetManageRoutes(app);
}
