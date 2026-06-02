import type { CapturedBody, CapturedRequest, HeaderMap } from "./types";

const SOURCE = "api-capture-extension";
const MAX_BODY_CHARS = 1_000_000;

const readSettings = () => ({
  enabled: (() => {
    try {
      return window.localStorage.getItem("api-capture-enabled") !== "false";
    } catch {
      return true;
    }
  })()
});

const toBody = (value: unknown): CapturedBody | null => {
  if (value === undefined || value === null) {
    return null;
  }

  let text: string;
  if (typeof value === "string") {
    text = value;
  } else if (value instanceof URLSearchParams) {
    text = value.toString();
  } else if (value instanceof FormData) {
    text = JSON.stringify(
      Array.from(value.entries()).map(([key, entry]) => [
        key,
        typeof entry === "string"
          ? entry
          : {
              name: entry.name,
              type: entry.type,
              size: entry.size
            }
      ])
    );
  } else if (value instanceof Blob) {
    return {
      value: "",
      size: value.size,
      truncated: false,
      omitted: true,
      note: `Blob body omitted (${value.type || "unknown type"})`
    };
  } else if (value instanceof ArrayBuffer) {
    return {
      value: "",
      size: value.byteLength,
      truncated: false,
      omitted: true,
      note: "ArrayBuffer body omitted"
    };
  } else {
    try {
      text = JSON.stringify(value);
    } catch {
      text = String(value);
    }
  }

  return {
    value: text.length > MAX_BODY_CHARS ? text.slice(0, MAX_BODY_CHARS) : text,
    size: text.length,
    truncated: text.length > MAX_BODY_CHARS
  };
};

const headersToObject = (headers: Headers | HeaderMap | undefined | null): HeaderMap => {
  if (!headers) {
    return {};
  }

  if (headers instanceof Headers) {
    return Object.fromEntries(headers.entries());
  }

  if (Array.isArray(headers)) {
    return Object.fromEntries(headers);
  }

  return { ...headers };
};

const parseQuery = (url: string): Record<string, string | string[]> => {
  try {
    const params = new URL(url, window.location.href).searchParams;
    const query: Record<string, string | string[]> = {};
    params.forEach((value, key) => {
      const current = query[key];
      if (Array.isArray(current)) {
        current.push(value);
      } else if (current !== undefined) {
        query[key] = [current, value];
      } else {
        query[key] = value;
      }
    });
    return query;
  } catch {
    return {};
  }
};

const postCapture = (payload: CapturedRequest) => {
  if (!readSettings().enabled) {
    return;
  }
  window.postMessage({ source: SOURCE, kind: "captured-request", payload }, "*");
};

const requestUrlFromInput = (input: RequestInfo | URL): string => {
  if (input instanceof Request) {
    return input.url;
  }
  return String(input);
};

const methodFromInput = (input: RequestInfo | URL, init?: RequestInit): string => {
  if (init?.method) {
    return init.method.toUpperCase();
  }
  if (input instanceof Request) {
    return input.method.toUpperCase();
  }
  return "GET";
};

const headersFromInput = (input: RequestInfo | URL, init?: RequestInit): HeaderMap => {
  const requestHeaders = input instanceof Request ? headersToObject(input.headers) : {};
  const initHeaders = headersToObject(init?.headers as Headers | HeaderMap | undefined);
  return { ...requestHeaders, ...initHeaders };
};

const bodyFromInput = (input: RequestInfo | URL, init?: RequestInit): CapturedBody | null => {
  if (init?.body !== undefined) {
    return toBody(init.body);
  }
  if (input instanceof Request) {
    return toBody("[Request body is not readable from an existing Request instance]");
  }
  return null;
};

