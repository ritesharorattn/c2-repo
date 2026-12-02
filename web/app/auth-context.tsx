"use client";

import { apiFetch } from "./lib/api-client";
import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type UserRole = "Admin" | "Engineering" | "HR" | "Finance";

export interface DemoUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  initials: string;
}

export interface DemoLoginUser {
  name: string;
  email: string;
  teamName: UserRole;
}

export interface ManagedUser extends DemoUser {
  status: "Active" | "Inactive";
  createdAt: string;
}

export const demoUsers: DemoUser[] = [
  {
    id: "demo-john",
    name: "John Smith",
    email: "john@company.com",
    role: "HR",
    initials: "JS",
  },
  {
    id: "demo-david",
    name: "David Wilson",
    email: "david@company.com",
    role: "Finance",
    initials: "DW",
  },
  {
    id: "demo-mike",
    name: "Mike Johnson",
    email: "mike@company.com",
    role: "Engineering",
    initials: "MJ",
  },
  {
    id: "demo-admin",
    name: "Admin User",
    email: "admin@company.com",
    role: "Admin",
    initials: "AU",
  },
];

interface LoginResponse {
  userId: string;
  name: string;
  email: string;
  teamName: UserRole;
  role: UserRole;
}

interface AuthContextValue {
  currentUser: DemoUser | null;
  isReady: boolean;
  users: ManagedUser[];
  login: (email: string) => Promise<void>;
  logout: () => Promise<void>;
  addUser: (user: ManagedUser) => void;
  updateUser: (id: string, updates: Partial<ManagedUser>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isUserRole(value: unknown): value is UserRole {
  return (
    value === "Admin" ||
    value === "Engineering" ||
    value === "HR" ||
    value === "Finance"
  );
}

function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

function parseLoginResponse(value: unknown): LoginResponse | null {
  if (
    !isRecord(value) ||
    typeof value.userId !== "string" ||
    typeof value.name !== "string" ||
    typeof value.email !== "string" ||
    !isUserRole(value.teamName) ||
    !isUserRole(value.role) ||
    value.role !== value.teamName
  ) {
    return null;
  }
  return {
    userId: value.userId,
    name: value.name,
    email: value.email,
    teamName: value.teamName,
    role: value.role,
  };
}

async function readLoginResponse(response: Response): Promise<LoginResponse> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The authentication service returned an invalid response.");
  }
  if (!response.ok) {
    throw new Error(
      isRecord(payload) && typeof payload.error === "string"
        ? payload.error
        : "Unable to sign in.",
    );
  }
  const identity = parseLoginResponse(payload);
  if (!identity) {
    throw new Error("The authentication service returned an invalid response.");
  }
  return identity;
}

function toDemoUser(identity: LoginResponse): DemoUser {
  return {
    id: identity.userId,
    name: identity.name,
    email: identity.email,
    role: identity.teamName,
    initials: getInitials(identity.name),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [currentUser, setCurrentUser] = useState<DemoUser | null>(null);
  const [isReady, setIsReady] = useState(false);
  const [users, setUsers] = useState<ManagedUser[]>(() =>
    demoUsers.map((user) => ({
      ...user,
      status: "Active",
      createdAt: "Dec 02, 2026",
    })),
  );

  useEffect(() => {
    let active = true;
    const restoreSession = async () => {
      try {
        const response = await apiFetch("/auth/me", {
          cache: "no-store",
        });
        if (response.ok) {
          const identity = await readLoginResponse(response);
          if (active) {
            setCurrentUser(toDemoUser(identity));
          }
        } else if (response.status !== 401) {
          throw new Error("Unable to restore the authenticated session.");
        }
      } catch (error) {
        console.error("Session restoration failed", {
          errorName: error instanceof Error ? error.name : "UnknownError",
        });
        if (active) {
          setCurrentUser(null);
        }
      } finally {
        if (active) {
          setIsReady(true);
        }
      }
    };
    void restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const login = async (email: string): Promise<void> => {
    const response = await apiFetch("/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ email }),
    });
    const identity = await readLoginResponse(response);
    setCurrentUser(toDemoUser(identity));
  };

  const addUser = (user: ManagedUser) => {
    setUsers((current) => [...current, user]);
  };

  const updateUser = (id: string, updates: Partial<ManagedUser>) => {
    setUsers((current) =>
      current.map((user) => (user.id === id ? { ...user, ...updates } : user)),
    );
    setCurrentUser((current) =>
      current?.id === id ? { ...current, ...updates } : current,
    );
  };

  const logout = async (): Promise<void> => {
    try {
      const response = await apiFetch("/auth/logout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        cache: "no-store",
        body: "{}",
      });
      if (!response.ok) {
        console.error("Logout request failed", { status: response.status });
      }
    } catch (error) {
      console.error("Logout request could not reach the server", {
        errorName: error instanceof Error ? error.name : "UnknownError",
      });
    } finally {
      setCurrentUser(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        isReady,
        users,
        login,
        logout,
        addUser,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
