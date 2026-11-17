import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AUTH_PROVIDER, AuthService, DEMO_PASSWORD } from '../../core/auth/auth';
import { Login } from './login';
describe('Login', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes)] }));
  it('keeps untouched fields free of validation messages and invalid state', async () => {
    const harness = await RouterTestingHarness.create('/login');
    expect(harness.routeNativeElement?.querySelector('#email-error')).toBeNull();
    expect(harness.routeNativeElement?.querySelector('#password-error')).toBeNull();
    for (const field of ['email', 'password']) {
      const input = harness.routeNativeElement!.querySelector(`#${field}`)!;
      expect(input.getAttribute('aria-invalid')).toBe('false');
      expect(input.getAttribute('aria-describedby')).toBeNull();
    }
  });
  it('shows errors for a blurred field while leaving untouched fields alone', async () => {
    const harness = await RouterTestingHarness.create('/login');
    harness.routeNativeElement!.querySelector('#email')!.dispatchEvent(new Event('blur'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('#email-error')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('#password-error')).toBeNull();
  });
  it('shows errors after editing and clears them when the field becomes valid', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const email = harness.routeNativeElement!.querySelector<HTMLInputElement>('#email')!;
    email.value = 'invalid';
    email.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('#email-error')).not.toBeNull();
    email.value = 'coach@example.test';
    email.dispatchEvent(new Event('input'));
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('#email-error')).toBeNull();
    expect(email.getAttribute('aria-invalid')).toBe('false');
    expect(email.getAttribute('aria-describedby')).toBeNull();
  });
  it('retains route-heading focus without adding the heading to the tab order', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const heading = harness.routeNativeElement!.querySelector('h1')!;
    expect(document.activeElement).toBe(heading);
    expect(heading.tabIndex).toBe(-1);
    const email = harness.routeNativeElement!.querySelector<HTMLInputElement>('#email')!;
    email.focus();
    expect(document.activeElement).toBe(email);
    expect(email.tabIndex).toBe(0);
  });
  it('shows associated validation errors for an empty submission', async () => {
    const harness = await RouterTestingHarness.create();
    const login = await harness.navigateByUrl('/login', Login);
    await login.submit();
    harness.detectChanges();
    expect(
      harness.routeNativeElement?.querySelector('#email')?.getAttribute('aria-describedby'),
    ).toBe('email-error');
    expect(
      harness.routeNativeElement?.querySelector('#password')?.getAttribute('aria-invalid'),
    ).toBe('true');
    expect(TestBed.inject(AuthService).authenticated()).toBe(false);
  });
  it('shows a generic login failure', async () => {
    const harness = await RouterTestingHarness.create();
    const login = await harness.navigateByUrl('/login', Login);
    login.form.setValue({ email: 'coach@example.test', password: 'wrong' });
    await login.submit();
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'Invalid email or password',
    );
    expect(login.submitting()).toBe(false);
  });
  it.each(['COACH', 'ATHLETE'] as const)('fills the %s demo and signs in', async (role) => {
    const harness = await RouterTestingHarness.create();
    const login = await harness.navigateByUrl('/login?returnUrl=https://example.com', Login);
    const buttons =
      harness.routeNativeElement!.querySelectorAll<HTMLButtonElement>('.demo-actions button');
    buttons[role === 'COACH' ? 0 : 1].click();
    expect(login.form.controls.password.value).toBe(DEMO_PASSWORD);
    await login.submit();
    expect(TestBed.inject(Router).url).toBe(role === 'COACH' ? '/coach' : '/athlete');
  });
  it('toggles password visibility with a button that does not submit', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const toggle =
      harness.routeNativeElement!.querySelector<HTMLButtonElement>('.password-field button')!;
    expect(toggle.type).toBe('button');
    toggle.click();
    harness.detectChanges();
    expect(harness.routeNativeElement?.querySelector('#password')?.getAttribute('type')).toBe(
      'text',
    );
    expect(toggle.getAttribute('aria-pressed')).toBe('true');
  });
  it('disables submission and prevents duplicate requests while pending', async () => {
    const provider = { login: vi.fn(() => new Promise<never>(() => {})) };
    TestBed.overrideProvider(AUTH_PROVIDER, { useValue: provider });
    const harness = await RouterTestingHarness.create();
    const login = await harness.navigateByUrl('/login', Login);
    login.useDemo('COACH');
    void login.submit();
    void login.submit();
    harness.detectChanges();
    expect(provider.login).toHaveBeenCalledTimes(1);
    expect(
      harness.routeNativeElement?.querySelector<HTMLButtonElement>('[type="submit"]')?.disabled,
    ).toBe(true);
  });
});
