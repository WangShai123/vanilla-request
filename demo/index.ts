import { createQuery, createQueryClient } from 'vanilla-signal-query';
import { createSignal, createEffect } from 'vanilla-signal';

import {
  createRequest,
  createRequestError,
  isRequestError,
} from '../src/index.ts';

interface ApiEnvelope<T> {
  data?: T;
  code?: string;
  message?: string;
  success: boolean;
}

interface Profile {
  id: number;
  name: string;
  plan: string;
}

interface Order {
  amount: number;
  customer: string;
  id: number;
  status: string;
}

interface AuthTokens {
  refreshToken: string;
  token: string;
}

const [token, setToken] = createSignal('tok-01');
const [jwtToken, setJwtToken] = createSignal('jwt-access-expired');
const [jwtRefreshToken, setJwtRefreshToken] = createSignal('jwt-refresh-live');
const [requestCount, setRequestCount] = createSignal(0);
const [logs, setLogs] = createSignal<string[]>([]);
let jwtRefreshTask: Promise<AuthTokens> | null = null;

const queryClient = createQueryClient({
  cache: {
    adapter: 'memory',
    options: {
      maxSize: 30,
      ttl: 5 * 60_000,
    },
  },
});

const api = createRequest({
  baseURL: 'https://demo.local/api/',
  fetch: createDemoFetch(),
  headers: () => ({
    Authorization: `Bearer ${token()}`,
    'X-Client': 'vanilla-request-demo',
  }),
  searchParams: {
    locale: 'zh-CN',
  },
  validateStatus: () => true,
});

const jwtApi = createRequest({
  baseURL: 'https://demo.local/jwt/',
  fetch: createJwtDemoFetch(),
  headers: () => ({
    Authorization: `Bearer ${jwtToken()}`,
  }),
  validateStatus: () => true,
});

api.interceptors.request.use((context) => {
  appendLog(`${context.method} ${context.url.toString()}`);
});

api.interceptors.response.use((result) => {
  const envelope = result.data as ApiEnvelope<unknown>;

  if (envelope && envelope.success === false) {
    throw createRequestError(envelope.message ?? 'Business Error', {
      code: envelope.code,
      data: envelope,
      request: result.request,
      response: result.response,
      status: result.response.status,
      statusText: result.response.statusText,
    });
  }

  if (envelope && Object.prototype.hasOwnProperty.call(envelope, 'data')) {
    return envelope.data;
  }
});

api.interceptors.error.use((error, event) => {
  if (isRequestError(error)) {
    appendLog(
      `ERROR ${event.phase} ${error.code ?? error.status}: ${error.message}`
    );
  } else if (error instanceof Error) {
    appendLog(`ERROR ${event.phase} ${error.name}: ${error.message}`);
  }
});

jwtApi.interceptors.request.use((context) => {
  appendLog(`JWT ${context.method} ${context.url.toString()}`);
});

jwtApi.interceptors.response.use((result) => {
  const envelope = result.data as ApiEnvelope<unknown>;

  if (envelope?.success !== false) {
    return Object.prototype.hasOwnProperty.call(envelope, 'data')
      ? envelope.data
      : envelope;
  }

  throw createRequestError(envelope.message ?? 'Business Error', {
    code: envelope.code,
    data: envelope,
    request: result.request,
    response: result.response,
    status: result.response.status,
    statusText: result.response.statusText,
  });
});

jwtApi.interceptors.error.use(async (error, event) => {
  if (!isRequestError(error) || event.phase !== 'response') return;

  const request = event.request;
  if (!request) return;

  if (
    error.code === 'TOKEN_EXPIRED' &&
    request.input !== 'auth/refresh' &&
    !(request.meta as { retried?: boolean } | undefined)?.retried
  ) {
    const tokens = await refreshJwtToken();
    setJwtToken(tokens.token);
    setJwtRefreshToken(tokens.refreshToken);
    appendLog('JWT access token 已自动刷新，正在重放原请求');

    return jwtApi.send(request.input, {
      ...request.options,
      meta: {
        ...(typeof request.meta === 'object' && request.meta
          ? request.meta
          : {}),
        retried: true,
      },
    });
  }
});

const profileQuery = createQuery<Profile>({
  client: queryClient,
  keepPreviousData: true,
  normalize: false,
  queryFn: api.queryFn<Profile>('profile'),
  queryKey: ['profile'],
  retry: 0,
  staleTime: 20_000,
});

const ordersQuery = createQuery<Order[]>({
  client: queryClient,
  keepPreviousData: true,
  normalize: false,
  queryFn: api.queryFn<Order[]>('orders'),
  queryKey: ['orders'],
  staleTime: 15_000,
});

const tokenInput = mustGet<HTMLInputElement>('tokenInput');
const profileStatus = mustGet('profileStatus');
const profileName = mustGet('profileName');
const profilePlan = mustGet('profilePlan');
const requestCountNode = mustGet('requestCount');
const ordersBody = mustGet<HTMLTableSectionElement>('ordersBody');
const errorStatus = mustGet('errorStatus');
const rawStatus = mustGet('rawStatus');
const rawText = mustGet('rawText');
const jwtStatus = mustGet('jwtStatus');
const jwtTokenNode = mustGet('jwtToken');
const jwtRefreshTokenNode = mustGet('jwtRefreshToken');
const logNode = mustGet('log');

