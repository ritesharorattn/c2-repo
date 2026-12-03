/// <reference path="./types/express.d.ts" />

import { Router } from "express";
import {
  ApiKeyController,
  AskController,
  AskV1Controller,
  AuthController,
  DocumentController,
  UserController,
} from "./controller";

const router = Router();

router.get("/health", (_request, response) => {
  response.json({ status: "ok", service: "api" });
});

router.use("/auth", AuthController);
router.use("/api/v1/users", UserController);
router.use("/api/v1/api-keys", ApiKeyController);
router.use("/api/v1/documents", DocumentController);
router.use("/ask", AskController);
router.use("/api/v1/ask", AskV1Controller);

export default router;
