export function getApiBaseUrl(): string {
  const publicBase =
    process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:4000";
  const internalBase =
    typeof window === "undefined" ? process.env.API_INTERNAL_URL?.trim() : "";
  const base = internalBase || publicBase;
  return base.replace(/\/$/, "");
}

export function apiUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${getApiBaseUrl()}${normalized}`;
}

export function apiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const headers = new Headers(init.headers);
  return fetch(apiUrl(path), {
    ...init,
    headers,
    mode: "cors",
    credentials: "include",
  });
}

export function authenticatedApiFetch(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  return apiFetch(path, init);
}
