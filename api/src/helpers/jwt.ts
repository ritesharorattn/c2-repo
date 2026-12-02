import jwt, { type SignOptions } from "jsonwebtoken";
import type { CurrentUserIdentity } from "../types/auth";

const DEFAULT_DEV_SECRET = "dev-only-change-JWT_SECRET-in-production";

export interface JwtUserClaims {
  userId: string;
  teamId: string;
  name: string;
  email: string;
  teamName: string;
}

function getSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret && secret.length >= 16) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production");
  }
  return DEFAULT_DEV_SECRET;
}

export function signAccessToken(identity: Omit<CurrentUserIdentity, "apiKeyId">): string {
  const payload: JwtUserClaims = {
    userId: identity.userId,
    teamId: identity.teamId,
    name: identity.name,
    email: identity.email,
    teamName: identity.teamName,
  };
  const expiresIn = (process.env.JWT_EXPIRES_IN ?? "8h") as SignOptions["expiresIn"];
  const options: SignOptions = { expiresIn, subject: identity.userId };
  return jwt.sign(payload, getSecret(), options);
}

export function verifyAccessToken(token: string): JwtUserClaims | null {
  try {
    const payload = jwt.verify(token, getSecret());
    if (typeof payload !== "object" || payload === null) {
      return null;
    }
    const record = payload as Record<string, unknown>;
    if (
      typeof record.userId !== "string" ||
      typeof record.teamId !== "string" ||
      typeof record.name !== "string" ||
      typeof record.email !== "string" ||
      typeof record.teamName !== "string"
    ) {
      return null;
    }
    return {
      userId: record.userId,
      teamId: record.teamId,
      name: record.name,
      email: record.email,
      teamName: record.teamName,
    };
  } catch {
    return null;
  }
}

export function claimsToIdentity(
  claims: JwtUserClaims,
  apiKeyId: string | null = null,
): CurrentUserIdentity {
  return { ...claims, apiKeyId };
}