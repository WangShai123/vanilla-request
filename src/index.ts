export type MaybePromise<T> = T | Promise<T>;
export type HeaderValue = string | number | boolean | null | undefined;
export type HeaderRecord = Record<string, HeaderValue>;
export type RequestMethod =
  | 'DELETE'
  | 'GET'
  | 'HEAD'
  | 'OPTIONS'
  | 'PATCH'
  | 'POST'
  | 'PUT';
export type RequestPhase =
  | 'setup'
  | 'request'
  | 'fetch'
  | 'parse'
  | 'status'
  | 'response';
export type ResponseType =
  | 'arrayBuffer'
  | 'auto'
  | 'blob'
  | 'formData'
  | 'json'
  | 'response'
  | 'text';

export interface QueryContext {
  attempt: number;
  meta?: unknown;
  queryKey: unknown;
  signal?: AbortSignal;
}

export interface RequestContext<TBody = unknown> {
  body?: TBody;
  headers: Headers;
  init: RequestInit;
  input: string | URL;
  meta?: unknown;
  method: RequestMethod;
  options: NormalizedRequestOptions<TBody>;
  url: URL | string;
}

export interface RequestResult<TData = unknown, TBody = unknown> {
  data: TData;
  request: RequestContext<TBody>;
  response: Response;
}

export interface RequestError<TData = unknown, TBody = unknown> extends Error {
  cause?: unknown;
  code?: string;
  data?: TData;
  request?: RequestContext<TBody>;
  response?: Response;
  status?: number;
  statusText?: string;
}

export interface RequestClientOptions {
  baseURL?: string | URL;
  fetch?: typeof fetch;
  headers?: HeadersSource;
  responseType?: ResponseType;
  searchParams?: SearchParamsSource;
  transformResponse?: ResponseTransformSource;
  validateStatus?: (status: number, response: Response) => boolean;
}

export interface RequestOptions<TBody = unknown> extends Omit<
  RequestInit,
  'body' | 'headers' | 'method'
> {
  body?: BodyInit | TBody;
  data?: BodyInit | TBody;
  headers?: HeadersSource;
  meta?: unknown;
  method?: RequestMethod | Lowercase<RequestMethod>;
  responseType?: ResponseType;
  searchParams?: SearchParamsSource;
  transformResponse?: ResponseTransformSource<TBody>;
  url?: string | URL;
  validateStatus?: (status: number, response: Response) => boolean;
}

export interface NormalizedRequestOptions<
  TBody = unknown,
> extends RequestOptions<TBody> {
  method: RequestMethod;
}

export type HeadersSource =
  | HeadersInit
  | HeaderRecord
  | ((
      context: RequestContextDraft
    ) => MaybePromise<HeadersInit | HeaderRecord>);

export type SearchParamsSource =
  | URLSearchParams
  | string
  | Array<[string, HeaderValue]>
  | Record<string, HeaderValue | HeaderValue[]>
  | ((context: RequestContextDraft) => MaybePromise<SearchParamsSource>);

export interface RequestContextDraft {
  input: string | URL;
  meta?: unknown;
  method: RequestMethod;
}

export type RequestInterceptor<TBody = unknown> = (
  context: RequestContext<TBody>
) => MaybePromise<RequestContext<TBody> | void>;

export type ResponseInterceptor<TData = unknown, TBody = unknown> = (
  result: RequestResult<TData, TBody>
) => MaybePromise<RequestResult<TData, TBody> | TData | void>;

export interface RequestErrorEvent<TBody = unknown> {
  phase: RequestPhase;
  request?: RequestContext<TBody>;
}

export type ErrorInterceptor<TBody = unknown> = (
  error: unknown,
  event: RequestErrorEvent<TBody>
) => MaybePromise<RequestResult<unknown, TBody> | void>;

export interface ResponseTransformContext<TBody = unknown> {
  rawData: unknown;
  request: RequestContext<TBody>;
  response: Response;
  responseType: ResponseType;
}

export type ResponseTransformer<TBody = unknown> = (
  data: unknown,
  context: ResponseTransformContext<TBody>
) => MaybePromise<unknown>;

