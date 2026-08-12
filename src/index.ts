import {
  createRequestContext,
  mergeSignals,
  normalizeRequestInput,
} from './core/context.ts';
import {
  createInterceptorManager,
  isRequestResult,
} from './core/interceptors.ts';
import { assertStatus, parseResponse } from './core/response.ts';
import type {
  ErrorInterceptor,
  QueryContext,
  QueryRequestFactory,
  RequestClient,
  RequestClientOptions,
  RequestContext,
  RequestErrorEvent,
  RequestInput,
  RequestInterceptor,
  RequestOptions,
  RequestPhase,
  RequestResult,
  ResponseInterceptor,
} from './core/types.ts';
import { executeTransport } from './transport/index.ts';

export * from './core/types.ts';
export { createRequestError, isRequestError } from './core/error.ts';

export const requestClient = createRequest();

export function createRequest(
  defaults: RequestClientOptions = {}
): RequestClient {
  const requestInterceptors =
    createInterceptorManager<RequestInterceptor<any>>();
  const responseInterceptors =
    createInterceptorManager<ResponseInterceptor<any, any>>();
  const errorInterceptors = createInterceptorManager<ErrorInterceptor<any>>();

  const client: RequestClient = {
    defaults,
    interceptors: {
      error: errorInterceptors,
      request: requestInterceptors,
      response: responseInterceptors,
    },
    delete: (input, options) =>
      request(input, { ...options, method: 'DELETE' }),
    get: (input, options) => request(input, { ...options, method: 'GET' }),
    head: (input, options) => request(input, { ...options, method: 'HEAD' }),
    options: (input, options) =>
      request(input, { ...options, method: 'OPTIONS' }),
    patch: (input, body, options) =>
      request(input, { ...options, body, method: 'PATCH' }),
    post: (input, body, options) =>
      request(input, { ...options, body, method: 'POST' }),
    put: (input, body, options) =>
      request(input, { ...options, body, method: 'PUT' }),
    queryFn,
    request,
    send,
  };

  return client;

  async function request<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody>,
    options?: RequestOptions<TBody>
  ) {
    const result = await send<TData, TBody>(input, options);
    return result.data;
  }

  async function send<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody>,
    options?: RequestOptions<TBody>
  ): Promise<RequestResult<TData, TBody>> {
    let context: RequestContext<TBody> | undefined;
    let phase: RequestPhase = 'setup';

    try {
      phase = 'setup';
      context = await createRequestContext<TBody>(input, options, defaults);
      phase = 'request';
      context = await runRequestInterceptors(context);

      phase = 'fetch';
      const response = await executeTransport(defaults.fetch, context);
      phase = 'parse';
      const data = await parseResponse<TData, TBody>(response, context);
      phase = 'status';
      const result = await assertStatus<TData, TBody>(
        { data, request: context, response },
        context
      );

      phase = 'response';
      return await runResponseInterceptors(result);
    } catch (error) {
      const handled = await runErrorInterceptors<TData, TBody>(error, {
        phase,
        request: context,
      });

      if (handled.type === 'recover') return handled.result;
      throw handled.error;
    }
  }

  function queryFn<TData = unknown, TBody = unknown, TQueryKey = unknown>(
    input: RequestInput<TBody> | QueryRequestFactory<TBody, TQueryKey>
  ) {
    return async (queryContext: QueryContext<TQueryKey>): Promise<TData> => {
      const nextInput =
        typeof input === 'function' ? await input(queryContext) : input;
      const [requestInput, requestOptions] = normalizeRequestInput(nextInput);
      return request<TData, TBody>(requestInput, {
        ...requestOptions,
        meta: requestOptions.meta ?? queryContext.meta,
        signal: mergeSignals(requestOptions.signal, queryContext.signal),
      });
    };
  }

  async function runRequestInterceptors<TBody>(context: RequestContext<TBody>) {
    let next = context;

    for (const interceptor of requestInterceptors.handlers()) {
      next =
        ((await interceptor(next)) as RequestContext<TBody> | void) ?? next;
    }

    return next;
  }

  async function runResponseInterceptors<TData, TBody>(
    result: RequestResult<TData, TBody>
  ) {
    let next = result;

    for (const interceptor of responseInterceptors.handlers()) {
      const value = await interceptor(next as RequestResult<any, any>);
      if (value === undefined) continue;
      next = isRequestResult<TData, TBody>(value)
        ? value
        : { ...next, data: value as TData };
    }

    return next;
  }

  async function runErrorInterceptors<TData, TBody>(
    error: unknown,
    event: RequestErrorEvent<TBody>
  ) {
    let next = error;

    for (const interceptor of errorInterceptors.handlers()) {
      const value = await interceptor(next, event as RequestErrorEvent<any>);
      if (value === undefined) continue;
      if (isRequestResult<TData, TBody>(value)) {
        return {
          result: value,
          type: 'recover' as const,
        };
      }

      throw new TypeError(
        'Error interceptors must return a RequestResult or undefined'
      );
    }

    return {
      error: next,
      type: 'throw' as const,
    };
  }
}

export function request<TData = unknown, TBody = unknown>(
  input: RequestInput<TBody>,
  options?: RequestOptions<TBody>
) {
  return requestClient.request<TData, TBody>(input, options);
}

export function get<TData = unknown, TBody = unknown>(
  input: string | URL,
  options?: RequestOptions<TBody>
) {
  return requestClient.get<TData, TBody>(input, options);
}

export function post<TData = unknown, TBody = unknown>(
  input: string | URL,
  body?: BodyInit | TBody,
  options?: RequestOptions<TBody>
) {
  return requestClient.post<TData, TBody>(input, body, options);
}
