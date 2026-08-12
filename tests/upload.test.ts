import { createQuery } from 'vanilla-signal-query';
import { afterEach, describe, expect, it, vi } from 'vite-plus/test';

import { createRequest } from '../src/index.ts';

interface XHRCall {
  body: XMLHttpRequestBodyInit | null | undefined;
  headers: Record<string, string>;
  method: string;
  url: string;
}

const xhrCalls: XHRCall[] = [];

afterEach(() => {
  xhrCalls.length = 0;
  vi.unstubAllGlobals();
});

describe('upload progress', () => {
  it('switches to XMLHttpRequest when upload progress is requested', async () => {
    const fetcher = vi.fn(() =>
      Promise.resolve(new Response('{}'))
    ) as unknown as typeof fetch;
    const progress: Array<{
      loaded: number;
      progress?: number;
      total?: number;
    }> = [];
    const api = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
      fetch: fetcher,
    });

    vi.stubGlobal('XMLHttpRequest', createMockXMLHttpRequest());

    const form = new FormData();
    form.append('file', new Blob(['avatar']), 'avatar.txt');

    const data = await api.post<{ ok: boolean }>('photos', form, {
      onUploadProgress(event) {
        progress.push({
          loaded: event.loaded,
          progress: event.progress,
          total: event.total,
        });
      },
    });

    expect(data).toEqual({
      data: {
        id: 1,
      },
      ok: true,
    });
    expect(fetcher).not.toHaveBeenCalled();
    expect(xhrCalls).toHaveLength(1);
    expect(xhrCalls[0].method).toBe('POST');
    expect(xhrCalls[0].url).toBe('https://jsonplaceholder.typicode.com/photos');
    expect(xhrCalls[0].body).toBe(form);
    expect(progress).toEqual([
      {
        loaded: 50,
        progress: 0.5,
        total: 100,
      },
      {
        loaded: 100,
        progress: 1,
        total: 100,
      },
    ]);
  });

  it('keeps request and response interceptors on the XHR upload path', async () => {
    const api = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
    });

    vi.stubGlobal('XMLHttpRequest', createMockXMLHttpRequest());

    api.interceptors.request.use((context) => {
      context.headers.set('Authorization', 'Bearer upload-token');
    });
    api.interceptors.response.use((result) => {
      const data = result.data as { data: { id: number }; ok: boolean };
      return data.data;
    });

    const data = await api.post<{ id: number }>('photos', new FormData(), {
      onUploadProgress() {},
    });

    expect(data).toEqual({ id: 1 });
    expect(xhrCalls[0].headers.authorization).toBe('Bearer upload-token');
  });

  it('works through queryFn when upload progress is requested', async () => {
    const progress: number[] = [];
    const api = createRequest({
      baseURL: 'https://jsonplaceholder.typicode.com/',
    });

    vi.stubGlobal('XMLHttpRequest', createMockXMLHttpRequest());

    const query = createQuery<{ data: { id: number }; ok: boolean }>({
      normalize: false,
      queryFn: api.queryFn<{ data: { id: number }; ok: boolean }>(() => ({
        body: new FormData(),
        method: 'POST',
        onUploadProgress(event) {
          if (event.progress !== undefined) {
            progress.push(event.progress);
          }
        },
        url: 'photos',
      })),
      queryKey: ['photos', 'upload'],
    });

    await query.promise();

    expect(query()).toEqual({
      data: {
        id: 1,
      },
      ok: true,
    });
    expect(progress).toEqual([0.5, 1]);
    expect(xhrCalls[0].url).toBe('https://jsonplaceholder.typicode.com/photos');

    query.destroy();
  });
});

function createMockXMLHttpRequest() {
  return class MockXMLHttpRequest {
    onabort: (() => void) | null = null;
    onerror: (() => void) | null = null;
    onload: (() => void) | null = null;
    ontimeout: (() => void) | null = null;
    response: ArrayBuffer | null = null;
    responseType = '';
    status = 200;
    statusText = 'OK';
    upload: {
      onprogress: ((event: ProgressEvent) => void) | null;
    } = {
      onprogress: null,
    };
    withCredentials = false;

    #headers: Record<string, string> = {};
    #method = 'GET';
    #url = '';

    abort() {
      this.onabort?.();
    }

    getAllResponseHeaders() {
      return 'Content-Type: application/json\r\n';
    }

    open(method: string, url: string) {
      this.#method = method;
      this.#url = url;
    }

    send(body?: XMLHttpRequestBodyInit | null) {
      xhrCalls.push({
        body,
        headers: this.#headers,
        method: this.#method,
        url: this.#url,
      });
      this.upload.onprogress?.({
        lengthComputable: true,
        loaded: 50,
        total: 100,
      } as ProgressEvent);
      this.upload.onprogress?.({
        lengthComputable: true,
        loaded: 100,
        total: 100,
      } as ProgressEvent);
      this.response = new TextEncoder().encode(
        JSON.stringify({
          data: {
            id: 1,
          },
          ok: true,
        })
      ).buffer;
      this.onload?.();
    }

    setRequestHeader(key: string, value: string) {
      this.#headers[key] = value;
    }
  };
}
