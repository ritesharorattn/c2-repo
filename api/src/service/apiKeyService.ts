import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import * as ApiKeyModel from "../model/apiKeyModel";
import type { CurrentUserIdentity } from "../types/auth";

const API_KEY_PATTERN = /^ska_[A-Za-z0-9_-]{43}$/u;

export interface CreatedApiKey {
  id: string;
  apiKey: string;
}

function hashApiKey(apiKey: string): string {
  return createHash("sha256").update(apiKey, "utf8").digest("hex");
}

export async function authenticateApiKey(
  apiKey: string | undefined,
): Promise<CurrentUserIdentity | null> {
  if (!apiKey || !API_KEY_PATTERN.test(apiKey)) {
    return null;
  }

  const keyHash = hashApiKey(apiKey);
  const key = await ApiKeyModel.findByHash(keyHash);
  if (!key) {
    return null;
  }

  const suppliedDigest = Buffer.from(keyHash, "hex");
  const storedDigest = Buffer.from(key.keyHash, "hex");
  if (
    suppliedDigest.length !== storedDigest.length ||
    !timingSafeEqual(suppliedDigest, storedDigest) ||
    !key.isActive ||
    !key.userIsActive ||
    (key.expiresAt !== null && key.expiresAt.getTime() <= Date.now())
  ) {
    return null;
  }

  if (!(await ApiKeyModel.markUsed(key.id))) {
    return null;
  }

  return {
    userId: key.userId,
    teamId: key.teamId,
    apiKeyId: key.id,
    name: key.userName,
    email: key.email,
    teamName: key.teamName,
  };
}

export async function issueApiKey(
  identity: Omit<CurrentUserIdentity, "apiKeyId">,
  name: string | null,
): Promise<CreatedApiKey> {
  const apiKey = `ska_${randomBytes(32).toString("base64url")}`;
  const id = await ApiKeyModel.create(
    identity.userId,
    identity.teamId,
    hashApiKey(apiKey),
    name,
  );
  if (!id) {
    throw new Error("Unable to assign API key for this user");
  }
  return { id, apiKey };
}