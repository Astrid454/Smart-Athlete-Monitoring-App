import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService, homeFor } from '../core/auth/auth';
import { Brand } from './brand';
import { RouteFocus } from './route-focus';
@Component({
  selector: 'app-not-found',
  imports: [RouterLink, Brand, RouteFocus],
  template: ` <app-brand />
    <main>
      <p class="eyebrow">404 · Page not found</p>
      <h1 appRouteFocus>Let’s get you back on track.</h1>
      <p class="muted">The page you’re looking for doesn’t exist.</p>
      <a class="button primary" [routerLink]="destination">{{
        auth.authenticated() ? 'Back to workspace' : 'Back to sign in'
      }}</a>
    </main>`,
  styles: `
    :host {
      display: block;
      padding: 2rem;
    }
    main {
      max-width: 45rem;
      margin: 15vh auto;
    }
  `,
})
export class NotFound {
  readonly auth = inject(AuthService);
  readonly destination = this.auth.user() ? homeFor(this.auth.user()!.role) : '/login';
}
