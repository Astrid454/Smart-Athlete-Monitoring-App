import { computed, inject, Injectable, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { apiErrorMessage, httpStatus } from '../../core/api/api-error';
import { AthleteApi, AthleteProfile } from '../../core/api/athlete-api';
import {
  HeartRateAlert,
  Measurement,
  Intensity,
  TrainingCommand,
  TrainingSession,
  TrainingSessionApi,
} from '../../core/api/training-session-api';
import { AuthService, AuthUser } from '../../core/auth/auth';

import { TrainingWebSocket } from '../../core/websocket/training-websocket';

// Keep sub-millisecond precision for UTC Instants from Spring.
function timestamp(value: string): string {
  return value.slice(0, 19) + value.slice(19, -1).replace('.', '').padEnd(9, '0');
}

interface TrainingContext {
  readonly user: AuthUser;
  readonly athleteId: number;
}

@Injectable()
export class TrainingSessionStore {
  private readonly live = inject(TrainingWebSocket);
  private readonly readings = signal<Measurement[]>([]);
  private readonly history = signal<HeartRateAlert[]>([]);
  private readonly liveAlert = signal<HeartRateAlert | null>(null);
  readonly alerts = computed(() => (this.currentContext() ? this.history() : []));
  readonly alertError = signal(false);
  private refreshPending = false;
  readonly connection = this.live.status;
  readonly samples = computed(() => (this.currentContext() ? this.readings() : []));
  readonly sampleError = signal(false);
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
  readonly warning = computed(() => {
    const session = this.session();
    if (!session || session.state === 'COMPLETED') return null;
    const latest = this.samples().at(-1);
    const alert = this.liveAlert();
    // STOMP may deliver the triggering alert before its measurement.
    const live =
      alert?.sessionId === session.id &&
      (!latest || timestamp(alert.recordedAt) >= timestamp(latest.recordedAt));
    const reading = live ? alert : latest;
    if (!reading || reading.heartRateBpm <= session.thresholdBpm) return null;
    return { bpm: reading.heartRateBpm, time: reading.recordedAt, live };
  });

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
      this.close();
      const context = { user, athleteId: athlete.id };
      this.context.set(context);
      this.live.connect(
        athlete.id,
        (session) => this.accept(context, session),
        (sample) => this.merge(context, [sample]),
        () => {
          if (context !== this.currentContext()) return;
          if (this.pending()) this.refreshPending = true;
          else void this.refresh();
        },
        (alert) => this.mergeAlerts(context, [alert], true),
      );
      this.initialized.set(false);
      this.commandFailure.set('');
      this.enabled.set(athlete.enabled);
    }
    await this.refresh();
  }

  close(): void {
    this.live.disconnect();
    this.context.set(null);
    this.history.set([]);
    this.liveAlert.set(null);
    this.alertError.set(false);
    this.pending.set(null);
    this.snapshot.set(null);
    this.readings.set([]);
    this.sampleError.set(false);
    this.refreshPending = false;
  }

  private finish(context: TrainingContext): void {
    if (context !== this.currentContext()) return;
    this.pending.set(null);
    if (this.refreshPending) {
      this.refreshPending = false;
      void this.refresh();
    }
  }

  async refresh(): Promise<void> {
    const context = this.currentContext();
    if (!context || this.pending()) return;
    this.pending.set('load');
    this.commandFailure.set('');
    try {
      await this.synchronize(context, this.initialized());
    } finally {
      this.finish(context);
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

  private mergeAlerts(context: TrainingContext, incoming: HeartRateAlert[], live = false): void {
    if (context !== this.currentContext()) return;
    const alerts = new Map(this.history().map((alert) => [alert.alertId, alert]));
    for (const alert of incoming) {
      if (alert.athleteId !== context.athleteId || alerts.has(alert.alertId)) continue;
      alerts.set(alert.alertId, alert);
      if (live && alert.alertId > (this.liveAlert()?.alertId ?? 0)) this.liveAlert.set(alert);
    }
    const sorted = [...alerts.values()].sort(
      (a, b) =>
        timestamp(b.createdAt).localeCompare(timestamp(a.createdAt)) || b.alertId - a.alertId,
    );
    this.history.set(sorted.slice(0, 20));
  }

  async refreshAlerts(): Promise<void> {
    const context = this.currentContext();
    if (!context) return;
    try {
      const alerts = await this.api.alerts(context.athleteId);
      if (context !== this.currentContext()) return;
      this.mergeAlerts(context, alerts);
      this.alertError.set(false);
    } catch (error) {
      if (context !== this.currentContext()) return;
      if ([401, 403, 404].includes(httpStatus(error) ?? 0)) {
        this.history.set([]);
        this.liveAlert.set(null);
      }
      this.alertError.set(true);
    }
  }

  private merge(context: TrainingContext, incoming: Measurement[]): void {
    const current = this.session();
    if (!current || context !== this.currentContext()) return;
    const samples = new Map(this.readings().map((sample) => [sample.sampleId, sample]));
    for (const sample of incoming) {
      if (sample.sessionId === current.id && sample.athleteId === context.athleteId) {
        samples.set(sample.sampleId, sample);
      }
    }
    const sorted = [...samples.values()].sort(
      (a, b) =>
        timestamp(a.recordedAt).localeCompare(timestamp(b.recordedAt)) ||
        a.measurementId - b.measurementId,
    );
    this.readings.set(sorted.slice(-60));
  }

  private async recover(context: TrainingContext, id: number): Promise<void> {
    try {
      const samples = await this.api.measurements(id);
      if (context !== this.currentContext() || id !== this.session()?.id) return;
      this.merge(context, samples);
      this.sampleError.set(false);
    } catch (error) {
      if (context !== this.currentContext() || id !== this.session()?.id) return;
      if ([401, 403, 404].includes(httpStatus(error) ?? 0)) {
        this.accept(context, null);
        this.loadFailure.set('Access to this training session was denied.');
      } else this.sampleError.set(true);
    }
  }

  private accept(context: TrainingContext, session: TrainingSession | null, refresh = false): void {
    if (this.currentContext() !== context) return;
    const previous = this.session();
    if (session && session.athleteId !== context.athleteId) return;
    if (session && previous) {
      if (session.id < previous.id) return;
      // The command response and its STOMP notification can be identical.
      if (
        !refresh &&
        session.id === previous.id &&
        session.asOf === previous.asOf &&
        session.state === previous.state &&
        session.intensity === previous.intensity
      )
        return;
      if (
        session.id === previous.id &&
        (timestamp(session.asOf) < timestamp(previous.asOf) ||
          (previous.state === 'COMPLETED' && session.state !== 'COMPLETED'))
      ) {
        if (refresh) void this.recover(context, previous.id);
        return;
      }
    }
    const changed = previous?.id !== session?.id;
    if (changed) {
      this.readings.set([]);
      this.sampleError.set(false);
    }
    this.live.watch(session?.state === 'COMPLETED' ? undefined : session?.id);
    this.snapshot.set(session ? { session, receivedAt: performance.now() } : null);
    if (session && (refresh || changed || previous?.state !== session.state)) {
      void this.recover(context, session.id);
    }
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
      if (this.currentContext() !== context) return false;
      const latest = this.session();
      // On a timestamp tie, keep the event received while this REST read was in flight.
      if (
        latest &&
        latest !== previous &&
        latest.id === session?.id &&
        timestamp(latest.asOf) === timestamp(session.asOf)
      ) {
        void this.recover(context, latest.id);
      } else if (session || !latest) {
        this.accept(context, session, true);
      }
      void this.refreshAlerts();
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
      this.finish(context);
    }
  }
}
