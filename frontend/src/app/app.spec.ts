import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';
import { AuthService, DEMO_PASSWORD } from './core/auth/auth';

describe('Application routing', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes)] }));
  it('redirects a guest from protected routes and preserves the destination', async () => {
    const harness = await RouterTestingHarness.create('/coach');
    expect(TestBed.inject(Router).url).toBe('/login?returnUrl=%2Fcoach');
    expect(harness.routeNativeElement?.textContent).toContain('Welcome back');
  });
  it.each(['COACH', 'ATHLETE'] as const)(
    'routes %s to their own workspace and blocks the other role',
    async (role) => {
      await TestBed.inject(AuthService).login(`${role.toLowerCase()}@example.test`, DEMO_PASSWORD);
      const harness = await RouterTestingHarness.create(role === 'COACH' ? '/athlete' : '/coach');
      const home = role === 'COACH' ? '/coach' : '/athlete';
      expect(TestBed.inject(Router).url).toBe(home);
      expect(harness.routeNativeElement?.querySelector('nav a')?.getAttribute('href')).toBe(home);
      expect(harness.routeNativeElement?.querySelectorAll('nav a')).toHaveLength(
        role === 'COACH' ? 2 : 1,
      );
      expect(harness.routeNativeElement?.textContent).toContain(
        role === 'COACH' ? 'Coach dashboard' : 'SAM-09',
      );
      await harness.navigateByUrl('/login');
      expect(TestBed.inject(Router).url).toBe(home);
      await harness.navigateByUrl('/');
      expect(TestBed.inject(Router).url).toBe(home);
    },
  );
  it('signs out and protects the previous workspace', async () => {
    const auth = TestBed.inject(AuthService);
    await auth.login('coach@example.test', DEMO_PASSWORD);
    const harness = await RouterTestingHarness.create('/coach');
    (harness.routeNativeElement?.querySelector('.logout') as HTMLButtonElement).click();
    await harness.fixture.whenStable();
    expect(auth.user()).toBeNull();
    expect(TestBed.inject(Router).url).toBe('/login');
    await harness.navigateByUrl('/coach');
    expect(TestBed.inject(Router).url).toContain('/login');
  });
  it('expands navigation and restores toggle focus on Escape', async () => {
    await TestBed.inject(AuthService).login('coach@example.test', DEMO_PASSWORD);
    const harness = await RouterTestingHarness.create('/coach');
    const toggle = harness.routeNativeElement!.querySelector<HTMLButtonElement>('.menu-toggle')!;
    const navigation = harness.routeNativeElement!.querySelector<HTMLElement>('#workspace-nav')!;
    toggle.click();
    harness.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(navigation.classList.contains('open')).toBe(true);
    navigation.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    harness.detectChanges();
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle);
  });
  it('renders a not-found page with a valid return link', async () => {
    const harness = await RouterTestingHarness.create('/missing');
    expect(harness.routeNativeElement?.textContent).toContain('Page not found');
    expect(harness.routeNativeElement?.querySelector('a')?.getAttribute('href')).toBe('/login');
  });
  it('sends the root guest to login', async () => {
    await RouterTestingHarness.create('/');
    expect(TestBed.inject(Router).url).toContain('/login');
  });
});
