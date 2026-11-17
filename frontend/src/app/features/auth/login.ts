import { Component, inject, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService, DEMO_PASSWORD, Role, safeReturnUrl } from '../../core/auth/auth';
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
  readonly demoPassword = DEMO_PASSWORD;
  readonly form = new FormGroup({
    email: new FormControl('', {
      nonNullable: true,
      validators: [Validators.required, Validators.email],
    }),
    password: new FormControl('', { nonNullable: true, validators: [Validators.required] }),
  });
  useDemo(role: Role): void {
    this.form.setValue({ email: `${role.toLowerCase()}@example.test`, password: DEMO_PASSWORD });
    this.error.set('');
  }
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
      const user = this.auth.user();
      if (user)
        await this.router.navigateByUrl(
          safeReturnUrl(this.route.snapshot.queryParamMap.get('returnUrl'), user.role),
        );
    } catch {
      this.error.set('Invalid email or password. Please try again.');
    } finally {
      this.submitting.set(false);
    }
  }
}
