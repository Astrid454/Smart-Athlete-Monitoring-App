import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage, httpStatus } from '../../core/api/api-error';
import { AthleteApi, AthleteProfile } from '../../core/api/athlete-api';
import {
  Intensity,
  TrainingCommand,
  TrainingSession,
  TrainingSessionApi,
} from '../../core/api/training-session-api';
import { AuthService, AuthUser } from '../../core/auth/auth';

interface TrainingContext {
  readonly user: AuthUser;
  readonly athleteId: number;
}

@Injectable()
export class TrainingSessionStore {
  private readonly auth = inject(AuthService);
  private readonly api = inject(TrainingSessionApi);
  private readonly athletes = inject(AthleteApi);
  private readonly context = signal<TrainingContext | null>(null);
  private readonly snapshot = signal<{ session: TrainingSession; receivedAt: number } | null>(null);
  private readonly pending = signal<'load' | 'command' | null>(null);
  private readonly loadFailure = signal('');
  private readonly commandFailure = signal('');
  private readonly enabled = signal(false);
  private readonly initialized = signal(false);

  readonly session = computed(() =>
    this.currentContext() ? (this.snapshot()?.session ?? null) : null,
  );
  readonly loading = computed(() => this.pending() === 'load');
  readonly updating = computed(() => this.pending() === 'command');
  readonly loadError = this.loadFailure.asReadonly();
  readonly commandError = this.commandFailure.asReadonly();
  readonly canTrain = this.enabled.asReadonly();
  readonly ready = computed(
    () => !!this.currentContext() && this.initialized() && !this.loadError(),
  );

  async open(athlete: AthleteProfile): Promise<void> {
    const user = this.auth.user();
    if (!user || (user.role === 'ATHLETE' && user.id !== athlete.id)) return;
    const current = this.currentContext();
    if (!current || current.athleteId !== athlete.id) {
      this.context.set({ user, athleteId: athlete.id });
      this.snapshot.set(null);
      this.pending.set(null);
      this.initialized.set(false);
      this.commandFailure.set('');
      this.enabled.set(athlete.enabled);
    }
    await this.refresh();
  }

  async refresh(): Promise<void> {
    const context = this.currentContext();
    if (!context || this.pending()) return;
    this.pending.set('load');
    this.commandFailure.set('');
    try {
      await this.synchronize(context, this.initialized());
    } finally {
      if (this.currentContext() === context) this.pending.set(null);
    }
  }

  durationAt(now: number): number | null {
    const session = this.session();
    const snapshot = this.snapshot();
    if (!session || !snapshot) return null;
    const elapsed = session.state === 'ACTIVE' ? Math.max(0, now - snapshot.receivedAt) : 0;
    return session.activeDurationMs + elapsed;
  }

  async control(command: TrainingCommand, intensity: Intensity): Promise<void> {
    const context = this.currentContext();
    if (!context) return;
    const session = this.session();
    switch (command) {
      case 'start':
        if (this.canTrain() && (!session || session.state === 'COMPLETED')) {
          await this.run(context, () => this.api.start(context.athleteId, intensity));
        }
        break;
      case 'pause':
        if (session?.state === 'ACTIVE') {
          await this.run(context, () => this.api.transition(session.id, command));
        }
        break;
      case 'resume':
        if (this.canTrain() && session?.state === 'PAUSED') {
          await this.run(context, () => this.api.transition(session.id, command));
        }
        break;
      case 'complete':
        if (session && session.state !== 'COMPLETED') {
          await this.run(context, () => this.api.transition(session.id, command));
        }
    }
  }

  async setIntensity(intensity: Intensity): Promise<void> {
    const context = this.currentContext();
    const session = this.session();
    if (context && this.canTrain() && session && session.state !== 'COMPLETED') {
      await this.run(context, () => this.api.setIntensity(session.id, intensity));
    }
  }

  private currentContext(): TrainingContext | null {
    const context = this.context();
    return context?.user === this.auth.user() ? context : null;
  }

  private accept(context: TrainingContext, session: TrainingSession | null): void {
    if (this.currentContext() !== context) return;
    this.snapshot.set(session ? { session, receivedAt: performance.now() } : null);
  }

  private async synchronize(context: TrainingContext, recheckProfile = false): Promise<boolean> {
    const previous = this.session();
    this.loadFailure.set('');
    try {
      const current = await this.api.current(context.athleteId);
      if (this.currentContext() !== context) return false;
      // The current endpoint uses the same 404 for absent sessions and inaccessible athletes.
      if (context.user.role === 'COACH' && (!current || recheckProfile)) {
        const athlete = await this.athletes.profile(context.athleteId);
        if (this.currentContext() !== context) return false;
        if (!athlete) throw new HttpErrorResponse({ status: 404 });
        this.enabled.set(athlete.enabled);
      }
      const session = current ?? (previous && (await this.api.get(previous.id)));
      this.accept(context, session);
      if (this.currentContext() !== context) return false;
      this.initialized.set(true);
      return true;
    } catch (error) {
      if (this.currentContext() === context) {
        if ([401, 403, 404].includes(httpStatus(error) ?? 0)) this.accept(context, null);
        this.loadFailure.set(
          apiErrorMessage(error, 'Could not load the training session. Try again.'),
        );
      }
      return false;
    }
  }

  private async run(
    context: TrainingContext,
    action: () => Promise<TrainingSession>,
  ): Promise<void> {
    if (this.pending() || !this.ready()) return;
    this.pending.set('command');
    this.commandFailure.set('');
    try {
      this.accept(context, await action());
    } catch (error) {
      if (this.currentContext() !== context) return;
      const status = httpStatus(error);
      if (
        status === 409 ||
        status === 404 ||
        status === 408 ||
        status === 0 ||
        status === undefined ||
        (status >= 200 && status < 300) ||
        status >= 500
      ) {
        const synchronized = await this.synchronize(context, true);
        if (!synchronized) return;
        this.commandFailure.set(
          status === 409
            ? 'The action conflicts with the current training session or athlete status. The latest state is shown.'
            : 'Could not confirm the action. The latest session state is shown.',
        );
      } else if (status === 401 || status === 403) {
        this.accept(context, null);
        this.loadFailure.set(apiErrorMessage(error, 'Access to this training session was denied.'));
      } else {
        this.commandFailure.set(
          apiErrorMessage(
            error,
            status === 400
              ? 'The server rejected the training action. Check the selected intensity.'
              : 'Could not update the training session. Try again.',
          ),
        );
      }
    } finally {
      if (this.currentContext() === context) this.pending.set(null);
    }
  }
}
