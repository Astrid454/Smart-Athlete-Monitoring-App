import { Component, input } from '@angular/core';

@Component({
  selector: 'app-summary-card',
  template: `
    <div class="card">
      <h2>{{ label() }}</h2>
      <p class="value">{{ count() }}</p>
      @if (detail()) {
        <p class="muted">{{ detail() }}</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: block;
    }
    .card {
      height: 100%;
      padding: 1.25rem;
    }
    h2 {
      font-size: 1rem;
      margin-bottom: 0.4rem;
    }
    p {
      margin-bottom: 0;
    }
    .value {
      color: var(--primary);
      font-size: 2rem;
      font-weight: 700;
    }
  `,
})
export class SummaryCard {
  readonly label = input.required<string>();
  readonly count = input.required<number>();
  readonly detail = input('');
}
