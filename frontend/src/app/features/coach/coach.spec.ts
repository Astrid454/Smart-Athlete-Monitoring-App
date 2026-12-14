import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { HttpErrorResponse } from '@angular/common/http';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { AuthService } from '../../core/auth/auth';
import { provideTestAuth, testPassword } from '../../testing/auth-fixture';
import { provideTestAthletes } from '../../testing/athlete-fixture';
import { AthleteApi, AthletePage } from '../../core/api/athlete-api';
import { athleteProfile } from '../../testing/athlete-fixture';
import { provideTestTraining } from '../../testing/training-fixture';
import { TrainingSessionApi } from '../../core/api/training-session-api';

describe('Coach workspace', () => {
  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        provideTestAuth(),
        provideTestAthletes(),
        provideTestTraining(),
      ],
    });
  });

  it('controls an assigned athlete and disables start for a deactivated athlete', async () => {
    const api = TestBed.inject(TrainingSessionApi);
    const start = vi.spyOn(api, 'start');
    const transition = vi.spyOn(api, 'transition');
    const harness = await open('/coach/athletes/2/monitoring');
    button(harness, 'Start').click();
    await refresh(harness);
    expect(start).toHaveBeenCalledExactlyOnceWith(2, 'RESTING');
    button(harness, 'Pause').click();
    await refresh(harness);
    button(harness, 'Stop').click();
    await refresh(harness);
    expect(transition.mock.calls).toEqual([
      [21, 'pause'],
      [21, 'complete'],
    ]);
    expect(page(harness).textContent).toContain('Session summary');

    await harness.navigateByUrl('/coach/athletes/4/monitoring');
    await refresh(harness);
    expect(button(harness, 'Start').getAttribute('aria-disabled')).toBe('true');
    button(harness, 'Start').click();
    expect(start).toHaveBeenCalledTimes(1);
    await harness.navigateByUrl('/coach/athletes/12/monitoring');
    await refresh(harness);
    expect(page(harness).querySelector('app-training-session-panel')).toBeNull();
  });

  async function open(path: string, role = 'coach') {
    await TestBed.inject(AuthService).login(role + '@example.test', testPassword);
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

  it('links dashboard quick actions to the athlete list and creation form', async () => {
    const harness = await open('/coach');
    const card = page(harness).querySelector('section[aria-labelledby="quick-actions"]')!;
    expect(card.querySelector('h2')?.textContent).toBe('Quick Actions');
    const links = Array.from(card.querySelectorAll('a'), (link) => [
      link.textContent?.trim(),
      link.getAttribute('href'),
    ]);
    expect(links).toEqual([
      ['View athletes', '/coach/athletes'],
      ['Add athlete', '/coach/athletes/new'],
    ]);
  });

  it('shows the assigned athlete count without demo content', async () => {
    const harness = await open('/coach');
    const cards = page(harness).querySelectorAll('app-summary-card .value');
    expect(Array.from(cards, (card) => card.textContent?.trim())).toEqual(['3']);
    expect(page(harness).textContent).not.toMatch(/Demo data|Monitoring example|Sample athlete/i);
    expect(page(harness).textContent).toContain('2 active · 1 deactivated');
    expect(page(harness).textContent).not.toContain('179 bpm');
    expect(page(harness).textContent).not.toContain('Sam Patel');
  });

  it('filters the current page by name and links to the profile and live monitoring', async () => {
    const harness = await open('/coach/athletes');
    expect(page(harness).textContent).toContain('Deactivated');
    field(harness, 'athlete-search', ' RILEY ');
    expect(page(harness).querySelectorAll('.athlete-row')).toHaveLength(1);
    expect(page(harness).textContent).toContain('Riley Chen');
    field(harness, 'athlete-search', 'taylor');
    const row = page(harness).querySelector('.athlete-row')!;
    const links = Array.from(row.querySelectorAll('a'), (link) => link.getAttribute('href')!);
    expect(links).toEqual(['/coach/athletes/2', '/coach/athletes/2/monitoring']);
    field(harness, 'athlete-search', 'unknown');
    expect(page(harness).textContent).toContain(
      'No athletes match this filter on the current page.',
    );
    await harness.navigateByUrl(links[0]);
    await refresh(harness);
    expect(page(harness).textContent).toContain('170 bpm');
    await harness.navigateByUrl(links[1]);
    await refresh(harness);
    expect(page(harness).textContent).toContain('No sensor measurements yet.');
    expect(page(harness).textContent).not.toContain('179 bpm');
    expect(page(harness).textContent).not.toContain('181 bpm');
  });

  it('retains pagination focus while loading and on the last server page', async () => {
    let finishPage!: (result: AthletePage) => void;
    const pendingPage = new Promise<AthletePage>((resolve) => {
      finishPage = resolve;
    });
    const list = vi
      .spyOn(TestBed.inject(AthleteApi), 'list')
      .mockResolvedValueOnce({
        content: [athleteProfile],
        ongoingAthleteIds: [athleteProfile.id],
        page: 0,
        size: 20,
        totalElements: 21,
        totalPages: 2,
      })
      .mockReturnValueOnce(pendingPage);
    const harness = await open('/coach/athletes');
    expect(page(harness).textContent).toContain('Training ongoing');
    field(harness, 'athlete-search', 'unmatched');
    const next = button(harness, 'Next');
    next.focus();
    next.click();
    await vi.waitFor(() => {
      harness.detectChanges();
      expect(list).toHaveBeenLastCalledWith(1);
      expect(next.getAttribute('aria-disabled')).toBe('true');
    });
    expect(document.activeElement).toBe(next);
    next.click();
    expect(list).toHaveBeenCalledTimes(2);
    finishPage({
      ongoingAthleteIds: [],
      content: [{ ...athleteProfile, id: 21, fullName: 'Second page athlete' }],
      page: 1,
      size: 20,
      totalElements: 21,
      totalPages: 2,
    });
    await refresh(harness);
    expect(list).toHaveBeenLastCalledWith(1);
    expect(page(harness).textContent).not.toContain('Training ongoing');
    expect(page(harness).textContent).toContain('Page 2 of 2');
    expect(page(harness).textContent).toContain('Second page athlete');
    expect(button(harness, 'Next')).toBe(next);
    expect(document.activeElement).toBe(next);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(button(harness, 'Previous').getAttribute('aria-disabled')).toBe('false');
    next.click();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('rejects whitespace-only passwords, preserves valid spaces and explains create validation errors', async () => {
    const create = vi
      .spyOn(TestBed.inject(AthleteApi), 'create')
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 400 }));
    const harness = await open('/coach/athletes/new');
    field(harness, 'fullName', 'Test Athlete');
    field(harness, 'email', 'new@example.test');
    field(harness, 'heartRateThresholdBpm', '170');
    field(harness, 'password', ' '.repeat(12));
    button(harness, 'Save athlete').click();
    harness.detectChanges();
    expect(page(harness).textContent).toContain(
      'The password must contain at least one non-whitespace character.',
    );
    expect(create).not.toHaveBeenCalled();

    const validPassword = '  sample passphrase  ';
    field(harness, 'password', validPassword);
    button(harness, 'Save athlete').click();
    await refresh(harness);
    expect(create).toHaveBeenCalledWith(
      { fullName: 'Test Athlete', email: 'new@example.test', heartRateThresholdBpm: 170 },
      validPassword,
    );
    expect(page(harness).textContent).toContain('The server rejected these values.');
    expect(page(harness).textContent).toContain(
      'initial password and configured heart-rate threshold range',
    );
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
    expect(page(harness).textContent).toContain(
      'Enter a positive whole number in BPM within the configured threshold range.',
    );
    expect(page(harness).textContent).toContain('Use at least 12 characters');
    field(harness, 'fullName', ' Test Athlete ');
    field(harness, 'email', ' ATHLETE@example.test ');
    field(harness, 'heartRateThresholdBpm', '220');
    field(harness, 'password', 'sample-password');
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
    vi.spyOn(TestBed.inject(AthleteApi), 'list')
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce({
        content: [],
        ongoingAthleteIds: [],
        page: 0,
        size: 20,
        totalElements: 0,
        totalPages: 0,
      });
    await TestBed.inject(AuthService).login('coach@example.test', testPassword);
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
    const mock = TestBed.inject(AthleteApi);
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
    expect(page(harness).querySelector('app-summary-card .value')?.textContent?.trim()).toBe('3');
    expect(page(harness).textContent).not.toContain('179 bpm');
  });
});
