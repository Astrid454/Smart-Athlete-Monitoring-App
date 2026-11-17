import { Component } from '@angular/core';
@Component({
  selector: 'app-brand',
  template: `<span class="mark" aria-hidden="true">S↗</span
    ><span class="name">SAM<small>Smart Athlete Monitoring</small></span>`,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: 0.75rem;
    }
    .mark {
      background: var(--primary);
      color: var(--background);
      padding: 0.4rem;
      border-radius: 0.7rem;
      font-size: 1.4rem;
      font-weight: 800;
    }
    .name {
      font-weight: 750;
      letter-spacing: 0.08em;
    }
    small {
      display: block;
      font-size: 0.65rem;
      font-weight: 400;
      letter-spacing: 0;
      color: var(--muted);
    }
  `,
})
export class Brand {}
