import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { coach, testPassword } from '../../testing/auth-fixture';
import { AuthService, safeReturnUrl } from './auth';
import { authInterceptor } from './auth.interceptor';

const storageKey = 'sam.auth.session';

describe('REST authentication', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    sessionStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    sessionStorage.clear();
    vi.useRealTimers();
  });

  function signIn(auth: AuthService, accessToken = 'test-token', expiresIn = 900) {
    const promise = auth.login(coach.email, testPassword);
    const request = http.expectOne({ method: 'POST', url: '/api/auth/login' });
    expect(request.request.headers.has('Authorization')).toBe(false);
    expect(request.request.body).toEqual({ email: coach.email, password: testPassword });
    request.flush({ accessToken, tokenType: 'Bearer', expiresIn, user: coach });
    return promise;
  }

  function storeToken(expiresAt: number) {
    sessionStorage.setItem(
      storageKey,
      JSON.stringify({ accessToken: 'stored-test-token', expiresAt }),
    );
  }

  it('stores the access token and expiry and clears both on logout', async () => {
    const auth = TestBed.inject(AuthService);
    await signIn(auth);
    expect(auth.user()).toEqual(coach);
    expect(JSON.parse(sessionStorage.getItem(storageKey)!)).toEqual({
      accessToken: 'test-token',
      expiresAt: expect.any(Number),
    });
    auth.logout();
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('restores a valid session once and uses the identity from auth/me', async () => {
    storeToken(Date.now() + 10_000);
    const auth = TestBed.inject(AuthService);
    expect(auth.user()).toBeNull();
    const restore = auth.restore();
    expect(auth.restore()).toBe(restore);
    const request = http.expectOne('/api/auth/me');
    expect(request.request.headers.get('Authorization')).toBe('Bearer stored-test-token');
    request.flush(coach);
    await restore;
    expect(auth.user()).toEqual(coach);
  });

  it('keeps the session for retry after a transient restore error', async () => {
    storeToken(Date.now() + 10_000);
    const auth = TestBed.inject(AuthService);
    const restore = auth.restore();
    http.expectOne('/api/auth/me').error(new ProgressEvent('error'));
    await restore;
    expect(auth.restoreFailed()).toBe(true);
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).not.toBeNull();
    await auth.restore();
    http.expectNone('/api/auth/me');

    const retry = auth.restore(true);
    http.expectOne('/api/auth/me').flush(coach);
    await retry;
    expect(auth.user()).toEqual(coach);
    expect(auth.restoreFailed()).toBe(false);
  });

  it('clears a stored token when the server rejects restoration', async () => {
    storeToken(Date.now() + 10_000);
    const auth = TestBed.inject(AuthService);
    const restore = auth.restore();
    http.expectOne('/api/auth/me').flush(null, { status: 401, statusText: 'Unauthorized' });
    await restore;
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('discards an expired stored token and expires a live session on time', async () => {
    vi.useFakeTimers();
    storeToken(Date.now() - 1);
    const auth = TestBed.inject(AuthService);
    await auth.restore();
    http.expectNone('/api/auth/me');
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    await signIn(auth, 'test-token', 2);
    vi.advanceTimersByTime(2_000);
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
    expect(TestBed.inject(Router).navigate).toHaveBeenCalledWith(['/login'], expect.anything());
  });

  it('adds Bearer only to the API and keeps authentication on 403', async () => {
    const auth = TestBed.inject(AuthService);
    const client = TestBed.inject(HttpClient);
    await signIn(auth);

    for (const url of ['/api-external/athletes', 'https://other.example.test/api/athletes']) {
      const result = firstValueFrom(client.get(url));
      const request = http.expectOne(url);
      expect(request.request.headers.has('Authorization')).toBe(false);
      request.flush({});
      await result;
    }

    const result = firstValueFrom(client.get('/api/athletes'));
    const request = http.expectOne('/api/athletes');
    expect(request.request.headers.get('Authorization')).toBe('Bearer test-token');
    request.flush(null, { status: 403, statusText: 'Forbidden' });
    await expect(result).rejects.toMatchObject({ status: 403 });
    expect(auth.user()).toEqual(coach);
  });

  it('ignores a stale 401 and clears the current session on a protected 401', async () => {
    const auth = TestBed.inject(AuthService);
    const client = TestBed.inject(HttpClient);
    await signIn(auth);
    const stale = firstValueFrom(client.get('/api/athletes'));
    const oldRequest = http.expectOne('/api/athletes');

    await signIn(auth, 'replacement-token');
    oldRequest.flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(stale).rejects.toMatchObject({ status: 401 });
    expect(auth.activeSession()?.accessToken).toBe('replacement-token');

    const current = firstValueFrom(client.get('/api/athletes'));
    http.expectOne('/api/athletes').flush(null, { status: 401, statusText: 'Unauthorized' });
    await expect(current).rejects.toMatchObject({ status: 401 });
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });

  it('does not let a pending login restore a signed-out session', async () => {
    const auth = TestBed.inject(AuthService);
    const pending = auth.login(coach.email, testPassword);
    auth.logout();
    http
      .expectOne('/api/auth/login')
      .flush({ accessToken: 'test-token', expiresIn: 900, user: coach });
    await pending;
    expect(auth.user()).toBeNull();
    expect(sessionStorage.getItem(storageKey)).toBeNull();
  });
});

describe('Safe post-login navigation', () => {
  it.each(['https://example.com', '//example.com', '/athlete', '/coach?next=external', null])(
    'rejects unsafe or unauthorized return URL %s',
    (url) => expect(safeReturnUrl(url, 'COACH')).toBe('/coach'),
  );

  it('restores only role-specific history links with valid date filters', () => {
    const details = '/coach/athletes/4/history/21?from=2026-01-01&to=2026-02-01';
    expect(safeReturnUrl(details, 'COACH')).toBe(details);
    expect(safeReturnUrl(details, 'ATHLETE')).toBe('/athlete');
    expect(safeReturnUrl('/athlete/history', 'COACH')).toBe('/coach');
    expect(safeReturnUrl('/athlete/history/5', 'ATHLETE')).toBe('/athlete/history/5');
    for (const suffix of [
      '/../coach',
      '?to=2026-02-30',
      '?next=//external',
      '?to=2026-01-01&to=2026-01-02',
      '#fragment',
      '/0',
    ]) {
      expect(safeReturnUrl('/athlete/history' + suffix, 'ATHLETE')).toBe('/athlete');
    }
  });

  it('allows supported links within each role', () => {
    expect(safeReturnUrl('/coach/athletes/4/edit', 'COACH')).toBe('/coach/athletes/4/edit');
    expect(safeReturnUrl('/athlete/training', 'ATHLETE')).toBe('/athlete/training');
    expect(safeReturnUrl('/coach/athletes/4/edit', 'ATHLETE')).toBe('/athlete');
  });
});
