# 配合 vanilla-signal-query

`vanilla-signal-query` 指挥 `vanilla-request` 去干活（执行请求），把数据交给 `vanilla-signal` 去渲染。

`vanilla-signal-query` 只负责接收 所期望的成功的 异步响应数据，除非天塌了（请求一直失败，拿不到成功的响应数据）。

## 推荐写法

`vanilla-request` 只提供 `queryFn()`。

```ts
const profile = createQuery({
  client: queryClient,
  queryKey: ['profile'],
  staleTime: 60_000,
  queryFn: api.queryFn<Profile>('profile'),
});
```

## queryFn 的职责

`api.queryFn(input)` 会返回一个符合 `vanilla-signal-query` 预期的函数。

它会接收 query context，并把以下信息传给请求：

- `signal`：用于 query 超时、中断和请求取消。
- `meta`：用于业务自定义请求上下文。

```ts
const user = createQuery({
  client: queryClient,
  queryKey: ['user', userId],
  queryFn: api.queryFn<User>((context) => ({
    url: `users/${context.queryKey[1]}`,
    meta: {
      source: 'user-detail',
    },
  })),
});
```

## 拦截器恢复后的数据会进入 query

`queryFn()` 内部会调用当前请求实例的 `request()`。因此它会完整经过这个实例上的请求拦截器、响应处理、响应拦截器和错误拦截器。

如果请求过程中发生授权过期等错误，但错误拦截器最终返回了恢复后的 `RequestResult`，`queryFn()` 会把恢复结果中的 `data` 返回给 `createQuery`。

```txt
createQuery
  -> api.queryFn('profile')
  -> api.request('profile')
  -> response interceptor throws TOKEN_EXPIRED
  -> error interceptor refreshes token
  -> error interceptor returns replay RequestResult
  -> queryFn returns result.data
  -> createQuery caches and exposes final data
```

示例：

```ts
api.interceptors.error.use(async (error, event) => {
  if (
    isRequestError(error) &&
    event.phase === 'response' &&
    error.code === 'TOKEN_EXPIRED' &&
    event.request
  ) {
    await refreshToken();

    return api.send(event.request.input, {
      ...event.request.options,
      meta: {
        retried: true,
      },
    });
  }
});

const profile = createQuery({
  client: queryClient,
  queryKey: ['profile'],
  queryFn: api.queryFn<Profile>('profile'),
  staleTime: 60_000,
});
```

上例中，如果 token 刷新和原请求重放成功，`profile` query 会进入成功状态，并按 `staleTime` 和 query client 的缓存配置处理最终数据。

如果错误拦截器返回 `undefined`，或者 refresh token 也失败，请求错误会继续抛给 `createQuery`。这时 query 会进入错误状态，并由 `vanilla-signal-query` 的 `retry`、`timeout`、错误状态等机制继续处理。

## 能力边界

`vanilla-request` 不实现这些能力：

- 缓存
- staleTime
- 请求去重
- retry
- retryDelay
- timeout
- abort 状态
- invalidate
- prefetch
- 本地 mutate

这些能力属于 `vanilla-signal-query`。

## 缓存示例

```ts
const queryClient = createQueryClient({
  cache: {
    adapter: 'memory',
    options: {
      maxSize: 100,
      ttl: 10 * 60_000,
    },
  },
});

const orders = createQuery({
  client: queryClient,
  queryKey: ['orders'],
  staleTime: 30_000,
  queryFn: api.queryFn<Order[]>('orders'),
});
```

请求是否重新发出由 `vanilla-signal-query` 根据缓存和 stale 状态决定。

## 写操作后的刷新

写操作仍然直接使用 `api.post()`、`api.put()` 等方法。完成后通过 query client 失效或本地 mutate 更新状态。

```ts
const created = await api.post<Order>('orders', {
  amount: 128,
});

queryClient.invalidateQueries(['orders']);

orders.mutate((items = []) => [created, ...items], {
  staleTime: 30_000,
});
```