tokenInput.value = token();
tokenInput.addEventListener('input', () => {
  setToken(tokenInput.value.trim());
  appendLog('授权 token 已更新');
});

mustGet('refreshProfile').addEventListener('click', () => {
  void profileQuery.refetch();
});

mustGet('abortProfile').addEventListener('click', () => {
  profileQuery.abort();
  appendLog('客户概览请求已中断');
});

mustGet('reloadOrders').addEventListener('click', () => {
  void ordersQuery.reload();
});

mustGet('createOrder').addEventListener('click', async () => {
  const created = await api.post<Order>('orders', {
    amount: 268,
    customer: '新客户',
  });
  queryClient.invalidateQueries(['orders']);
  ordersQuery.mutate((orders = []) => [created, ...orders], {
    staleTime: 15_000,
  });
  appendLog(`订单 #${created.id} 已写入本地 query 状态`);
});

mustGet('loadSecret').addEventListener('click', async () => {
  errorStatus.innerHTML = '<span class="badge">请求中</span>';

  try {
    await api.get('secret');
    errorStatus.innerHTML = '<span class="badge">访问成功</span>';
  } catch (error) {
    if (isRequestError(error)) {
      errorStatus.innerHTML = `<span class="badge error">${error.code}: ${error.message}</span>`;
    }
  }
});

mustGet('loadRaw').addEventListener('click', async () => {
  rawStatus.innerHTML = '<span class="badge">请求中</span>';

  try {
    const data = await api.get<string>('raw-profile', {
      transformResponse: (_data, context) => context.rawData,
    });
    rawText.textContent = data;
    rawStatus.innerHTML = '<span class="badge ok">已保留原始字符串</span>';
  } catch (error) {
    if (isRequestError(error)) {
      rawStatus.innerHTML = `<span class="badge error">${error.code}: ${error.message}</span>`;
    }
  }
});

mustGet('jwtLoad').addEventListener('click', async () => {
  jwtStatus.innerHTML = '<span class="badge">请求中</span>';

  try {
    const data = await jwtApi.get<Profile>('member');
    jwtStatus.innerHTML = `<span class="badge ok">${data.name} / ${data.plan}</span>`;
  } catch (error) {
    if (isRequestError(error)) {
      jwtStatus.innerHTML = `<span class="badge error">${error.code}: ${error.message}</span>`;
    }
  }
});

mustGet('jwtExpire').addEventListener('click', () => {
  setJwtToken('jwt-access-expired');
  appendLog('JWT access token 已手动设置为过期');
});

mustGet('jwtExpireRefresh').addEventListener('click', () => {
  setJwtRefreshToken('jwt-refresh-expired');
  setJwtToken('jwt-access-expired');
  appendLog('JWT refresh token 已手动设置为过期');
});

mustGet('clearLog').addEventListener('click', () => {
  setLogs([]);
});

createEffect(() => {
  requestCountNode.textContent = String(requestCount());
});

createEffect(() => {
  const profile = profileQuery();
  profileName.textContent = profile?.name ?? '-';
  profilePlan.textContent = profile?.plan ?? '-';
  profileStatus.innerHTML = renderStatus(profileQuery.state);
});

createEffect(() => {
  const orders = ordersQuery() ?? [];
  ordersBody.innerHTML = orders
    .map(
      (order) => `
        <tr>
          <td>#${order.id}</td>
          <td>${order.customer}</td>
          <td>¥${order.amount}</td>
          <td>${order.status}</td>
        </tr>
      `
    )
    .join('');
});

createEffect(() => {
  logNode.textContent = logs().join('\n');
  logNode.scrollTop = logNode.scrollHeight;
});

createEffect(() => {
  jwtTokenNode.textContent = jwtToken();
  jwtRefreshTokenNode.textContent = jwtRefreshToken();
});

function renderStatus(state: typeof profileQuery.state) {
  if (state.isFetching) return '<span class="badge">请求中</span>';
  if (state.isError) {
    const message =
      state.error instanceof Error ? state.error.message : '请求失败';
    return `<span class="badge error">${message}</span>`;
  }
  if (state.isSuccess) return '<span class="badge">数据已就绪</span>';
  return '<span class="badge">等待请求</span>';
}

function appendLog(message: string) {
  const time = new Date().toLocaleTimeString('zh-CN', {
    hour12: false,
  });
  setLogs((items) => [`${time} ${message}`, ...items].slice(0, 80));
}

