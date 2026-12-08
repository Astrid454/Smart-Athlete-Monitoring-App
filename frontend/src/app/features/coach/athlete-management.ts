import { Component, computed, inject, linkedSignal, resource, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AthleteApi, AthletePage } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { LoadState } from '../../shared/load-state';
import { RouteFocus } from '../../shared/route-focus';
import { AthleteList } from './athlete-list';

@Component({
  imports: [AthleteList, LoadState, RouterLink, RouteFocus],
  templateUrl: './athlete-management.html',
  styleUrl: './coach.scss',
  styles: `
    nav button[aria-disabled='true'] {
      opacity: 0.65;
      cursor: default;
    }
  `,
})
export class AthleteManagement {
  private readonly api = inject(AthleteApi);
  readonly page = signal(0);
  readonly athletes = resource({
    params: () => this.page(),
    loader: ({ params }) => this.api.list(params),
  });
  readonly error = computed(() =>
    apiErrorMessage(this.athletes.error(), 'Could not load athletes. Please try again.'),
  );
  readonly pagination = linkedSignal<AthletePage | undefined, AthletePage | undefined>({
    source: () => (this.athletes.hasValue() ? this.athletes.value() : undefined),
    computation: (result, previous) => result ?? previous?.value,
  });
  readonly search = signal('');
  readonly rows = computed(() => {
    const query = this.search().trim().toLowerCase();
    return (this.athletes.value()?.content ?? []).filter(({ fullName }) =>
      fullName.toLowerCase().includes(query),
    );
  });

  changePage(page: number): void {
    const result = this.pagination();
    if (!result || this.athletes.isLoading() || page < 0 || page >= result.totalPages) return;
    this.search.set('');
    this.page.set(page);
  }
}
