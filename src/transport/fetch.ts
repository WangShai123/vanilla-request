import { createRequestError, isAbortError } from '../core/error.ts';
import type { RequestContext } from '../core/types.ts';

export async function executeFetch<TBody>(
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

export function getFetch(fetcher: typeof fetch | undefined) {
  if (fetcher) return fetcher;
  if (typeof fetch === 'function') return fetch;
  throw new TypeError('vanilla-request requires a fetch implementation');
}
