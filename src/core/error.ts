import type { RequestError } from './types.ts';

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

export function isAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}
