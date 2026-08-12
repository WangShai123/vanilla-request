import { createQuery, createQueryClient } from 'vanilla-signal-query';
import { describe, expect, it, vi } from 'vite-plus/test';

import {
  createRequest,
  createRequestError,
  isRequestError,
} from '../src/index.ts';

interface FetchRecord {
  body?: string;
  headers: Headers;
  method: string;
  signal?: AbortSignal | null;
  url: string;
}

const tick = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });

describe('createRequest', () => {
  it('applies baseURL, default params, default headers and JSON body', async () => {
    const calls: FetchRecord[] = [];
    const client = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
      fetch: mockFetch(calls, () => jsonResponse({ id: 1, name: 'Ada' })),
      headers: () => ({
        Authorization: 'Bearer token-1',
        'X-App': 'admin',
      }),
      searchParams: {
        locale: 'zh-CN',
      },
    });

    const data = await client.post<{ id: number; name: string }>(
      'users',
      { name: 'Ada' },
      {
        headers: {
          'X-Trace': 'trace-1',
        },
        searchParams: {
          page: 2,
        },
      }
    );

    expect(data).toEqual({ id: 1, name: 'Ada' });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      'https://jsonplaceholder.typicode.com/users?locale=zh-CN&page=2'
    );
    expect(calls[0].method).toBe('POST');
    expect(calls[0].headers.get('Authorization')).toBe('Bearer token-1');
    expect(calls[0].headers.get('X-Trace')).toBe('trace-1');
    expect(calls[0].headers.get('Content-Type')).toBe('application/json');
    expect(calls[0].body).toBe(JSON.stringify({ name: 'Ada' }));
  });

  it('runs request and response interceptors in order', async () => {
    const calls: FetchRecord[] = [];
    const client = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
      fetch: mockFetch(calls, () =>
        jsonResponse({
          data: {
            id: 1,
          },
        })
      ),
    });

    client.interceptors.request.use((context) => {
      context.headers.set('Authorization', 'Bearer from-interceptor');
    });
    client.interceptors.response.use((result) => {
      const data = result.data as { data: { id: number } };
      return data.data;
    });

    const data = await client.get<{ id: number }>('users/1');

    expect(data).toEqual({ id: 1 });
    expect(calls[0].headers.get('Authorization')).toBe(
      'Bearer from-interceptor'
    );
  });

  it('normalizes failed HTTP responses into RequestError', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse(
          {
            code: 'NO_ACCESS',
            message: 'No access',
          },
          {
            status: 403,
            statusText: 'Forbidden',
          }
        )
      ),
    });

    await expect(client.get('/todos/1')).rejects.toMatchObject({
      data: {
        code: 'NO_ACCESS',
      },
      name: 'RequestError',
      status: 403,
      statusText: 'Forbidden',
    });
  });

  it('infers JSON response types from standard and structured content types', async () => {
    const client = createRequest({
      fetch: mockFetch([], (url) => {
        if (url.endsWith('/posts/1')) {
          return jsonResponse(
            {
              detail: 'Invalid token',
              status: 401,
            },
            {
              headers: {
                'Content-Type': 'application/problem+json',
              },
              status: 401,
            }
          );
        }

        return jsonResponse(
          {
            data: {
              id: 1,
            },
          },
          {
            headers: {
              'Content-Type': 'application/vnd.api+json; charset=utf-8',
            },
          }
        );
      }),
    });

    await expect(client.get('/users/1')).resolves.toEqual({
      data: {
        id: 1,
      },
    });
    await expect(client.get('/posts/1')).rejects.toMatchObject({
      data: {
        detail: 'Invalid token',
      },
      status: 401,
    });
  });

  it('supports responseType text to keep the raw response body', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse({
          id: 1,
        })
      ),
    });

    const data = await client.get<string>('/comments/1', {
      responseType: 'text',
    });

    expect(data).toBe(JSON.stringify({ id: 1 }));
  });

  it('runs global, input and request response transforms in order', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse({
          data: {
            id: 1,
          },
        })
      ),
      transformResponse: (data) => ({
        envelope: data,
      }),
    });

    const data = await client.get<{ id: number }>('/users/1', {
      transformResponse: [
        (data) =>
          (data as { envelope: { data: { id: number } } }).envelope.data,
        (data) => ({
          ...(data as { id: number }),
          id: 2,
        }),
      ],
    });

    expect(data).toEqual({ id: 2 });
  });

  it('can return raw text from transformResponse after automatic JSON parsing', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse({
          id: 1,
        })
      ),
      transformResponse: (_data, context) => context.rawData,
    });

    const data = await client.get<string>('/users/1');

    expect(data).toBe(JSON.stringify({ id: 1 }));
  });

  it('normalizes JSON parse failures into RequestError', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        textResponse('{broken', {
          headers: {
            'Content-Type': 'application/json',
          },
        })
      ),
    });

    await expect(client.get('/comments/1')).rejects.toMatchObject({
      code: 'PARSE_ERROR',
      name: 'RequestError',
      request: {
        input: '/comments/1',
      },
    });
  });

  it('normalizes network failures but keeps abort errors unchanged', async () => {
    const network = createRequest({
      fetch: vi.fn(() =>
        Promise.reject(new TypeError('offline'))
      ) as typeof fetch,
    });
    const aborted = createRequest({
      fetch: vi.fn(() =>
        Promise.reject(new DOMException('Aborted', 'AbortError'))
      ) as typeof fetch,
    });

    await expect(network.get('/posts/1')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      name: 'RequestError',
    });
    await expect(aborted.get('/todos/1')).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('passes the request phase into error interceptors', async () => {
    const phases: string[] = [];
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse(
          {
            code: 'NO_ACCESS',
          },
          {
            status: 403,
          }
        )
      ),
    });

    client.interceptors.error.use((_error, event) => {
      phases.push(event.phase);
      expect(event.request?.input).toBe('/todos/1');
    });

    await expect(client.get('/todos/1')).rejects.toMatchObject({
      status: 403,
    });
    expect(phases).toEqual(['status']);
  });

  it('lets response interceptors convert business envelopes to typed errors', async () => {
    const client = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse({
          code: 'TOKEN_EXPIRED',
          message: 'Token expired',
          success: false,
        })
      ),
      validateStatus: () => true,
    });

    client.interceptors.response.use((result) => {
      const data = result.data as {
        code?: string;
        message?: string;
        success?: boolean;
      };

      if (data.success === false) {
        throw createRequestError(data.message ?? 'Business Error', {
          code: data.code,
          data,
          request: result.request,
          response: result.response,
          status: result.response.status,
          statusText: result.response.statusText,
        });
      }
    });

    try {
      await client.get('/users/1');
      throw new Error('Expected request to fail');
    } catch (error) {
      expect(isRequestError(error)).toBe(true);
      expect((error as Error).message).toBe('Token expired');
      expect((error as { code?: string }).code).toBe('TOKEN_EXPIRED');
    }
  });

  it('can recover from a response error by refreshing a token and replaying the original request', async () => {
    let token = 'expired-token';
    let refreshToken = 'refresh-live';
    const calls: FetchRecord[] = [];
    const client = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
      fetch: mockFetch(calls, (url, init) => {
        const path = new URL(url).pathname;
        const auth = new Headers(init.headers).get('Authorization');

        if (path.endsWith('/posts')) {
          const body = JSON.parse(stringifyBody(init.body) ?? '{}') as {
            refreshToken?: string;
          };

          if (body.refreshToken !== 'refresh-live') {
            return jsonResponse({
              code: 'REFRESH_EXPIRED',
              message: 'Refresh expired',
              success: false,
            });
          }

          return jsonResponse({
            data: {
              refreshToken: 'refresh-next',
              token: 'access-next',
            },
            success: true,
          });
        }

        if (auth !== 'Bearer access-next') {
          return jsonResponse({
            code: 'TOKEN_EXPIRED',
            message: 'Token expired',
            success: false,
          });
        }

        return jsonResponse({
          data: {
            name: 'JWT member',
          },
          success: true,
        });
      }),
      headers: () => ({
        Authorization: `Bearer ${token}`,
      }),
      validateStatus: () => true,
    });

    client.interceptors.response.use((result) => {
      const envelope = result.data as {
        code?: string;
        data?: unknown;
        message?: string;
        success?: boolean;
      };

      if (envelope.success !== false) return envelope.data;

      throw createRequestError(envelope.message ?? 'Business Error', {
        code: envelope.code,
        data: envelope,
        request: result.request,
        response: result.response,
        status: result.response.status,
        statusText: result.response.statusText,
      });
    });

    client.interceptors.error.use(async (error, event) => {
      if (!isRequestError(error) || event.phase !== 'response') return;

      const request = event.request;
      if (!request) return;

      if (
        error.code === 'TOKEN_EXPIRED' &&
        request.input !== 'posts' &&
        !(request.meta as { retried?: boolean } | undefined)?.retried
      ) {
        const tokens = await client.post<{
          refreshToken: string;
          token: string;
        }>('posts', {
          refreshToken,
        });
        token = tokens.token;
        refreshToken = tokens.refreshToken;

        return client.send(request.input, {
          ...request.options,
          meta: {
            retried: true,
          },
        });
      }
    });

    const data = await client.get<{ name: string }>('users/1');

    expect(data).toEqual({ name: 'JWT member' });
    expect(token).toBe('access-next');
    expect(refreshToken).toBe('refresh-next');
    expect(calls.map((call) => new URL(call.url).pathname)).toEqual([
      '/users/1',
      '/posts',
      '/users/1',
    ]);
  });
});

