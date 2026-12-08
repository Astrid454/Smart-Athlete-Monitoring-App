import { inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute } from '@angular/router';
import { map } from 'rxjs';

export function routeAthleteId() {
  const route = inject(ActivatedRoute);
  return toSignal(
    route.paramMap.pipe(
      map((params) => {
        const id = params.get('id');
        return id === null ? null : /^\d+$/.test(id) ? Number(id) : NaN;
      }),
    ),
    {
      requireSync: true,
    },
  );
}