function mustGet<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing element: ${id}`);
  return element as T;
}

function createDemoFetch(): typeof fetch {
  const orders: Order[] = [
    {
      amount: 128,
      customer: '王海',
      id: 1001,
      status: '已支付',
    },
    {
      amount: 72,
      customer: '李雷',
      id: 1002,
      status: '处理中',
    },
  ];
  let nextOrderId = 1003;

  return async (input, init = {}) => {
    setRequestCount((count) => count + 1);
    await delay(450);

    const url = new URL(stringifyRequestInput(input));
    const auth = new Headers(init.headers).get('Authorization') ?? '';

    if (!auth.includes('tok-')) {
      return jsonResponse(
        {
          code: 'NO_AUTH',
          message: '授权 token 无效',
          success: false,
        },
        {
          status: 401,
        }
      );
    }

    if (url.pathname.endsWith('/profile')) {
      return jsonResponse({
        data: {
          id: 1,
          name: '演示客户',
          plan: 'Pro',
        },
        success: true,
      });
    }

    if (url.pathname.endsWith('/raw-profile')) {
      return jsonResponse({
        data: {
          id: 1,
          name: '原始响应客户',
          plan: 'Raw',
        },
        success: true,
      });
    }

    if (url.pathname.endsWith('/orders') && init.method === 'POST') {
      const body = JSON.parse(
        stringifyBody(init.body) ?? '{}'
      ) as Partial<Order>;
      const order = {
        amount: Number(body.amount ?? 0),
        customer: body.customer ?? '匿名客户',
        id: nextOrderId,
        status: '已创建',
      };
      nextOrderId += 1;
      orders.unshift(order);
      return jsonResponse({
        data: order,
        success: true,
      });
    }

    if (url.pathname.endsWith('/orders')) {
      return jsonResponse({
        data: orders,
        success: true,
      });
    }

    if (url.pathname.endsWith('/secret')) {
      return jsonResponse(
        {
          code: 'NO_ACCESS',
          message: '当前用户没有访问权限',
          success: false,
        },
        {
          status: 403,
        }
      );
    }

    return jsonResponse(
      {
        code: 'NOT_FOUND',
        message: '接口不存在',
        success: false,
      },
      {
        status: 404,
      }
    );
  };
}

async function refreshJwtToken() {
  jwtRefreshTask ??= jwtApi
    .post<AuthTokens>('auth/refresh', {
      refreshToken: jwtRefreshToken(),
    })
    .finally(() => {
      jwtRefreshTask = null;
    });

  return jwtRefreshTask;
}

function createJwtDemoFetch(): typeof fetch {
  let accessToken = 'jwt-access-live-1';
  let refreshToken = 'jwt-refresh-live';
  let accessExpiresAt = Date.now() - 1;
  let refreshExpiresAt = Date.now() + 10 * 60_000;
  let issueCount = 1;

  return async (input, init = {}) => {
    setRequestCount((count) => count + 1);
    await delay(350);

    const url = new URL(stringifyRequestInput(input));
    const auth = new Headers(init.headers).get('Authorization') ?? '';
    const requestToken = auth.replace(/^Bearer\s+/i, '');

    if (url.pathname.endsWith('/auth/refresh')) {
      const body = JSON.parse(
        stringifyBody(init.body) ?? '{}'
      ) as Partial<AuthTokens>;

      if (
        body.refreshToken !== refreshToken ||
        Date.now() >= refreshExpiresAt
      ) {
        return jsonResponse(
          {
            code: 'REFRESH_EXPIRED',
            message: 'refresh token 已过期，请重新登录',
            success: false,
          },
          {
            status: 401,
          }
        );
      }

      issueCount += 1;
      accessToken = `jwt-access-live-${issueCount}`;
      refreshToken = `jwt-refresh-live-${issueCount}`;
      accessExpiresAt = Date.now() + 2500;
      refreshExpiresAt = Date.now() + 10 * 60_000;

      return jsonResponse({
        data: {
          refreshToken,
          token: accessToken,
        },
        success: true,
      });
    }

    if (requestToken !== accessToken || Date.now() >= accessExpiresAt) {
      return jsonResponse(
        {
          code: 'TOKEN_EXPIRED',
          message: 'access token 已过期',
          success: false,
        },
        {
          status: 401,
        }
      );
    }

    if (url.pathname.endsWith('/member')) {
      return jsonResponse({
        data: {
          id: 2,
          name: 'JWT 会员',
          plan: 'Enterprise',
        },
        success: true,
      });
    }

    return jsonResponse(
      {
        code: 'NOT_FOUND',
        message: '接口不存在',
        success: false,
      },
      {
        status: 404,
      }
    );
  };
}

function jsonResponse(data: unknown, init: ResponseInit = {}) {
  const headers = new Headers(init.headers);
  headers.set(
    'Content-Type',
    headers.get('Content-Type') ?? 'application/json'
  );

  return new Response(JSON.stringify(data), {
    ...init,
    headers,
  });
}

function stringifyRequestInput(input: URL | RequestInfo) {
  if (input instanceof URL) return input.href;
  if (typeof input === 'string') return input;
  return input.url;
}

function stringifyBody(body: BodyInit | null | undefined) {
  if (typeof body === 'string') return body;
  if (body instanceof URLSearchParams) return body.toString();
  return undefined;
}

function delay(milliseconds: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, milliseconds);
  });
}