describe('vanilla-signal-query integration', () => {
  it('uses vanilla-signal-query cache instead of refetching fresh data', async () => {
    const calls: FetchRecord[] = [];
    const request = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
      fetch: mockFetch(calls, () =>
        jsonResponse({
          id: calls.length,
          name: 'Cached profile',
        })
      ),
    });
    const queryClient = createQueryClient();

    const first = createQuery<{ id: number; name: string }>({
      client: queryClient,
      normalize: false,
      queryFn: request.queryFn<{ id: number; name: string }>('users/1'),
      queryKey: ['users', 1],
      staleTime: 1000,
    });

    await first.promise();
    first.destroy();

    const second = createQuery<{ id: number; name: string }>({
      client: queryClient,
      normalize: false,
      queryFn: request.queryFn<{ id: number; name: string }>('users/1'),
      queryKey: ['users', 1],
      staleTime: 1000,
    });

    await tick();

    expect(second()).toEqual({ id: 1, name: 'Cached profile' });
    expect(calls).toHaveLength(1);

    second.destroy();
  });

  it('passes query abort signals into fetch', async () => {
    const calls: FetchRecord[] = [];
    const request = createRequest({
      fetch: mockFetch(
        calls,
        (_url, init) =>
          new Promise<Response>((resolve, reject) => {
            init.signal?.addEventListener('abort', () => {
              reject(new DOMException('Aborted', 'AbortError'));
            });
            setTimeout(() => resolve(jsonResponse({ ok: true })), 50);
          })
      ),
    });

    const query = createQuery<{ ok: boolean }>({
      normalize: false,
      queryFn: request.queryFn<{ ok: boolean }>('/todos/1'),
      queryKey: ['todos', 1, 'abort'],
    });

    await tick();
    query.promise()?.catch(() => {});
    query.abort();

    expect(calls[0].signal?.aborted).toBe(true);

    query.destroy();
  });

  it('keeps request data intact when query normalization is disabled', async () => {
    const request = createRequest({
      fetch: mockFetch([], () =>
        jsonResponse({
          data: {
            message: 'Do not unwrap this nested payload',
          },
          success: true,
        })
      ),
    });

    const query = createQuery<{
      data: { message: string };
      success: boolean;
    }>({
      normalize: false,
      queryFn: request.queryFn<{
        data: { message: string };
        success: boolean;
      }>('/posts/1'),
      queryKey: ['posts', 1, 'business-envelope-as-data'],
    });

    await query.promise();

    expect(query()).toEqual({
      data: {
        message: 'Do not unwrap this nested payload',
      },
      success: true,
    });

    query.destroy();
  });
});

function mockFetch(
  calls: FetchRecord[],
  handler: (url: string, init: RequestInit) => Response | Promise<Response>
) {
  return vi.fn((input: URL | RequestInfo, init: RequestInit = {}) => {
    const url = stringifyRequestInput(input);
    const headers = new Headers(init.headers);
    calls.push({
      body: stringifyBody(init.body),
      headers,
      method: init.method ?? 'GET',
      signal: init.signal,
      url,
    });

    return Promise.resolve(handler(url, init));
  }) as unknown as typeof fetch;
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

function textResponse(data: string, init: ResponseInit = {}) {
  return new Response(data, init);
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