const patchFetch = () => {
  const originalFetch = window.fetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const startedAt = performance.now();
    const createdAt = Date.now();
    const requestUrl = requestUrlFromInput(input);
    const method = methodFromInput(input, init);
    const requestHeaders = headersFromInput(input, init);
    const requestBody = bodyFromInput(input, init);

    try {
      const response = await originalFetch(input, init);
      const contentType = response.headers.get("content-type") || "";
      let responseBody: CapturedBody | null = null;

      try {
        const text = await response.clone().text();
        responseBody = toBody(text);
      } catch (error) {
        responseBody = {
          value: "",
          size: 0,
          truncated: false,
          omitted: true,
          note: error instanceof Error ? error.message : "Response body is not readable"
        };
      }

      postCapture({
        source: SOURCE,
        kind: "captured-request",
        requestUrl,
        method,
        status: response.status,
        durationMs: Math.round(performance.now() - startedAt),
        requestHeaders,
        requestQuery: parseQuery(requestUrl),
        requestBody,
        responseHeaders: headersToObject(response.headers),
        responseBody,
        contentType,
        createdAt,
        error: null
      });

      return response;
    } catch (error) {
      postCapture({
        source: SOURCE,
        kind: "captured-request",
        requestUrl,
        method,
        status: null,
        durationMs: Math.round(performance.now() - startedAt),
        requestHeaders,
        requestQuery: parseQuery(requestUrl),
        requestBody,
        responseHeaders: {},
        responseBody: null,
        contentType: "",
        createdAt,
        error: error instanceof Error ? error.message : String(error)
      });
      throw error;
    }
  };
};

const patchXhr = () => {
  const OriginalXHR = window.XMLHttpRequest;
  const originalOpen = OriginalXHR.prototype.open;
  const originalSend = OriginalXHR.prototype.send;
  const originalSetRequestHeader = OriginalXHR.prototype.setRequestHeader;

  OriginalXHR.prototype.open = function open(method: string, url: string | URL) {
    Reflect.set(this, "__apiCaptureMethod", String(method).toUpperCase());
    Reflect.set(this, "__apiCaptureUrl", String(url));
    Reflect.set(this, "__apiCaptureHeaders", {});
    return originalOpen.apply(this, arguments as unknown as Parameters<typeof originalOpen>);
  };

  OriginalXHR.prototype.setRequestHeader = function setRequestHeader(header: string, value: string) {
    const headers = (Reflect.get(this, "__apiCaptureHeaders") || {}) as HeaderMap;
    headers[header] = value;
    Reflect.set(this, "__apiCaptureHeaders", headers);
    return originalSetRequestHeader.apply(this, arguments as unknown as Parameters<typeof originalSetRequestHeader>);
  };

  OriginalXHR.prototype.send = function send(body?: Document | XMLHttpRequestBodyInit | null) {
    const startedAt = performance.now();
    const createdAt = Date.now();
    const xhr = this;
    const method = (Reflect.get(xhr, "__apiCaptureMethod") || "GET") as string;
    const requestUrl = (Reflect.get(xhr, "__apiCaptureUrl") || "") as string;
    const requestHeaders = (Reflect.get(xhr, "__apiCaptureHeaders") || {}) as HeaderMap;
    const requestBody = toBody(body);

    const onLoadEnd = () => {
      let responseBody: CapturedBody | null = null;
      const responseType = String(xhr.responseType || "text");
      if (responseType === "" || responseType === "text" || responseType === "json") {
        try {
          responseBody = toBody(responseType === "json" ? JSON.stringify(xhr.response) : xhr.responseText);
        } catch (error) {
          responseBody = {
            value: "",
            size: 0,
            truncated: false,
            omitted: true,
            note: error instanceof Error ? error.message : "XHR response body is not readable"
          };
        }
      } else {
        responseBody = {
          value: "",
          size: 0,
          truncated: false,
          omitted: true,
          note: `${responseType} response omitted`
        };
      }

      postCapture({
        source: SOURCE,
        kind: "captured-request",
        requestUrl,
        method,
        status: xhr.status || null,
        durationMs: Math.round(performance.now() - startedAt),
        requestHeaders,
        requestQuery: parseQuery(requestUrl),
        requestBody,
        responseHeaders: parseRawHeaders(xhr.getAllResponseHeaders()),
        responseBody,
        contentType: xhr.getResponseHeader("content-type") || "",
        createdAt,
        error: null
      });
      xhr.removeEventListener("loadend", onLoadEnd);
    };

    xhr.addEventListener("loadend", onLoadEnd);
    return originalSend.apply(xhr, arguments as unknown as Parameters<typeof originalSend>);
  };
};

const parseRawHeaders = (raw: string): HeaderMap =>
  raw
    .trim()
    .split(/[\r\n]+/)
    .filter(Boolean)
    .reduce<HeaderMap>((headers, line) => {
      const separator = line.indexOf(":");
      if (separator > -1) {
        headers[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
      }
      return headers;
    }, {});

patchFetch();
patchXhr();
