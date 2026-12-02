import { signAccessToken } from "../helpers/jwt";
import * as UserModel from "../model/userModel";
import type { UserListItem } from "../model/userModel";
import type { CurrentUserIdentity } from "../types/auth";

export interface LoginResult {
  token: string;
  user: Omit<CurrentUserIdentity, "apiKeyId"> & { role: string };
}

export interface LoginUserList {
  enabled: boolean;
  users: Array<
    Pick<UserListItem, "userId" | "name" | "email" | "teamName" | "role">
  >;
}

export async function loginWithEmail(email: string): Promise<LoginResult | null> {
  const identity = await UserModel.findActiveUserByEmail(email);
  if (!identity) {
    return null;
  }
  const token = signAccessToken(identity);
  return {
    token,
    user: {
      ...identity,
      role: identity.teamName,
    },
  };
}

export async function listUsers(): Promise<LoginUserList> {
  const users = await UserModel.listUsersForLogin();
  return {
    enabled: users.length > 0,
    users: users.map(({ userId, name, email, teamName, role }) => ({
      userId,
      name,
      email,
      teamName,
      role,
    })),
  };
}