export type ResponseTransformSource<TBody = unknown> =
  | ResponseTransformer<TBody>
  | Array<ResponseTransformer<TBody>>;

export interface InterceptorManager<THandler> {
  clear(): void;
  eject(id: number): void;
  use(handler: THandler): number;
}

export type QueryRequestFactory<TBody = unknown> = (
  context: QueryContext
) => MaybePromise<RequestInput<TBody>>;

export type RequestInput<TBody = unknown> =
  | string
  | URL
  | RequestOptions<TBody>
  | [string | URL, RequestOptions<TBody>?];

export interface RequestClient {
  defaults: RequestClientOptions;
  interceptors: {
    error: InterceptorManager<ErrorInterceptor>;
    request: InterceptorManager<RequestInterceptor>;
    response: InterceptorManager<ResponseInterceptor>;
  };
  delete<TData = unknown, TBody = unknown>(
    input: string | URL,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  get<TData = unknown, TBody = unknown>(
    input: string | URL,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  head<TData = unknown, TBody = unknown>(
    input: string | URL,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  options<TData = unknown, TBody = unknown>(
    input: string | URL,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  patch<TData = unknown, TBody = unknown>(
    input: string | URL,
    body?: BodyInit | TBody,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  post<TData = unknown, TBody = unknown>(
    input: string | URL,
    body?: BodyInit | TBody,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  put<TData = unknown, TBody = unknown>(
    input: string | URL,
    body?: BodyInit | TBody,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  queryFn<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody> | QueryRequestFactory<TBody>
  ): (context: QueryContext) => Promise<TData>;
  request<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody>,
    options?: RequestOptions<TBody>
  ): Promise<TData>;
  send<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody>,
    options?: RequestOptions<TBody>
  ): Promise<RequestResult<TData, TBody>>;
}

const BODY_METHODS = new Set<RequestMethod>(['PATCH', 'POST', 'PUT']);
const BODY_INIT_TAGS = new Set([
  'ArrayBuffer',
  'Blob',
  'DataView',
  'FormData',
  'ReadableStream',
  'URLSearchParams',
]);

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
      const response = await executeFetch(getFetch(defaults.fetch), context);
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

  function queryFn<TData = unknown, TBody = unknown>(
    input: RequestInput<TBody> | QueryRequestFactory<TBody>
  ) {
    return async (queryContext: QueryContext): Promise<TData> => {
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

export function isRequestError(error: unknown): error is RequestError {
  return error instanceof Error && error.name === 'RequestError';
}

export function createRequestError<TData = unknown, TBody = unknown>(
  message: string,
  details: Omit<RequestError<TData, TBody>, 'message' | 'name'>
): RequestError<TData, TBody> {
  const error = new Error(message) as RequestError<TData, TBody>;
  error.name = 'RequestError';
  Object.assign(error, details);
  return error;
}

function createInterceptorManager<THandler>() {
  const handlers = new Map<number, THandler>();
  let nextId = 0;

  return {
    clear() {
      handlers.clear();
    },
    eject(id: number) {
      handlers.delete(id);
    },
    handlers() {
      return Array.from(handlers.values());
    },
    use(handler: THandler) {
      const id = nextId;
      nextId += 1;
      handlers.set(id, handler);
      return id;
    },
  };
}

async function createRequestContext<TBody>(
  input: RequestInput<TBody>,
  options: RequestOptions<TBody> | undefined,
  defaults: RequestClientOptions
): Promise<RequestContext<TBody>> {
  const [requestInput, inputOptions] = normalizeRequestInput(input);
  const mergedOptions: RequestOptions<TBody> = {
    ...inputOptions,
    ...options,
    headers: mergeHeadersSource(inputOptions.headers, options?.headers),
    responseType:
      options?.responseType ??
      inputOptions.responseType ??
      defaults.responseType,
    searchParams: mergeSearchParamsSource(
      inputOptions.searchParams,
      options?.searchParams
    ),
    transformResponse: mergeResponseTransforms(
      defaults.transformResponse as ResponseTransformSource<TBody> | undefined,
      inputOptions.transformResponse,
      options?.transformResponse
    ),
    validateStatus:
      options?.validateStatus ??
      inputOptions.validateStatus ??
      defaults.validateStatus,
  };
  const method = normalizeMethod(mergedOptions.method);
  const draft = {
    input: requestInput,
    meta: mergedOptions.meta,
    method,
  };
  const headers = await createHeaders(
    defaults.headers,
    mergedOptions.headers,
    draft
  );
  const searchParams = await createSearchParams(
    defaults.searchParams,
    mergedOptions.searchParams,
    draft
  );
  const url = createURL(requestInput, defaults.baseURL, searchParams);
  const body = mergedOptions.body ?? mergedOptions.data;
  const init: RequestInit = {
    ...mergedOptions,
    body: createBody(body, headers, method),
    headers,
    method,
  };

  delete (init as Record<string, unknown>).data;
  delete (init as Record<string, unknown>).meta;
  delete (init as Record<string, unknown>).responseType;
  delete (init as Record<string, unknown>).searchParams;
  delete (init as Record<string, unknown>).transformResponse;
  delete (init as Record<string, unknown>).url;
  delete (init as Record<string, unknown>).validateStatus;

  return {
    body: body as TBody,
    headers,
    init,
    input: requestInput,
    meta: mergedOptions.meta,
    method,
    options: {
      ...mergedOptions,
      method,
    } as NormalizedRequestOptions<TBody>,
    url,
  };
}

function normalizeRequestInput<TBody>(
  input: RequestInput<TBody>
): [string | URL, RequestOptions<TBody>] {
  if (Array.isArray(input)) {
    return [input[0], input[1] ?? {}];
  }

  if (typeof input === 'string' || input instanceof URL) {
    return [input, {}];
  }

  const { url = '', ...options } = input;
  return [url, options];
}

function normalizeMethod(method: RequestOptions['method']): RequestMethod {
  return (method ?? 'GET').toUpperCase() as RequestMethod;
}

async function createHeaders(
  defaultHeaders: HeadersSource | undefined,
  optionHeaders: HeadersSource | undefined,
  draft: RequestContextDraft
) {
  const headers = new Headers();

  await appendHeaders(headers, defaultHeaders, draft);
  await appendHeaders(headers, optionHeaders, draft);

  return headers;
}

async function appendHeaders(
  headers: Headers,
  source: HeadersSource | undefined,
  draft: RequestContextDraft
) {
  if (!source) return;
  const value = typeof source === 'function' ? await source(draft) : source;

  if (value instanceof Headers) {
    value.forEach((headerValue, key) => headers.set(key, headerValue));
    return;
  }

  if (Array.isArray(value)) {
    value.forEach(([key, headerValue]) => {
      if (headerValue !== null && headerValue !== undefined) {
        headers.set(key, String(headerValue));
      }
    });
    return;
  }

  Object.entries(value).forEach(([key, headerValue]) => {
    if (headerValue === null || headerValue === undefined) {
      headers.delete(key);
    } else {
      headers.set(key, String(headerValue));
    }
  });
}

async function createSearchParams(
  defaultParams: SearchParamsSource | undefined,
  optionParams: SearchParamsSource | undefined,
  draft: RequestContextDraft
) {
  const params = new URLSearchParams();

  await appendSearchParams(params, defaultParams, draft);
  await appendSearchParams(params, optionParams, draft);

  return params;
}

async function appendSearchParams(
  params: URLSearchParams,
  source: SearchParamsSource | undefined,
  draft: RequestContextDraft
) {
  if (!source) return;
  const value = typeof source === 'function' ? await source(draft) : source;

  if (!value) return;

  if (value instanceof URLSearchParams) {
    value.forEach((paramValue, key) => params.append(key, paramValue));
    return;
  }

  if (typeof value === 'string') {
    new URLSearchParams(value).forEach((paramValue, key) => {
      params.append(key, paramValue);
    });
    return;
  }

  if (Array.isArray(value)) {
    value.forEach(([key, paramValue]) => {
      appendSearchParam(params, key, paramValue);
    });
    return;
  }

  Object.entries(value).forEach(([key, paramValue]) => {
    if (Array.isArray(paramValue)) {
      paramValue.forEach((item) => appendSearchParam(params, key, item));
    } else {
      appendSearchParam(params, key, paramValue);
    }
  });
}

function appendSearchParam(
  params: URLSearchParams,
  key: string,
  value: HeaderValue
) {
  if (value === null || value === undefined) return;
  params.append(key, String(value));
}

function createURL(
  input: string | URL,
  baseURL: string | URL | undefined,
  searchParams: URLSearchParams
) {
  const isAbsolute =
    input instanceof URL || /^[a-z][a-z\d+\-.]*:/i.test(String(input));
  const url =
    baseURL || isAbsolute
      ? new URL(String(input), baseURL ? String(baseURL) : undefined)
      : String(input);

  if (url instanceof URL) {
    searchParams.forEach((value, key) => url.searchParams.append(key, value));
    return url;
  }

  const suffix = searchParams.toString();
  if (!suffix) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${suffix}`;
}

function createBody(
  body: unknown,
  headers: Headers,
  method: RequestMethod
): BodyInit | null | undefined {
  if (body === undefined || body === null || !BODY_METHODS.has(method)) {
    return undefined;
  }

  if (isBodyInit(body)) return body;

  if (!headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  return JSON.stringify(body);
}

function isBodyInit(value: unknown): value is BodyInit {
  if (typeof value === 'string') return true;
  if (typeof value !== 'object' || value === null) return false;

  const tag = Object.prototype.toString.call(value).slice(8, -1);
  return BODY_INIT_TAGS.has(tag);
}

async function executeFetch<TBody>(
  fetcher: typeof fetch,
  context: RequestContext<TBody>
) {
  try {
    return await fetcher(context.url, context.init);
  } catch (error) {
    if (isAbortError(error)) throw error;

    throw createRequestError('Network request failed', {
      cause: error,
      code: 'NETWORK_ERROR',
      request: context,
    });
  }
}

async function parseResponse<TData, TBody>(
  response: Response,
  context: RequestContext<TBody>
): Promise<TData> {
  const responseType = resolveResponseType(response, context);

  if (responseType === 'response') {
    return runResponseTransforms<TData, TBody>(response, response, {
      rawData: response,
      request: context,
      response,
      responseType,
    });
  }

  if (response.status === 204 || response.status === 205) {
    return runResponseTransforms<TData, TBody>(undefined, undefined, {
      rawData: undefined,
      request: context,
      response,
      responseType,
    });
  }

  const { data, rawData } = await readResponseData(
    response,
    responseType,
    context
  );
  return runResponseTransforms<TData, TBody>(data, rawData, {
    rawData,
    request: context,
    response,
    responseType,
  });
}

async function readResponseData<TBody>(
  response: Response,
  responseType: ResponseType,
  context: RequestContext<TBody>
) {
  if (responseType === 'arrayBuffer') {
    const data = await response.arrayBuffer();
    return {
      data,
      rawData: data,
    };
  }

  if (responseType === 'blob') {
    const data = await response.blob();
    return {
      data,
      rawData: data,
    };
  }

  if (responseType === 'formData') {
    const data = await response.formData();
    return {
      data,
      rawData: data,
    };
  }

  const text = await response.text();

  if (responseType === 'text') {
    return {
      data: text,
      rawData: text,
    };
  }

  return {
    data: parseJsonResponse(text, response, context),
    rawData: text,
  };
}

async function runResponseTransforms<TData, TBody>(
  data: unknown,
  rawData: unknown,
  context: ResponseTransformContext<TBody>
) {
  let next = data;
  const transforms = toResponseTransformers(
    context.request.options.transformResponse
  );

  for (const transform of transforms) {
    next = await transform(next, {
      ...context,
      rawData,
    });
  }

  return next as TData;
}

function parseJsonResponse<TBody>(
  text: string,
  response: Response,
  context: RequestContext<TBody>
) {
  if (!text) return undefined;

  try {
    return JSON.parse(text);
  } catch (error) {
    throw createRequestError('Failed to parse JSON response', {
      cause: error,
      code: 'PARSE_ERROR',
      request: context,
      response,
      status: response.status,
      statusText: response.statusText,
    });
  }
}

function toResponseTransformers<TBody>(
  source: ResponseTransformSource<TBody> | undefined
) {
  if (!source) return [];
  return Array.isArray(source) ? source : [source];
}

function inferResponseType(response: Response): ResponseType {
  const contentType = response.headers.get('Content-Type')?.toLowerCase() ?? '';
  if (!contentType) return 'text';
  if (isJsonContentType(contentType)) return 'json';
  if (contentType.includes('multipart/form-data')) return 'formData';
  if (isTextContentType(contentType)) return 'text';
  return 'blob';
}

function resolveResponseType<TBody>(
  response: Response,
  context: RequestContext<TBody>
): ResponseType {
  const responseType = context.options.responseType ?? 'auto';
  return responseType === 'auto' ? inferResponseType(response) : responseType;
}

function isJsonContentType(contentType: string) {
  const mediaType = contentType.split(';', 1)[0].trim();
  return (
    mediaType === 'application/json' ||
    mediaType.endsWith('+json') ||
    mediaType === 'text/json'
  );
}

function isTextContentType(contentType: string) {
  const mediaType = contentType.split(';', 1)[0].trim();
  return (
    mediaType.startsWith('text/') ||
    mediaType === 'application/javascript' ||
    mediaType === 'application/xml' ||
    mediaType.endsWith('+xml') ||
    mediaType === 'image/svg+xml'
  );
}

async function assertStatus<TData, TBody>(
  result: RequestResult<TData, TBody>,
  context: RequestContext<TBody>
) {
  const validateStatus =
    context.options.validateStatus ??
    requestStatusValidator(context) ??
    defaultValidateStatus;

  if (validateStatus(result.response.status, result.response)) return result;

  throw createRequestError('Request failed', {
    data: result.data,
    request: context,
    response: result.response,
    status: result.response.status,
    statusText: result.response.statusText,
  });
}

function requestStatusValidator<TBody>(context: RequestContext<TBody>) {
  return context.options.validateStatus;
}

function defaultValidateStatus(status: number) {
  return status >= 200 && status < 300;
}

function getFetch(fetcher: typeof fetch | undefined) {
  if (fetcher) return fetcher;
  if (typeof fetch === 'function') return fetch;
  throw new TypeError('vanilla-request requires a fetch implementation');
}

function isRequestResult<TData, TBody>(
  value: unknown
): value is RequestResult<TData, TBody> {
  return (
    typeof value === 'object' &&
    value !== null &&
    'data' in value &&
    'request' in value &&
    'response' in value
  );
}

function mergeHeadersSource(
  left: HeadersSource | undefined,
  right: HeadersSource | undefined
): HeadersSource | undefined {
  if (!left) return right;
  if (!right) return left;
  return async (context) => {
    const headers = new Headers();
    await appendHeaders(headers, left, context);
    await appendHeaders(headers, right, context);
    return headers;
  };
}

function mergeSearchParamsSource(
  left: SearchParamsSource | undefined,
  right: SearchParamsSource | undefined
): SearchParamsSource | undefined {
  if (!left) return right;
  if (!right) return left;
  return async (context) => {
    const params = new URLSearchParams();
    await appendSearchParams(params, left, context);
    await appendSearchParams(params, right, context);
    return params;
  };
}

function mergeResponseTransforms<TBody>(
  ...sources: Array<ResponseTransformSource<TBody> | undefined>
): ResponseTransformSource<TBody> | undefined {
  const transforms = sources.flatMap((source) =>
    toResponseTransformers(source)
  );

  if (transforms.length === 0) return undefined;
  return transforms;
}

function mergeSignals(
  first: AbortSignal | null | undefined,
  second: AbortSignal | null | undefined
): AbortSignal | undefined {
  if (!first) return second ?? undefined;
  if (!second) return first;
  if (typeof AbortSignal !== 'undefined' && 'any' in AbortSignal) {
    return AbortSignal.any([first, second]);
  }

  const controller = new AbortController();
  const abort = () => controller.abort();
  first.addEventListener('abort', abort, { once: true });
  second.addEventListener('abort', abort, { once: true });
  return controller.signal;
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}
