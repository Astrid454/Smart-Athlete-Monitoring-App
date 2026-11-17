import { Component, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth';
import { RouteFocus } from '../../shared/route-focus';
@Component({
  selector: 'app-landing',
  imports: [RouteFocus],
  template: ` <p class="eyebrow">Your workspace</p>
    <h1 appRouteFocus>
      {{ coach ? 'A clearer view of every athlete.' : 'Your next chapter starts here.' }}
    </h1>
    <p class="muted">
      Welcome, {{ auth.user()?.fullName }}. You’re signed in as
      {{ coach ? 'a Coach' : 'an Athlete' }}.
    </p>
    <section class="card" aria-labelledby="coming-title">
      <span class="badge">Coming next · {{ coach ? 'SAM-08' : 'SAM-09' }}</span>
      <h2 id="coming-title">{{ coach ? 'Coach dashboard' : 'Athlete dashboard' }}</h2>
      <p class="muted">
        {{
          coach
            ? 'Your assigned athletes and their training overview will live here.'
            : 'Your personal training overview will live here.'
        }}
      </p>
      <p class="note">The workspace is ready. Dashboard features are planned for the next issue.</p>
    </section>`,
  styles: `
    .card {
      margin-top: 2.5rem;
      max-width: 55rem;
    }
    .badge {
      display: inline-block;
      color: var(--secondary);
      border: 1px solid var(--border);
      border-radius: 2rem;
      padding: 0.3rem 0.75rem;
      font-size: 0.75rem;
      margin-bottom: 1.5rem;
    }
    h2 {
      font-size: 1.75rem;
    }
    .note {
      font-size: 0.85rem;
      margin-bottom: 0;
    }
  `,
})
export class Landing {
  readonly auth = inject(AuthService);
  readonly coach = this.auth.user()?.role === 'COACH';
}
