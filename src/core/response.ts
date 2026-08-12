import { createRequestError } from './error.ts';
import type {
  RequestContext,
  RequestResult,
  ResponseTransformContext,
  ResponseTransformSource,
  ResponseType,
} from './types.ts';

export async function parseResponse<TData, TBody>(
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

export function toResponseTransformers<TBody>(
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

export async function assertStatus<TData, TBody>(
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
