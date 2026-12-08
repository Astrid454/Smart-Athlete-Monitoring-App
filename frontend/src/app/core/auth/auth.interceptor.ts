import { HttpInterceptorFn } from '@angular/common/http';
import { DOCUMENT, inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { API_BASE_URL } from '../api/api-config';
import { httpStatus } from '../api/api-error';
import { AuthService } from './auth';

export const authInterceptor: HttpInterceptorFn = (request, next) => {
  const document = inject(DOCUMENT);
  const api = new URL(inject(API_BASE_URL), document.baseURI);
  const url = new URL(request.url, document.baseURI);
  const prefix = api.pathname.replace(/\/$/, '');

  if (
    url.origin !== api.origin ||
    !url.pathname.startsWith(prefix + '/') ||
    url.pathname === prefix + '/auth/login'
  ) {
    return next(request);
  }

  const auth = inject(AuthService);
  const session = auth.activeSession();
  if (!session) return next(request);

  return next(
    request.clone({ setHeaders: { Authorization: 'Bearer ' + session.accessToken } }),
  ).pipe(
    catchError((error: unknown) => {
      if (httpStatus(error) === 401) auth.invalidate(session);
      return throwError(() => error);
    }),
  );
};
