import type { CurrentUserIdentity } from "./auth";

declare global {
  namespace Express {
    interface Request {
      currentUser?: CurrentUserIdentity;
    }
  }
}

export {};