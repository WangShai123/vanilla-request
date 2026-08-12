import { createRequestError } from '../core/error.ts';
import type { RequestContext, UploadProgress } from '../core/types.ts';

export function executeXHR<TBody>(
  context: RequestContext<TBody>
): Promise<Response> {
  if (typeof XMLHttpRequest === 'undefined') {
    throw new TypeError(
      'vanilla-request requires XMLHttpRequest for upload progress'
    );
  }

  return new Promise<Response>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const url = context.url.toString();
    const method = context.method;
    let settled = false;

    xhr.open(method, url, true);
    xhr.responseType = 'arraybuffer';
    xhr.withCredentials = shouldSendCredentials(context);

    context.headers.forEach((value, key) => {
      xhr.setRequestHeader(key, value);
    });

    xhr.upload.onprogress = (event) => {
      context.options.onUploadProgress?.(createUploadProgress(event));
    };

    xhr.onload = () => {
      settled = true;
      resolve(createXHRResponse(xhr));
    };

    xhr.onerror = () => {
      settled = true;
      reject(
        createRequestError('Network request failed', {
          code: 'NETWORK_ERROR',
          request: context,
        })
      );
    };

    xhr.ontimeout = () => {
      settled = true;
      reject(
        createRequestError('Network request timed out', {
          code: 'TIMEOUT',
          request: context,
        })
      );
    };

    xhr.onabort = () => {
      settled = true;
      reject(new DOMException('Aborted', 'AbortError'));
    };

    const abort = () => {
      if (!settled) xhr.abort();
    };

    context.init.signal?.addEventListener('abort', abort, { once: true });

    xhr.send(context.init.body as XMLHttpRequestBodyInit | null | undefined);
  });
}

function shouldSendCredentials<TBody>(context: RequestContext<TBody>) {
  if (context.init.credentials === 'include') return true;
  if (context.init.credentials === 'omit') return false;
  if (context.init.credentials && context.init.credentials !== 'same-origin') {
    return false;
  }

  if (typeof location === 'undefined') return false;

  try {
    return (
      new URL(context.url.toString(), location.href).origin === location.origin
    );
  } catch {
    return false;
  }
}

function createUploadProgress(event: ProgressEvent): UploadProgress {
  const total = event.lengthComputable ? event.total : undefined;
  return {
    lengthComputable: event.lengthComputable,
    loaded: event.loaded,
    progress: total ? event.loaded / total : undefined,
    total,
  };
}

function createXHRResponse(xhr: XMLHttpRequest) {
  const body = xhr.response === null ? undefined : xhr.response;

  return new Response(body, {
    headers: parseXHRHeaders(xhr.getAllResponseHeaders()),
    status: xhr.status === 1223 ? 204 : xhr.status,
    statusText: xhr.statusText,
  });
}

function parseXHRHeaders(rawHeaders: string) {
  const headers = new Headers();

  rawHeaders
    .trim()
    .split(/[\r\n]+/)
    .filter(Boolean)
    .forEach((line) => {
      const index = line.indexOf(':');
      if (index < 0) return;
      const key = line.slice(0, index).trim();
      const value = line.slice(index + 1).trim();
      headers.append(key, value);
    });

  return headers;
}
