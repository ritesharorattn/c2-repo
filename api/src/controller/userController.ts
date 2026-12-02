import { Router } from "express";
import { authenticateRequest } from "../middleware/authentication";
import * as UserService from "../service/userService";

const userRouter = Router();
export const authRouter = Router();
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;
const JWT_COOKIE_NAME = "ska_session";
const JWT_COOKIE_MAX_AGE_SECONDS = 8 * 60 * 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mapLoginResponse(
  result: NonNullable<Awaited<ReturnType<typeof UserService.loginWithEmail>>>,
) {
  return {
    userId: result.user.userId,
    name: result.user.name,
    email: result.user.email,
    teamId: result.user.teamId,
    teamName: result.user.teamName,
    role: result.user.role,
  };
}

function serializeJwtCookie(token: string): string {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = isProduction ? "None" : "Lax";
  const secure = isProduction ? "; Secure" : "";
  return `${JWT_COOKIE_NAME}=${token}; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=${JWT_COOKIE_MAX_AGE_SECONDS}${secure}`;
}

function clearJwtCookie(): string {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = isProduction ? "None" : "Lax";
  const secure = isProduction ? "; Secure" : "";
  return `${JWT_COOKIE_NAME}=; HttpOnly; SameSite=${sameSite}; Path=/; Max-Age=0${secure}`;
}

userRouter.get("/", async (_request, response) => {
  console.log("Received request to list users");
  try {
    response.setHeader("cache-control", "no-store");
    response.json(await UserService.listUsers());
  } catch (error) {
    console.error("Unable to list users", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ error: "Authentication service unavailable" });
  }
});

authRouter.post("/login", async (request, response) => {
  const body: unknown = request.body;
  if (
    !isRecord(body) ||
    Object.keys(body).length !== 1 ||
    typeof body.email !== "string" ||
    body.email.length > 255 ||
    !EMAIL_PATTERN.test(body.email.trim())
  ) {
    response.status(400).json({ error: "A valid email is required" });
    return;
  }

  try {
    const result = await UserService.loginWithEmail(body.email);
    if (!result) {
      response.status(401).json({ error: "Invalid or inactive account" });
      return;
    }
    response.setHeader("set-cookie", serializeJwtCookie(result.token));
    response.setHeader("cache-control", "no-store");
    response.json(mapLoginResponse(result));
  } catch (error) {
    console.error("Login failed", {
      errorName: error instanceof Error ? error.name : "UnknownError",
    });
    response.status(503).json({ error: "Authentication service unavailable" });
  }
});

authRouter.post("/logout", (_request, response) => {
  response.setHeader("set-cookie", clearJwtCookie());
  response.setHeader("cache-control", "no-store");
  response.status(204).end();
});

authRouter.get("/me", authenticateRequest, (request, response) => {
  const currentUser = request.currentUser;
  if (!currentUser) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }
  response.setHeader("cache-control", "no-store");
  response.json({
    userId: currentUser.userId,
    name: currentUser.name,
    email: currentUser.email,
    teamId: currentUser.teamId,
    teamName: currentUser.teamName,
    role: currentUser.teamName,
    apiKeyId: currentUser.apiKeyId,
  });
});

export default userRouter;
