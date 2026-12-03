/// <reference path="../types/express.d.ts" />

import type { NextFunction, Request, Response } from "express";
import { claimsToIdentity, verifyAccessToken } from "../helpers/jwt";
import { authenticateApiKey } from "../service/apiKeyService";
import { bearerToken, jwtCookieToken } from "./authentication";

function reject(response: Response): void {
  response.status(401).json({ error: "Unauthorized" });
}

/** `POST /ask` — team scope from `X-API-Key` only. */
export async function authenticateAskApiKey(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const apiKey = request.get("x-api-key")?.trim();
    if (!apiKey) {
      reject(response);
      return;
    }

    const identity = await authenticateApiKey(apiKey);
    if (!identity?.apiKeyId) {
      reject(response);
      return;
    }

    request.currentUser = identity;
    next();
  } catch (error) {
    console.error("Ask API key authentication failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ error: "Authentication service unavailable" });
  }
}

/** `POST /api/v1/ask` — browser session (`ska_session` cookie or Bearer JWT). */
export async function authenticateAskSession(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (request.get("x-api-key")?.trim()) {
      reject(response);
      return;
    }

    const jwtToken = jwtCookieToken(request) ?? bearerToken(request);
    if (!jwtToken) {
      reject(response);
      return;
    }

    const jwtClaims = verifyAccessToken(jwtToken);
    if (!jwtClaims) {
      reject(response);
      return;
    }

    request.currentUser = claimsToIdentity(jwtClaims, null);
    next();
  } catch (error) {
    console.error("Ask session authentication failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ error: "Authentication service unavailable" });
  }
}