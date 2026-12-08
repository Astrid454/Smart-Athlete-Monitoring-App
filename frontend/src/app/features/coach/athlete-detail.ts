import { Location } from '@angular/common';
import {
  afterNextRender,
  Component,
  computed,
  inject,
  Injector,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { RouteFocus } from '../../shared/route-focus';
import { AthleteApi, AthleteProfile } from '../../core/api/athlete-api';
import { apiErrorMessage } from '../../core/api/api-error';
import { routeAthleteId } from './coach-view';
import { LoadState } from '../../shared/load-state';

@Component({
  imports: [RouterLink, RouteFocus, LoadState],
  templateUrl: './athlete-detail.html',
  styleUrl: './coach.scss',
  styles: `
    dialog {
      color: var(--text);
      width: min(28rem, calc(100% - 2rem));
    }
    dialog::backdrop {
      background: rgb(0 0 0 / 65%);
    }
  `,
})
export class AthleteDetail {
  private readonly data = inject(AthleteApi);
  private readonly injector = inject(Injector);
  readonly athleteId = routeAthleteId();
  readonly profile = resource({
    params: () => this.athleteId(),
    loader: ({ params }) => (params === null ? Promise.resolve(null) : this.data.profile(params)),
  });
  readonly loadError = computed(() =>
    apiErrorMessage(this.profile.error(), 'Could not load the athlete profile. Please try again.'),
  );
  readonly deactivated = signal<number | null>(null);
  readonly athlete = computed(() => {
    const athlete = this.profile.value();
    return athlete && this.deactivated() === athlete.id ? { ...athlete, enabled: false } : athlete;
  });
  private readonly saved = inject(Location).getState() as {
    athleteSaved?: number;
    created?: boolean;
  };
  readonly feedback = computed(() => {
    if (this.deactivated() === this.athleteId()) return 'Athlete account deactivated.';
    if (this.saved.athleteSaved === this.athleteId()) {
      return this.saved.created ? 'Athlete added.' : 'Athlete updated.';
    }
    return '';
  });
  readonly error = signal('');
  readonly pending = signal(false);

  open(dialog: HTMLDialogElement): void {
    this.error.set('');
    dialog.showModal();
  }

  async deactivate(
    athlete: AthleteProfile,
    dialog: HTMLDialogElement,
    heading: HTMLElement,
  ): Promise<void> {
    if (this.pending()) return;
    this.pending.set(true);
    this.error.set('');
    try {
      await this.data.deactivate(athlete.id);
      this.deactivated.set(athlete.id);
      if (dialog.open) dialog.close();
      afterNextRender(() => heading.focus(), { injector: this.injector });
    } catch (error) {
      this.error.set(apiErrorMessage(error, 'Could not deactivate the account. Please try again.'));
    } finally {
      this.pending.set(false);
    }
  }
}
