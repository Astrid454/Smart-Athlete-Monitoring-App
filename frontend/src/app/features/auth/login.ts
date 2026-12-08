import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { apiErrorMessage, httpStatus } from '../../core/api/api-error';
import { AuthService, safeReturnUrl } from '../../core/auth/auth';
import { Brand } from '../../shared/brand';
import { RouteFocus } from '../../shared/route-focus';
@Component({
  selector: 'app-login',
  imports: [ReactiveFormsModule, Brand, RouteFocus],
  templateUrl: './login.html',
  styleUrl: './login.scss',
})
export class Login {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  readonly submitting = signal(false);
  readonly submitted = signal(false);
  readonly error = signal('');
  readonly showPassword = signal(false);
  readonly restoreFailed = this.auth.restoreFailed;
  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email, Validators.maxLength(254)],
    }),
    password: new FormControl('', {
      nonNullable: true,
      validators: [
        Validators.required,
        (control) =>
          new TextEncoder().encode(control.value).length <= 72 ? null : { length: true },
      ],
    }),
  });
  showFieldError(field: 'email' | 'password'): boolean {
    const control = this.form.controls[field];
    return control.invalid && (control.dirty || control.touched || this.submitted());
  }
  async submit(): Promise<void> {
    if (this.submitting()) return;
    this.submitted.set(true);
    this.form.controls.email.setValue(this.form.controls.email.value.trim());
    this.form.markAllAsTouched();
    if (this.form.invalid) return;
    this.submitting.set(true);
    this.error.set('');
    try {
      const { email, password } = this.form.getRawValue();
      await this.auth.login(email, password);
      this.form.controls.password.reset();
      await this.openWorkspace();
    } catch (error) {
      const status = httpStatus(error);
      this.error.set(
        status === 400 || status === 401
          ? 'Invalid email or password. Please try again.'
          : apiErrorMessage(error, 'Could not sign in. Please try again.'),
      );
    } finally {
      this.submitting.set(false);
    }
  }

  async retryRestore(): Promise<void> {
    if (this.submitting()) return;
    this.submitting.set(true);
    this.error.set('');
    try {
      await this.auth.restore(true);
      if (this.auth.restoreFailed())
        this.error.set('Could not verify your session. Try again or sign in.');
      else if (!this.auth.user()) this.error.set('Your session has ended. Sign in again.');
      else await this.openWorkspace();
    } finally {
      this.submitting.set(false);
    }
  }

  private async openWorkspace(): Promise<void> {
    const user = this.auth.user();
    if (user) {
      await this.router.navigateByUrl(
        safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), user.role),
        { replaceUrl: true },
      );
    }
  }
}
