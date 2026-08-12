import type { RequestContext } from '../core/types.ts';
import { executeFetch, getFetch } from './fetch.ts';
import { executeXHR } from './xhr.ts';

export async function executeTransport<TBody>(
  fetcher: typeof fetch | undefined,
  context: RequestContext<TBody>
) {
  if (context.options.onUploadProgress) {
    return executeXHR(context);
  }

  return executeFetch(getFetch(fetcher), context);
}
