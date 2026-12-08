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
import { AthleteProfile, COACH_DATA } from './coach-data';
import { routeAthleteId, signedInCoachId, trainingStatus } from './coach-view';
import { DemoSports } from './demo-sports';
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
  private readonly data = inject(COACH_DATA);
  private readonly injector = inject(Injector);
  private readonly coachId = signedInCoachId();
  readonly athleteId = routeAthleteId();
  readonly sports = inject(DemoSports);
  readonly overview = resource({
    params: () => this.athleteId(),
    loader: () => this.data.overview(this.coachId),
  });
  readonly deactivated = signal<number | null>(null);
  readonly athlete = computed(() => {
    const athlete = this.overview.value()?.athletes.find(({ id }) => id === this.athleteId());
    return athlete && this.deactivated() === athlete.id ? { ...athlete, enabled: false } : athlete;
  });
  readonly training = computed(() => {
    const athlete = this.athlete();
    const overview = this.overview.value();
    return athlete && overview ? trainingStatus(overview, athlete.id) : 'No session';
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
      await this.data.deactivate(this.coachId, athlete.id);
      this.deactivated.set(athlete.id);
      if (dialog.open) dialog.close();
      afterNextRender(() => heading.focus(), { injector: this.injector });
    } catch {
      this.error.set('Could not deactivate the account. Please try again.');
    } finally {
      this.pending.set(false);
    }
  }
}
