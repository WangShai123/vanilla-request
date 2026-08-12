import type {
  HeaderValue,
  HeadersSource,
  NormalizedRequestOptions,
  RequestClientOptions,
  RequestContext,
  RequestContextDraft,
  RequestInput,
  RequestMethod,
  RequestOptions,
  ResponseTransformSource,
  SearchParamsSource,
} from './types.ts';
import { toResponseTransformers } from './response.ts';

const BODY_METHODS = new Set<RequestMethod>(['PATCH', 'POST', 'PUT']);
const BODY_INIT_TAGS = new Set([
  'ArrayBuffer',
  'Blob',
  'DataView',
  'FormData',
  'ReadableStream',
  'URLSearchParams',
]);

export async function createRequestContext<TBody>(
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
  delete (init as Record<string, unknown>).onUploadProgress;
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

export function normalizeRequestInput<TBody>(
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

export function mergeSignals(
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
