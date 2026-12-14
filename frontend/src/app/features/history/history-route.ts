import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { AuthService } from '../../core/auth/auth';

export function historyRoute() {
  const route = inject(ActivatedRoute);
  const auth = inject(AuthService);
  const params = toSignal(route.paramMap, { initialValue: route.snapshot.paramMap });
  return {
    route,
    athleteId: () => Number(params().get('id') ?? auth.user()?.id),
    sessionId: () => Number(params().get('sessionId')),
  };
}
