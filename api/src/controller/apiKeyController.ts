import { Router } from "express";
import { authenticateRequest } from "../middleware/authentication";
import { issueApiKey } from "../service/apiKeyService";

const apiKeyRouter = Router();

apiKeyRouter.use(authenticateRequest);

apiKeyRouter.post("/", async (request, response) => {
  const currentUser = request.currentUser;
  if (!currentUser) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }

  try {
    const created = await issueApiKey(currentUser, "UI assigned key");
    response.setHeader("cache-control", "no-store");
    response.status(201).json({
      id: created.id,
      apiKey: created.apiKey,
    });
  } catch (error) {
    console.error("API key assignment failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(500).json({ error: "Unable to assign API key" });
  }
});

export default apiKeyRouter;