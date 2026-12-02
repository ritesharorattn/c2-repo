/// <reference path="./types/express.d.ts" />

import { Router } from "express";
import { ApiKeyController, AuthController, UserController } from "./controller";

const router = Router();

router.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "api" });
});

router.use("/auth", AuthController);
router.use("/api/v1/users", UserController);
router.use("/api/v1/api-keys", ApiKeyController);

export default router;
