/// <reference path="../types/express.d.ts" />

import type { NextFunction, Request, Response } from "express";
import { claimsToIdentity, verifyAccessToken } from "../helpers/jwt";
import { authenticateApiKey } from "../service/apiKeyService";

function reject(response: Response): void {
  response.status(401).json({ error: "Unauthorized" });
}

function bearerToken(request: Request): string | null {
  const header = request.get("authorization");
  if (!header || !/^Bearer\s+/iu.test(header)) {
    return null;
  }
  const token = header.replace(/^Bearer\s+/iu, "").trim();
  return token.length > 0 ? token : null;
}

function jwtCookieToken(request: Request): string | null {
  const cookieHeader = request.get("cookie");
  if (!cookieHeader) {
    return null;
  }
  const cookie = cookieHeader
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("ska_session="));
  if (!cookie) {
    return null;
  }
  const token = cookie.slice("ska_session=".length);
  return /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/u.test(token)
    ? token
    : null;
}

export async function authenticateRequest(
  request: Request,
  response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const apiKey = request.get("x-api-key") ?? undefined;
    const apiKeyUser = apiKey ? await authenticateApiKey(apiKey) : null;
    if (apiKey && !apiKeyUser) {
      reject(response);
      return;
    }

    const jwtToken = bearerToken(request) ?? jwtCookieToken(request);
    const jwtClaims = jwtToken ? verifyAccessToken(jwtToken) : null;
    if (jwtToken && !jwtClaims) {
      reject(response);
      return;
    }

    const jwtUser = jwtClaims
      ? claimsToIdentity(jwtClaims, apiKeyUser?.apiKeyId ?? null)
      : null;

    if (!apiKeyUser && !jwtUser) {
      reject(response);
      return;
    }

    request.currentUser = jwtUser ?? apiKeyUser ?? undefined;
    next();
  } catch (error) {
    console.error("Request authentication failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ error: "Authentication service unavailable" });
  }
}