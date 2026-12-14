import { DatePipe } from '@angular/common';
import { Component, computed, inject, linkedSignal, resource } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { TrainingSession, TrainingSessionApi } from '../../core/api/training-session-api';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { formatDuration } from '../athlete/training-metrics';
import { historyRoute } from './history-route';

@Component({
  imports: [DatePipe, RouterLink, LoadState, RouteFocus],
  templateUrl: './training-history.html',
  styleUrl: './history.scss',
})
export class TrainingHistory {
  private readonly api = inject(TrainingSessionApi);
  private readonly router = inject(Router);
  readonly context = historyRoute();
  readonly query = toSignal(this.context.route.queryParamMap, { requireSync: true });

  readonly formatDuration = formatDuration;
  private readonly request = linkedSignal(() => ({
    id: this.context.athleteId(),
    page: 0,
    previous: [] as TrainingSession[],
    from: this.query().get('from') ?? '',
    to: this.query().get('to') ?? '',
  }));
  readonly history = resource({
    params: this.request,
    loader: async ({ params }) => {
      const result = await this.api.history(params.id, params.page, params.from, params.to);
      return { ...result, sessions: [...params.previous, ...result.sessions] };
    },
  });
  readonly sessions = computed(() =>
    this.history.hasValue() ? this.history.value().sessions : this.request().previous,
  );

  loadMore() {
    if (!this.history.hasValue() || !this.history.value().hasNext) return;
    const previous = this.history.value().sessions;
    this.request.update((current) => ({ ...current, page: current.page + 1, previous }));
  }

  filter(from: string, to: string) {
    void this.router.navigate([], {
      relativeTo: this.context.route,
      queryParams: { from: from || null, to: to || null },
    });
  }
}
