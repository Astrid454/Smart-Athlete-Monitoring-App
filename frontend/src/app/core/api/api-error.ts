import { HttpErrorResponse } from '@angular/common/http';

export function httpStatus(error: unknown): number | undefined {
  return error instanceof HttpErrorResponse ? error.status : undefined;
}

export function apiErrorMessage(error: unknown, fallback: string): string {
  switch (httpStatus(error)) {
    case 0:
      return 'Could not reach the server. Check your connection and try again.';
    case 401:
      return 'Your session has ended. Sign in again.';
    case 403:
      return 'You do not have permission for this action.';
    case 404:
      return 'This resource is unavailable.';
    default:
      return fallback;
  }
}
