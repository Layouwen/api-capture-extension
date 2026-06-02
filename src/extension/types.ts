export type HeaderMap = Record<string, string>;

export interface CapturedBody {
  value: string;
  size: number;
  truncated: boolean;
  omitted?: boolean;
  note?: string;
}

export interface CapturedRequest {
  source: "api-capture-extension";
  kind: "captured-request";
  requestUrl: string;
  method: string;
  status: number | null;
  durationMs: number;
  requestHeaders: HeaderMap;
  requestQuery: Record<string, string | string[]>;
  requestBody: CapturedBody | null;
  responseHeaders: HeaderMap;
  responseBody: CapturedBody | null;
  contentType: string;
  createdAt: number;
  error: string | null;
}

export interface StoredRequest extends CapturedRequest {
  id: string;
  tabId: number | null;
  pageUrl: string;
}

export type ExtensionMessage =
  | { type: "CAPTURE_REQUEST"; payload: CapturedRequest; pageUrl: string }
  | { type: "GET_REQUESTS" }
  | { type: "CLEAR_REQUESTS" }
  | { type: "GET_CAPTURE_ENABLED" }
  | { type: "SET_CAPTURE_ENABLED"; enabled: boolean };

export type ExtensionResponse =
  | { ok: true; data?: unknown }
  | { ok: false; error: string };
