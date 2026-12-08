import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService, DEMO_PASSWORD } from '../../core/auth/auth';
import { MockCoachData } from './mock-coach-data';

describe('Coach workspace', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter(routes)] }));

  async function open(path: string, role = 'coach') {
    await TestBed.inject(AuthService).login(role + '@example.test', DEMO_PASSWORD);
    const harness = await RouterTestingHarness.create(path);
    await refresh(harness);
    return harness;
  }

  async function refresh(harness: RouterTestingHarness) {
    await harness.fixture.whenStable();
    harness.detectChanges();
  }

  function page(harness: RouterTestingHarness) {
    return harness.routeNativeElement!;
  }

  function field(harness: RouterTestingHarness, id: string, value: string) {
    const input = page(harness).querySelector<HTMLInputElement>('#' + id)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
    harness.detectChanges();
  }

  function button(harness: RouterTestingHarness, text: string) {
    return Array.from(page(harness).querySelectorAll('button')).find(
      (element) => element.textContent?.trim() === text,
    )!;
  }

  it('counts only assigned athletes and active sessions, and shows recent alerts', async () => {
    const harness = await open('/coach');
    const cards = page(harness).querySelectorAll('app-summary-card .value');
    expect(Array.from(cards, (card) => card.textContent?.trim())).toEqual(['3', '1', '2']);
    expect(page(harness).textContent).toContain('2 active · 1 deactivated');
    expect(page(harness).textContent).toContain('179 bpm');
    expect(page(harness).textContent).not.toContain('Sam Patel');
  });

  it('searches by name or demo sport and links to the profile and monitoring preview', async () => {
    const harness = await open('/coach/athletes');
    expect(page(harness).textContent).toContain('Deactivated');
    field(harness, 'athlete-search', ' CYCL ');
    expect(page(harness).querySelectorAll('.athlete-row')).toHaveLength(1);
    expect(page(harness).textContent).toContain('Riley Chen');
    field(harness, 'athlete-search', 'taylor');
    const row = page(harness).querySelector('.athlete-row')!;
    const links = Array.from(row.querySelectorAll('a'), (link) => link.getAttribute('href')!);
    expect(links).toEqual(['/coach/athletes/2', '/coach/athletes/2/monitoring']);
    field(harness, 'athlete-search', 'unknown');
    expect(page(harness).textContent).toContain('No athletes match your search.');
    await harness.navigateByUrl(links[0]);
    await refresh(harness);
    expect(page(harness).textContent).toContain('170 bpm');
    await harness.navigateByUrl(links[1]);
    await refresh(harness);
    expect(page(harness).textContent).toContain('Demo preview');
    expect(page(harness).textContent).toContain('179 bpm');
    expect(page(harness).textContent).not.toContain('181 bpm');
  });

  it('blocks an athlete from coach subpages and hides the coach navigation', async () => {
    const harness = await open('/coach/athletes/2/monitoring', 'athlete');
    expect(TestBed.inject(Router).url).toBe('/athlete');
    expect(page(harness).querySelector('nav a[href="/coach/athletes"]')).toBeNull();
  });

  it('does not show profiles belonging to another coach or open a create form for an invalid edit ID', async () => {
    const harness = await open('/coach/athletes/12');
    expect(page(harness).textContent).toContain('This athlete is unavailable.');
    await harness.navigateByUrl('/coach/athletes/unknown/edit');
    await refresh(harness);
    expect(page(harness).textContent).toContain('This athlete is unavailable.');
    expect(page(harness).querySelector('app-athlete-form')).toBeNull();
  });

  it('validates input, adds an athlete and edits the profile using the same form', async () => {
    const harness = await open('/coach/athletes/new');
    field(harness, 'heartRateThresholdBpm', '170.5');
    button(harness, 'Save athlete').click();
    harness.detectChanges();
    expect(page(harness).textContent).toContain('Enter a whole number from 40 to 220.');
    expect(page(harness).textContent).toContain('Use at least 12 characters');
    field(harness, 'fullName', ' Test Athlete ');
    field(harness, 'email', ' ATHLETE@example.test ');
    field(harness, 'heartRateThresholdBpm', '220');
    field(harness, 'password', 'sample-password');
    field(harness, 'sport', 'Rowing');
    button(harness, 'Save athlete').click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page(harness).textContent).toContain('This email is already in use.');
    });
    field(harness, 'email', ' TEST@example.test ');
    button(harness, 'Save athlete').click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toMatch(/^\/coach\/athletes\/\d+$/));
    await refresh(harness);
    expect(page(harness).textContent).toContain('Athlete added.');
    expect(page(harness).textContent).toContain('test@example.test');
    expect(page(harness).textContent).toContain('Rowing');

    await harness.navigateByUrl(TestBed.inject(Router).url + '/edit');
    await refresh(harness);
    expect(page(harness).querySelector('#password')).toBeNull();
    field(harness, 'heartRateThresholdBpm', '40');
    button(harness, 'Save athlete').click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).not.toContain('/edit'));
    await refresh(harness);
    expect(page(harness).textContent).toContain('Athlete updated.');
    expect(page(harness).textContent).toContain('40 bpm');

    await harness.navigateByUrl('/coach');
    await refresh(harness);
    expect(page(harness).querySelector('app-summary-card .value')?.textContent?.trim()).toBe('4');
  });

  it('handles loading, retries an error and shows the empty assignment state', async () => {
    let fail!: (error: Error) => void;
    const pending = new Promise<never>((_, reject) => {
      fail = reject;
    });
    vi.spyOn(TestBed.inject(MockCoachData), 'overview')
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({ athletes: [], sessions: [], alerts: [] });
    await TestBed.inject(AuthService).login('coach@example.test', DEMO_PASSWORD);
    const harness = await RouterTestingHarness.create('/coach/athletes');
    expect(page(harness).textContent).toContain('Loading athletes');
    fail(new Error('Demo failure'));
    await refresh(harness);
    expect(page(harness).querySelector('[role="alert"]')?.textContent).toContain(
      'Could not load athletes',
    );
    button(harness, 'Try again').click();
    await refresh(harness);
    expect(page(harness).textContent).toContain('No athletes assigned yet.');
  });

  it('allows cancellation and retries failed deactivation before updating the profile and dashboard', async () => {
    const mock = TestBed.inject(MockCoachData);
    vi.spyOn(mock, 'deactivate').mockRejectedValueOnce(new Error('Demo failure'));
    const harness = await open('/coach/athletes/2');
    const dialog = page(harness).querySelector('dialog')!;
    // jsdom exposes the element but does not implement modal dialogs.
    dialog.showModal = () => {
      dialog.open = true;
    };
    dialog.close = () => {
      dialog.open = false;
      dialog.dispatchEvent(new Event('close'));
    };
    button(harness, 'Deactivate account').click();
    expect(dialog.open).toBe(true);
    button(harness, 'Cancel').click();
    expect(dialog.open).toBe(false);
    expect(mock.deactivate).not.toHaveBeenCalled();

    button(harness, 'Deactivate account').click();
    button(harness, 'Confirm deactivation').click();
    await refresh(harness);
    expect(dialog.open).toBe(true);
    expect(dialog.textContent).toContain('Could not deactivate');
    button(harness, 'Confirm deactivation').click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(page(harness).textContent).toContain('Athlete account deactivated.');
    });
    expect(page(harness).textContent).toContain('Deactivated');
    await harness.navigateByUrl('/coach');
    await refresh(harness);
    expect(page(harness).textContent).toContain('1 active · 2 deactivated');
    expect(
      page(harness).querySelector('app-summary-card:nth-child(2) .value')?.textContent?.trim(),
    ).toBe('1');
    expect(page(harness).textContent).toContain('179 bpm');
  });
});
