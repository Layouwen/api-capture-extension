# API Capture Dashboard · 接口采集后台

A Chrome Manifest V3 extension built with Vue 3 and Tailwind. It intercepts `fetch` and `XMLHttpRequest` in the page context, captures URL, method, parameters, request/response headers and bodies, status codes, and timing, then stores them in local IndexedDB.

基于 Vue3、Tailwind 和 Chrome Manifest V3 的浏览器插件。插件会在页面上下文拦截 `fetch` 与 `XMLHttpRequest`，采集请求 URL、方法、参数、请求头、请求体、响应头、响应体、状态码和耗时，并保存到本地 IndexedDB。

## Development · 开发

```bash
npm install
npm run build
```

## Load the extension · 加载插件

1. Run `npm run build`.
2. Open the Chrome or Edge extensions page.
3. Enable Developer mode.
4. Choose “Load unpacked” and select this project’s `dist` folder.
5. Click the extension icon to open the in-extension dashboard.

1. 执行 `npm run build`。
2. 打开 Chrome 或 Edge 的扩展管理页。
3. 开启开发者模式。
4. 选择「加载已解压的扩展程序」，目录选择本项目的 `dist`。
5. 点击扩展图标打开插件内管理后台。

## Notes · 说明

- Captures business requests issued via page `fetch` and `XMLHttpRequest`.
- By default, full request/response headers and bodies are retained, including sensitive fields.
- The dashboard supports pausing capture, clearing records, and exporting filtered results.
- Request or response bodies larger than 1MB are truncated before storage.

- 采集范围以页面发出的 `fetch` 和 `XMLHttpRequest` 业务请求为主。
- 默认完整保留请求头、请求体、响应头和响应体，包括敏感字段。
- Dashboard 提供暂停采集、清空记录和导出当前过滤结果的能力。
- 单个请求体或响应体超过 1MB 时会截断保存，避免本地存储过大。
