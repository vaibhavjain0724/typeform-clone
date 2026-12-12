import type { ApiErrorBody } from "./types";

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8000";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly fields?: Record<string, string>;

  constructor(status: number, body: ApiErrorBody["error"] | undefined) {
    super(body?.message ?? "The server returned an unexpected response.");
    this.name = "ApiError";
    this.status = status;
    this.code = body?.code ?? "http_error";
    this.requestId = body?.request_id;
    this.fields = body?.fields;
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      ...init,
      headers: {
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError(0, {
      code: "network_error",
      message: "Could not connect to the server. Check your connection and try again.",
      request_id: "",
    });
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
    throw new ApiError(response.status, payload?.error);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function apiDownload(path: string, fallbackFilename: string): Promise<{ blob: Blob; filename: string }> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, { headers: { Accept: "text/csv" } });
  } catch {
    throw new ApiError(0, {
      code: "network_error",
      message: "Could not connect to the server. Check your connection and try again.",
      request_id: "",
    });
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
    throw new ApiError(response.status, payload?.error);
  }

  const disposition = response.headers.get("Content-Disposition") ?? "";
  const encodedFilename = disposition.match(/filename\*=UTF-8''([^;]+)/i)?.[1];
  const quotedFilename = disposition.match(/filename="([^\"]+)"/i)?.[1];
  const filename = encodedFilename ? decodeURIComponent(encodedFilename) : quotedFilename ?? fallbackFilename;
  return { blob: await response.blob(), filename };
}
