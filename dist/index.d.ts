export type MaybePromise<T> = T | Promise<T>;
export type HeaderValue = string | number | boolean | null | undefined;
export type HeaderRecord = Record<string, HeaderValue>;
export type RequestMethod = 'DELETE' | 'GET' | 'HEAD' | 'OPTIONS' | 'PATCH' | 'POST' | 'PUT';
export type RequestPhase = 'setup' | 'request' | 'fetch' | 'parse' | 'status' | 'response';
export type ResponseType = 'arrayBuffer' | 'auto' | 'blob' | 'formData' | 'json' | 'response' | 'text';
export interface QueryContext<TQueryKey = unknown> {
  attempt: number;
  meta?: unknown;
  queryKey: TQueryKey;
  signal?: AbortSignal;
}
export interface UploadProgress {
  lengthComputable: boolean;
  loaded: number;
  progress?: number;
  total?: number;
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
export interface RequestOptions<TBody = unknown> extends Omit<RequestInit, 'body' | 'headers' | 'method'> {
  body?: BodyInit | TBody;
  data?: BodyInit | TBody;
  headers?: HeadersSource;
  meta?: unknown;
  method?: RequestMethod | Lowercase<RequestMethod>;
  onUploadProgress?: (progress: UploadProgress) => void;
  responseType?: ResponseType;
  searchParams?: SearchParamsSource;
  transformResponse?: ResponseTransformSource<TBody>;
  url?: string | URL;
  validateStatus?: (status: number, response: Response) => boolean;
}
export interface NormalizedRequestOptions<TBody = unknown> extends RequestOptions<TBody> {
  method: RequestMethod;
}
export type HeadersSource = HeadersInit | HeaderRecord | ((context: RequestContextDraft) => MaybePromise<HeadersInit | HeaderRecord>);
export type SearchParamsSource = URLSearchParams | string | Array<[string, HeaderValue]> | Record<string, HeaderValue | HeaderValue[]> | ((context: RequestContextDraft) => MaybePromise<SearchParamsSource>);
export interface RequestContextDraft {
  input: string | URL;
  meta?: unknown;
  method: RequestMethod;
}
export type RequestInterceptor<TBody = unknown> = (context: RequestContext<TBody>) => MaybePromise<RequestContext<TBody> | void>;
export type ResponseInterceptor<TData = unknown, TBody = unknown> = (result: RequestResult<TData, TBody>) => MaybePromise<RequestResult<TData, TBody> | TData | void>;
export interface RequestErrorEvent<TBody = unknown> {
  phase: RequestPhase;
  request?: RequestContext<TBody>;
}
export type ErrorInterceptor<TBody = unknown> = (error: unknown, event: RequestErrorEvent<TBody>) => MaybePromise<RequestResult<unknown, TBody> | void>;
export interface ResponseTransformContext<TBody = unknown> {
  rawData: unknown;
  request: RequestContext<TBody>;
  response: Response;
  responseType: ResponseType;
}
export type ResponseTransformer<TBody = unknown> = (data: unknown, context: ResponseTransformContext<TBody>) => MaybePromise<unknown>;
export type ResponseTransformSource<TBody = unknown> = ResponseTransformer<TBody> | Array<ResponseTransformer<TBody>>;
export interface InterceptorManager<THandler> {
  clear(): void;
  eject(id: number): void;
  use(handler: THandler): number;
}
export type QueryRequestFactory<TBody = unknown, TQueryKey = unknown> = (context: QueryContext<TQueryKey>) => MaybePromise<RequestInput<TBody>>;
export type RequestInput<TBody = unknown> = string | URL | RequestOptions<TBody> | [string | URL, RequestOptions<TBody>?];
export interface RequestClient {
  defaults: RequestClientOptions;
  interceptors: {
    error: InterceptorManager<ErrorInterceptor>;
    request: InterceptorManager<RequestInterceptor>;
    response: InterceptorManager<ResponseInterceptor>;
  };
  delete<TData = unknown, TBody = unknown>(input: string | URL, options?: RequestOptions<TBody>): Promise<TData>;
  get<TData = unknown, TBody = unknown>(input: string | URL, options?: RequestOptions<TBody>): Promise<TData>;
  head<TData = unknown, TBody = unknown>(input: string | URL, options?: RequestOptions<TBody>): Promise<TData>;
  options<TData = unknown, TBody = unknown>(input: string | URL, options?: RequestOptions<TBody>): Promise<TData>;
  patch<TData = unknown, TBody = unknown>(input: string | URL, body?: BodyInit | TBody, options?: RequestOptions<TBody>): Promise<TData>;
  post<TData = unknown, TBody = unknown>(input: string | URL, body?: BodyInit | TBody, options?: RequestOptions<TBody>): Promise<TData>;
  put<TData = unknown, TBody = unknown>(input: string | URL, body?: BodyInit | TBody, options?: RequestOptions<TBody>): Promise<TData>;
  queryFn<TData = unknown, TBody = unknown, TQueryKey = unknown>(input: RequestInput<TBody> | QueryRequestFactory<TBody, TQueryKey>): (context: QueryContext<TQueryKey>) => Promise<TData>;
  request<TData = unknown, TBody = unknown>(input: RequestInput<TBody>, options?: RequestOptions<TBody>): Promise<TData>;
  send<TData = unknown, TBody = unknown>(input: RequestInput<TBody>, options?: RequestOptions<TBody>): Promise<RequestResult<TData, TBody>>;
}
export declare function isRequestError(error: unknown): error is RequestError;
export declare function createRequestError<TData = unknown, TBody = unknown>(message: string, details: Omit<RequestError<TData, TBody>, 'message' | 'name'>): RequestError<TData, TBody>;
export declare const requestClient: RequestClient;
export declare function createRequest(defaults?: RequestClientOptions): RequestClient;
export declare function request<TData = unknown, TBody = unknown>(input: RequestInput<TBody>, options?: RequestOptions<TBody>): Promise<TData>;
export declare function get<TData = unknown, TBody = unknown>(input: string | URL, options?: RequestOptions<TBody>): Promise<TData>;
export declare function post<TData = unknown, TBody = unknown>(input: string | URL, body?: BodyInit | TBody, options?: RequestOptions<TBody>): Promise<TData>;