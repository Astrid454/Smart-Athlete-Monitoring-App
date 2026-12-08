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
- `features/coach`: Coach Dashboard, athlete list and search, profiles, create/edit form, deactivation confirmation, and monitoring preview.
- `features/landing`: Athlete Dashboard placeholder for SAM-09.
- `shared`: branding, route-heading focus and not-found page.
- `styles/_tokens.scss`: Graphite & Neon Lime theme tokens.

Root redirects to the appropriate workspace. Guards redirect guests to `/login` and prevent access to the other role workspace. After login, the existing sign-in flow opens the authenticated role's home page. Unknown routes show a not-found page.

## Coach demo (SAM-08)

| Route | Screen |
| --- | --- |
| `/coach` | Assigned athlete counts, active sessions, and alerts from the last 24 hours |
| `/coach/athletes` | Assigned athlete list with case-insensitive search by name or demo sport |
| `/coach/athletes/new` | Add athlete |
| `/coach/athletes/:id` | Profile, account and training status, and deactivation confirmation |
| `/coach/athletes/:id/edit` | Edit profile and heart-rate threshold |
| `/coach/athletes/:id/monitoring` | Mock training status and recent heart-rate alerts |

Athlete changes last until the app reloads. A deactivated profile remains visible and editable, and its mock training status is preserved. Creation and deactivation affect the mock coach workspace only; the fixed SAM-07 demo sign-ins are independent of these records.

For SAM-10, replace the `COACH_DATA` provider in `coach.routes.ts` with an implementation backed by REST. The mock provider simulates asynchronous operations, and sport lives in the separate `DemoSports` presentation service. The monitoring page uses sample data.

## Verification

- `npm test -- --watch=false`: authentication, guard, dashboard, search, form, profile, monitoring, and deactivation tests.
- `npm run build`: production build with Angular bundle/style budgets.

For manual checks, test at desktop and 375px widths, tab through login and mobile navigation, inspect validation/error announcements, toggle password visibility, sign in as each role, try the other role URL, sign out, and refresh a protected page. No end-to-end framework is installed.
