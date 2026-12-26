import { Injectable, NestInterceptor, ExecutionContext, CallHandler } from '@nestjs/common';
import { Observable } from 'rxjs';
import { map } from 'rxjs/operators';

export interface ResponseShape<T> {
  data: T;
  meta?: unknown;
}

@Injectable()
export class ResponseInterceptor<T> implements NestInterceptor<T, T | ResponseShape<T>> {
  intercept(context: ExecutionContext, next: CallHandler<T>): Observable<T | ResponseShape<T>> {
    if (context.getType?.() === 'ws') {
      return next.handle();
    }

    return next.handle().pipe(
      map((payload) => {
        if (
          payload !== null &&
          typeof payload === 'object' &&
          'data' in payload &&
          'meta' in payload
        ) {
          return payload as ResponseShape<T>;
        }
        return { data: payload };
      }),
    );
  }
}
