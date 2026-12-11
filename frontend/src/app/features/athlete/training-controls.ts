import { Component, computed, input, output } from '@angular/core';
import {
  intensities,
  Intensity,
  SessionState,
  TrainingCommand,
} from '../../core/api/training-session-api';

@Component({
  selector: 'app-training-controls',
  template: `
    <div class="controls" role="group" aria-label="Session controls">
      <button
        #primary
        type="button"
        class="primary"
        [attr.aria-disabled]="primaryDisabled()"
        (click)="send(primaryAction().command)"
      >
        {{ primaryAction().label }}
      </button>
      @if (state() === 'ACTIVE' || state() === 'PAUSED') {
        <button type="button" [attr.aria-disabled]="busy()" (click)="send('complete', primary)">
          Stop
        </button>
      }
    </div>
  `,
  styles: `
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem;
    }
    [aria-disabled='true'] {
      opacity: 0.65;
      cursor: wait;
    }
  `,
})
export class TrainingControls {
  readonly state = input.required<SessionState | null>();
  readonly busy = input(false);
  readonly canTrain = input(true);
  readonly command = output<TrainingCommand>();
  readonly primaryAction = computed<{ command: TrainingCommand; label: string }>(() => {
    switch (this.state()) {
      case 'ACTIVE':
        return { command: 'pause', label: 'Pause' };
      case 'PAUSED':
        return { command: 'resume', label: 'Resume' };
      default:
        return { command: 'start', label: 'Start' };
    }
  });
  readonly primaryDisabled = computed(
    () => this.busy() || (!this.canTrain() && this.primaryAction().command !== 'pause'),
  );

  send(command: TrainingCommand, focusAfterStop?: HTMLButtonElement): void {
    if (this.busy() || (!this.canTrain() && (command === 'start' || command === 'resume'))) return;
    focusAfterStop?.focus();
    this.command.emit(command);
  }
}

@Component({
  selector: 'app-intensity-selector',
  template: `
    <label>
      Training intensity
      <select [value]="value()" [disabled]="busy()" (change)="choose($event)">
        @for (intensity of options; track intensity) {
          <option [value]="intensity" [selected]="value() === intensity">{{ intensity }}</option>
        }
      </select>
    </label>
  `,
  styles: `
    label {
      display: grid;
      gap: 0.35rem;
    }
    select {
      font: inherit;
      color: var(--text);
      color-scheme: dark;
      background: var(--background);
      border: 1px solid var(--border);
      border-radius: 0.65rem;
      min-height: 2.75rem;
      padding: 0.45rem;
      max-width: 100%;
    }
  `,
})
export class IntensitySelector {
  readonly options = intensities;
  readonly value = input.required<Intensity>();
  readonly busy = input(false);
  readonly selection = output<Intensity>();

  choose(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const intensity = this.options.find((option) => option === select.value);
    select.value = this.value();
    if (intensity) this.selection.emit(intensity);
  }
}
