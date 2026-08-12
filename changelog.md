# Changelog

## 1.1.0

- feat: 为 `queryFn()` 补充 `QueryContext<TQueryKey>` 泛型，动态 `queryKey` 使用时类型更准确。
- feat: 新增 `onUploadProgress` 上传进度控制；常规请求继续使用 `fetch`，传入上传进度回调时自动切换到 `XMLHttpRequest`。
- refactor: 拆分 `src/` 源码结构，将类型、上下文构建、响应解析、拦截器、错误处理和传输层从单文件入口中拆出，提升后续维护性。
- fix: 配合新版 `vanilla-signal-query` 时推荐显式 `normalize: false`，避免 query 层二次归一化已由 `vanilla-request` 处理后的业务数据。
- test: 补充 `vanilla-signal-query` 集成和上传进度回归测试，覆盖缓存、取消信号、关闭默认归一化、XHR 自动切换、进度回调、拦截器复用和 `queryFn()` 上传场景。
- docs: 更新 README、中文 README、API 文档、query 集成文档和上传进度文档，明确 `vanilla-signal-query` 是可选集成目标、职责边界和 fetch/XHR 自动选择规则。
