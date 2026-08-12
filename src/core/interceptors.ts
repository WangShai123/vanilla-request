import type { InterceptorManager, RequestResult } from './types.ts';

export interface InternalInterceptorManager<
  THandler,
> extends InterceptorManager<THandler> {
  handlers(): THandler[];
}

export function createInterceptorManager<
  THandler,
>(): InternalInterceptorManager<THandler> {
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

export function isRequestResult<TData, TBody>(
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
