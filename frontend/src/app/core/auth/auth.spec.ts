import { TestBed } from '@angular/core/testing';
import { AUTH_PROVIDER, AuthService, AuthUser, DEMO_PASSWORD, safeReturnUrl } from './auth';
describe('Mock authentication', () => {
  it.each(['coach', 'athlete'])('authenticates a normalized %s email', async (role) => {
    const auth = TestBed.inject(AuthService);
    await auth.login(` ${role.toUpperCase()}@EXAMPLE.TEST `, DEMO_PASSWORD);
    expect(auth.user()?.role).toBe(role.toUpperCase());
    expect(auth.authenticated()).toBe(true);
    auth.logout();
    expect(auth.authenticated()).toBe(false);
  });
  it.each([
    ['unknown@example.test', DEMO_PASSWORD],
    ['coach@example.test', 'wrong'],
    ['coach@example.test', ` ${DEMO_PASSWORD}`],
  ])('rejects invalid credentials without trimming passwords', async (email, password) => {
    const auth = TestBed.inject(AuthService);
    await expect(auth.login(email, password)).rejects.toThrow();
    expect(auth.user()).toBeNull();
  });
  it('starts a new service without a persisted session', () => {
    expect(TestBed.inject(AuthService).user()).toBeNull();
  });
  it('supports a replacement provider and prevents an in-flight login restoring a signed-out session', async () => {
    let complete!: (user: AuthUser) => void;
    TestBed.configureTestingModule({
      providers: [
        {
          provide: AUTH_PROVIDER,
          useValue: {
            login: () =>
              new Promise<AuthUser>((resolve) => {
                complete = resolve;
              }),
          },
        },
      ],
    });
    const auth = TestBed.inject(AuthService);
    const pending = auth.login('demo', 'password');
    auth.logout();
    complete({ id: 3, email: 'test@example.test', fullName: 'Test', role: 'COACH' });
    await pending;
    expect(auth.user()).toBeNull();
  });
  it.each(['https://example.com', '//example.com', '/athlete', '/coach?next=external', null])(
    'rejects unsafe or unauthorized return URL %s',
    (url) => {
      expect(safeReturnUrl(url, 'COACH')).toBe('/coach');
    },
  );
});
