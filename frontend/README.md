# SAM frontend

Angular 21 standalone application with SCSS, reactive forms, signal-based authentication state and Vitest tests.

## Local development

Run `npm ci`, then `npm start` from `frontend`. Open http://localhost:4200.

## Demo access (SAM-07)

Choose **Use Coach demo** or **Use Athlete demo** on the login page, then sign in.

| Role | Email | Public demo password |
| --- | --- | --- |
| COACH | coach@example.test | SamDemo!2026 |
| ATHLETE | athlete@example.test | SamDemo!2026 |

These are synthetic frontend fixtures, not backend accounts or secrets. No REST calls or JWTs are used.
Authentication exists only in memory: refreshing the page signs you out. Signing out clears the session.
Email lookup trims whitespace and ignores case; passwords are preserved exactly.

## Structure and extension points

- `core/auth`: user/role models, read-only authentication state, functional guards and the `AUTH_PROVIDER` injection token. Replace the provider for SAM-10 REST integration; backend authorization remains authoritative.
- `layout`: responsive authenticated shell with role navigation and sign-out.
- `features/auth`: accessible reactive login form and demo account selection.
- `features/landing`: Coach (SAM-08) and Athlete (SAM-09) placeholders only.
- `shared`: branding, route-heading focus and not-found page.
- `styles/_tokens.scss`: Graphite & Neon Lime theme tokens.

Routes: `/login`, `/coach`, `/athlete`. Root redirects to the appropriate entry; unknown URLs show a not-found page. Guards redirect guests to login and prevent access to the other role workspace. Return destinations are restricted to the authenticated role landing route.

## Verification

- `npm test -- --watch=false`: authentication, form, navigation and guard tests.
- `npm run build`: production build with Angular bundle/style budgets.

For manual checks, test at desktop and 375px widths, tab through login and mobile navigation, inspect validation/error announcements, toggle password visibility, sign in as each role, try the other role URL, sign out, and refresh a protected page. No end-to-end framework is installed.
