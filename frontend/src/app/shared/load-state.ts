import { Component, input, output } from '@angular/core';

@Component({
  selector: 'app-load-state',
  template: `
    @if (loading()) {
      <p class="card" role="status">Loading {{ subject() }}…</p>
    } @else if (failed()) {
      <div class="card">
        <p role="alert">{{ message() || 'Could not load ' + subject() + '. Please try again.' }}</p>
        <button type="button" (click)="retry.emit()">Try again</button>
      </div>
    }
  `,
})
export class LoadState {
  readonly subject = input.required<string>();
  readonly loading = input.required<boolean>();
  readonly failed = input.required<boolean>();
  readonly message = input('');
  readonly retry = output<void>();
}
