<script setup lang="ts">
import {
  ArrowDownToLine,
  CheckCircle2,
  Clipboard,
  Database,
  FileJson,
  Filter,
  Pause,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
  XCircle
} from "lucide-vue-next";
import { computed, onMounted, ref } from "vue";
import type { CapturedBody, ExtensionMessage, ExtensionResponse, HeaderMap, StoredRequest } from "../extension/types";

type StatusFilter = "all" | "success" | "error" | "pending";

const requests = ref<StoredRequest[]>([]);
const selected = ref<StoredRequest | null>(null);
const loading = ref(false);
const error = ref("");
const search = ref("");
const domain = ref("all");
const method = ref("all");
const status = ref<StatusFilter>("all");
const captureEnabled = ref(true);
const copied = ref("");

const sendMessage = <T>(message: ExtensionMessage) =>
  new Promise<T>((resolve, reject) => {
    chrome.runtime.sendMessage(message, (response?: ExtensionResponse) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      if (!response?.ok) {
        reject(new Error(response?.error || "Extension message failed"));
        return;
      }
      resolve(response.data as T);
    });
  });

const loadRequests = async () => {
  loading.value = true;
  error.value = "";
  try {
    requests.value = await sendMessage<StoredRequest[]>({ type: "GET_REQUESTS" });
    if (selected.value) {
      selected.value = requests.value.find((item) => item.id === selected.value?.id) ?? null;
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : String(err);
  } finally {
    loading.value = false;
  }
};

const loadSettings = async () => {
  captureEnabled.value = await sendMessage<boolean>({ type: "GET_CAPTURE_ENABLED" });
};

const setCaptureEnabled = async () => {
  captureEnabled.value = await sendMessage<boolean>({
    type: "SET_CAPTURE_ENABLED",
    enabled: !captureEnabled.value
  });
};

const clearAll = async () => {
  if (!window.confirm("确定清空所有已采集接口记录？")) {
    return;
  }
  await sendMessage<void>({ type: "CLEAR_REQUESTS" });
  requests.value = [];
  selected.value = null;
};

const domains = computed(() => {
  const values = new Set<string>();
  requests.value.forEach((item) => {
    values.add(getHostname(item.requestUrl));
  });
  return Array.from(values).sort();
});

const methods = computed(() => {
  const values = new Set<string>();
  requests.value.forEach((item) => values.add(item.method));
  return Array.from(values).sort();
});

const filteredRequests = computed(() => {
  const term = search.value.trim().toLowerCase();
  return requests.value.filter((item) => {
    const hostMatch = domain.value === "all" || getHostname(item.requestUrl) === domain.value;
    const methodMatch = method.value === "all" || item.method === method.value;
    const statusMatch =
      status.value === "all" ||
      (status.value === "success" && item.status !== null && item.status >= 200 && item.status < 400) ||
      (status.value === "error" && (item.error || item.status === null || item.status >= 400)) ||
      (status.value === "pending" && item.status === null && !item.error);
    const termMatch =
      !term ||
      item.requestUrl.toLowerCase().includes(term) ||
      item.pageUrl.toLowerCase().includes(term) ||
      item.method.toLowerCase().includes(term) ||
      String(item.status ?? "").includes(term);
    return hostMatch && methodMatch && statusMatch && termMatch;
  });
});

const totalErrors = computed(() => requests.value.filter((item) => item.error || (item.status ?? 0) >= 400).length);
const avgDuration = computed(() => {
  if (!requests.value.length) {
    return 0;
  }
  return Math.round(requests.value.reduce((sum, item) => sum + item.durationMs, 0) / requests.value.length);
});

const exportFiltered = () => {
  const content = JSON.stringify(filteredRequests.value, null, 2);
  const url = URL.createObjectURL(new Blob([content], { type: "application/json;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `api-capture-${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  link.click();
  URL.revokeObjectURL(url);
};

const copyRecord = async (item: StoredRequest) => {
  await navigator.clipboard.writeText(JSON.stringify(item, null, 2));
  copied.value = item.id;
  window.setTimeout(() => {
    if (copied.value === item.id) {
      copied.value = "";
    }
  }, 1600);
};

const getHostname = (url: string) => {
  try {
    return new URL(url, "http://unknown.local").hostname;
  } catch {
    return "unknown";
  }
};

const getPath = (url: string) => {
  try {
    const parsed = new URL(url, "http://unknown.local");
    return `${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
};

const formatTime = (timestamp: number) =>
  new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(timestamp);

const formatBody = (body: CapturedBody | null) => {
  if (!body) {
    return "无内容";
  }
  if (body.omitted) {
    return body.note || "内容已省略";
  }
  return formatMaybeJson(body.value);
};

const formatMaybeJson = (value: unknown) => {
  if (value === null || value === undefined || value === "") {
    return "无内容";
  }
  if (typeof value !== "string") {
    return JSON.stringify(value, null, 2);
  }
  try {
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch {
    return value;
  }
};

const formatHeaders = (headers: HeaderMap) => {
  const entries = Object.entries(headers);
  if (!entries.length) {
    return "无内容";
  }
  return entries.map(([key, value]) => `${key}: ${value}`).join("\n");
};

const statusClass = (item: StoredRequest) => {
  if (item.error || item.status === null || item.status >= 400) {
    return "bg-red-50 text-red-700 ring-red-200";
  }
  if (item.status >= 300) {
    return "bg-amber-50 text-amber-700 ring-amber-200";
  }
  return "bg-emerald-50 text-emerald-700 ring-emerald-200";
};

const methodClass = (value: string) => {
  const map: Record<string, string> = {
    GET: "bg-sky-50 text-sky-700 ring-sky-200",
    POST: "bg-emerald-50 text-emerald-700 ring-emerald-200",
    PUT: "bg-violet-50 text-violet-700 ring-violet-200",
    PATCH: "bg-amber-50 text-amber-700 ring-amber-200",
    DELETE: "bg-red-50 text-red-700 ring-red-200"
  };
  return map[value] || "bg-neutral-100 text-neutral-700 ring-neutral-200";
};

onMounted(async () => {
  await Promise.all([loadRequests(), loadSettings()]);
});
</script>

<template>
  <main class="min-h-screen bg-[#f6f7f9]">
    <header class="border-b border-neutral-200 bg-white">
      <div class="mx-auto flex max-w-[1500px] items-center justify-between px-6 py-4">
        <div class="flex items-center gap-3">
          <div class="flex h-10 w-10 items-center justify-center rounded-md bg-neutral-900 text-white">
            <Database :size="20" />
          </div>
          <div>
            <h1 class="text-xl font-semibold tracking-normal text-neutral-950">
              API Capture Dashboard · 接口采集后台
            </h1>
            <p class="text-sm text-neutral-500">
              Records fetch / XHR requests and responses locally. 本地记录 fetch / XHR 请求与响应内容
            </p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button
            class="inline-flex h-10 items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            title="刷新记录"
            @click="loadRequests"
          >
            <RefreshCw :size="16" :class="{ 'animate-spin': loading }" />
            刷新
          </button>
          <button
            class="inline-flex h-10 items-center gap-2 rounded-md border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-700 hover:bg-neutral-50"
            title="导出当前过滤结果"
            @click="exportFiltered"
          >
            <ArrowDownToLine :size="16" />
            导出
          </button>
          <button
            class="inline-flex h-10 items-center gap-2 rounded-md border border-red-200 bg-white px-3 text-sm font-medium text-red-700 hover:bg-red-50"
            title="清空所有记录"
            @click="clearAll"
          >
            <Trash2 :size="16" />
            清空
          </button>
        </div>
      </div>
    </header>

    <section class="mx-auto max-w-[1500px] px-6 py-5">
      <div class="mb-5 grid grid-cols-4 gap-3">
        <div class="rounded-md border border-neutral-200 bg-white p-4">
          <div class="text-sm text-neutral-500">总记录</div>
          <div class="mt-2 text-2xl font-semibold text-neutral-950">{{ requests.length }}</div>
        </div>
        <div class="rounded-md border border-neutral-200 bg-white p-4">
          <div class="text-sm text-neutral-500">当前筛选</div>
          <div class="mt-2 text-2xl font-semibold text-neutral-950">{{ filteredRequests.length }}</div>
        </div>
        <div class="rounded-md border border-neutral-200 bg-white p-4">
          <div class="text-sm text-neutral-500">错误请求</div>
          <div class="mt-2 text-2xl font-semibold text-red-700">{{ totalErrors }}</div>
        </div>
        <div class="rounded-md border border-neutral-200 bg-white p-4">
          <div class="text-sm text-neutral-500">平均耗时</div>
          <div class="mt-2 text-2xl font-semibold text-neutral-950">{{ avgDuration }}ms</div>
        </div>
      </div>

      <div class="mb-5 flex items-center justify-between rounded-md border border-neutral-200 bg-white p-3">
        <div class="flex items-center gap-2 text-sm text-neutral-600">
          <component :is="captureEnabled ? CheckCircle2 : XCircle" :size="18" :class="captureEnabled ? 'text-emerald-600' : 'text-red-600'" />
          <span>{{ captureEnabled ? "采集已开启，敏感请求头和字段会完整保留在本地。" : "采集已关闭，已打开页面会同步停止记录。" }}</span>
        </div>
        <button
          class="inline-flex h-9 items-center gap-2 rounded-md bg-neutral-900 px-3 text-sm font-medium text-white hover:bg-neutral-700"
          title="切换采集状态"
          @click="setCaptureEnabled"
        >
          <component :is="captureEnabled ? Pause : Play" :size="15" />
          {{ captureEnabled ? "暂停采集" : "开启采集" }}
        </button>
      </div>

      <div v-if="error" class="mb-5 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
        {{ error }}
      </div>

      <div class="grid grid-cols-[minmax(0,1fr)_480px] gap-5">
        <section class="overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div class="border-b border-neutral-200 p-4">
            <div class="flex items-center gap-3">
              <div class="relative min-w-0 flex-1">
                <Search class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" :size="16" />
                <input
                  v-model="search"
                  class="h-10 w-full rounded-md border border-neutral-300 bg-white pl-9 pr-3 text-sm outline-none focus:border-neutral-900"
                  placeholder="搜索 URL、页面、方法或状态码"
                />
              </div>
              <div class="inline-flex h-10 items-center gap-2 text-sm text-neutral-500">
                <Filter :size="16" />
                过滤
              </div>
              <select v-model="domain" class="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm outline-none">
                <option value="all">全部域名</option>
                <option v-for="item in domains" :key="item" :value="item">{{ item }}</option>
              </select>
              <select v-model="method" class="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm outline-none">
                <option value="all">全部方法</option>
                <option v-for="item in methods" :key="item" :value="item">{{ item }}</option>
              </select>
              <select v-model="status" class="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm outline-none">
                <option value="all">全部状态</option>
                <option value="success">成功</option>
                <option value="error">错误</option>
                <option value="pending">无状态</option>
              </select>
            </div>
          </div>

          <div class="max-h-[calc(100vh-320px)] overflow-auto">
            <table class="w-full table-fixed border-collapse text-left text-sm">
              <thead class="sticky top-0 bg-neutral-50 text-xs uppercase text-neutral-500">
                <tr>
                  <th class="w-24 px-4 py-3 font-medium">Method</th>
                  <th class="w-24 px-4 py-3 font-medium">Status</th>
                  <th class="px-4 py-3 font-medium">Request</th>
                  <th class="w-24 px-4 py-3 font-medium">Time</th>
                  <th class="w-24 px-4 py-3 font-medium">Cost</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-neutral-100">
                <tr
                  v-for="item in filteredRequests"
                  :key="item.id"
                  class="cursor-pointer hover:bg-neutral-50"
                  :class="{ 'bg-neutral-50': selected?.id === item.id }"
                  @click="selected = item"
                >
                  <td class="px-4 py-3">
                    <span class="inline-flex rounded px-2 py-1 text-xs font-semibold ring-1" :class="methodClass(item.method)">
                      {{ item.method }}
                    </span>
                  </td>
                  <td class="px-4 py-3">
                    <span class="inline-flex rounded px-2 py-1 text-xs font-semibold ring-1" :class="statusClass(item)">
                      {{ item.status ?? "ERR" }}
                    </span>
                  </td>
                  <td class="min-w-0 px-4 py-3">
                    <div class="truncate font-medium text-neutral-900">{{ getPath(item.requestUrl) }}</div>
                    <div class="truncate text-xs text-neutral-500">{{ getHostname(item.requestUrl) }}</div>
                  </td>
                  <td class="px-4 py-3 text-xs text-neutral-500">{{ formatTime(item.createdAt) }}</td>
                  <td class="px-4 py-3 text-neutral-700">{{ item.durationMs }}ms</td>
                </tr>
                <tr v-if="!filteredRequests.length">
                  <td colspan="5" class="px-4 py-16 text-center text-sm text-neutral-500">
                    暂无匹配记录
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <aside class="max-h-[calc(100vh-194px)] overflow-hidden rounded-md border border-neutral-200 bg-white">
          <div v-if="selected" class="flex h-full flex-col">
            <div class="flex items-start justify-between gap-3 border-b border-neutral-200 p-4">
              <div class="min-w-0">
                <div class="flex items-center gap-2">
                  <span class="rounded px-2 py-1 text-xs font-semibold ring-1" :class="methodClass(selected.method)">{{ selected.method }}</span>
                  <span class="rounded px-2 py-1 text-xs font-semibold ring-1" :class="statusClass(selected)">{{ selected.status ?? "ERR" }}</span>
                </div>
                <h2 class="mt-3 break-all text-base font-semibold text-neutral-950">{{ selected.requestUrl }}</h2>
              </div>
              <div class="flex shrink-0 gap-1">
                <button class="rounded-md p-2 text-neutral-500 hover:bg-neutral-100" title="复制记录" @click="copyRecord(selected)">
                  <Clipboard :size="16" />
                </button>
                <button class="rounded-md p-2 text-neutral-500 hover:bg-neutral-100" title="关闭详情" @click="selected = null">
                  <X :size="16" />
                </button>
              </div>
            </div>

            <div class="min-h-0 flex-1 overflow-auto p-4">
              <section class="mb-5">
                <h3 class="mb-2 text-xs font-semibold uppercase text-neutral-500">General</h3>
                <dl class="grid grid-cols-[112px_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm">
                  <dt class="text-neutral-500">页面</dt>
                  <dd class="break-all text-neutral-900">{{ selected.pageUrl }}</dd>
                  <dt class="text-neutral-500">耗时</dt>
                  <dd>{{ selected.durationMs }}ms</dd>
                  <dt class="text-neutral-500">Content-Type</dt>
                  <dd class="break-all">{{ selected.contentType || "无" }}</dd>
                  <dt class="text-neutral-500">错误</dt>
                  <dd class="break-all">{{ selected.error || "无" }}</dd>
                </dl>
              </section>

              <section class="mb-5">
                <h3 class="mb-2 text-xs font-semibold uppercase text-neutral-500">Request Query</h3>
                <pre class="rounded-md bg-neutral-950 p-3 font-mono text-xs leading-5 text-neutral-50">{{ formatMaybeJson(selected.requestQuery) }}</pre>
              </section>

              <section class="mb-5">
                <h3 class="mb-2 text-xs font-semibold uppercase text-neutral-500">Request Headers</h3>
                <pre class="rounded-md bg-neutral-950 p-3 font-mono text-xs leading-5 text-neutral-50">{{ formatHeaders(selected.requestHeaders) }}</pre>
              </section>

              <section class="mb-5">
                <div class="mb-2 flex items-center justify-between">
                  <h3 class="text-xs font-semibold uppercase text-neutral-500">Request Body</h3>
                  <span v-if="selected.requestBody?.truncated" class="text-xs text-amber-700">已截断 {{ selected.requestBody.size }} chars</span>
                </div>
                <pre class="rounded-md bg-neutral-950 p-3 font-mono text-xs leading-5 text-neutral-50">{{ formatBody(selected.requestBody) }}</pre>
              </section>

              <section class="mb-5">
                <h3 class="mb-2 text-xs font-semibold uppercase text-neutral-500">Response Headers</h3>
                <pre class="rounded-md bg-neutral-950 p-3 font-mono text-xs leading-5 text-neutral-50">{{ formatHeaders(selected.responseHeaders) }}</pre>
              </section>

              <section>
                <div class="mb-2 flex items-center justify-between">
                  <h3 class="text-xs font-semibold uppercase text-neutral-500">Response Body</h3>
                  <span v-if="selected.responseBody?.truncated" class="text-xs text-amber-700">已截断 {{ selected.responseBody.size }} chars</span>
                </div>
                <pre class="rounded-md bg-neutral-950 p-3 font-mono text-xs leading-5 text-neutral-50">{{ formatBody(selected.responseBody) }}</pre>
              </section>
            </div>

            <div v-if="copied === selected.id" class="border-t border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
              已复制 JSON 记录
            </div>
          </div>

          <div v-else class="flex h-full min-h-[560px] flex-col items-center justify-center px-8 text-center">
            <FileJson class="mb-4 text-neutral-300" :size="48" />
            <h2 class="text-base font-semibold text-neutral-900">选择一条接口记录</h2>
            <p class="mt-2 text-sm leading-6 text-neutral-500">详情会展示完整请求参数、请求头、响应头和响应体。</p>
          </div>
        </aside>
      </div>
    </section>
  </main>
</template>
