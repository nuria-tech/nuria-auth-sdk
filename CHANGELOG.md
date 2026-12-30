# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

## [9.8.0] - 2026-12-29

Adds client support for a second factor required by the user's company. Against a server that does not require it, nothing changes: no new field appears in any response and every existing call behaves as before.

### Added

- **`AuthErrorCode.PASSKEY_REQUIRED`**: when the company requires a second factor and the user already has a passkey, `loginWithPassword`, `loginWithMagicLink`, `verifyLoginCode` and `forceResetPassword` throw `PASSKEY_REQUIRED`. There is no challenge to answer: sign in with `loginWithPasskey`.
- **`AuthErrorCode.MFA_ENROLLMENT_REQUIRED`**: when the user has no second factor yet, the same four calls throw `MFA_ENROLLMENT_REQUIRED` with the challenge in `error.details.mfaEnrollment` (`TwoFactorChallenge` plus `emailCodeRequired`). A response without a usable challenge throws `TOKEN_EXCHANGE_FAILED`.
- **`beginMfaEnrollment({ challengeId, emailCode? })`**: returns `{ secret, otpauthUri }` for the authenticator app. It does not create a session.
- **`confirmMfaEnrollment({ challengeId, code })`**: activates TOTP, installs the session exactly like `verifyMfaLogin` and returns `{ session, recoveryCodes }`. The recovery codes are shown once and the SDK never stores them.
- New exported types `MfaEnrollmentChallenge`, `BeginMfaEnrollmentOptions`, `ConfirmMfaEnrollmentOptions` and `MfaEnrollmentResult`.

### Changed

- **`AuthClient` gained required members** (`beginMfaEnrollment`, `confirmMfaEnrollment`). Code that implements or mocks this interface by hand must add them.
- **`AuthErrorCode` gained `PASSKEY_REQUIRED` and `MFA_ENROLLMENT_REQUIRED`**: an exhaustive `switch` over `AuthErrorCode` stops compiling until it handles the two new members.
- A response with `mfaRequired: true` and `passkeyRequired: true`, which 9.7 reported as `TOKEN_EXCHANGE_FAILED`, now throws `PASSKEY_REQUIRED`.

## [9.7.0] - 2026-10-29

Adds client support for multi-factor sign-in. Against a server that does not enforce it, nothing changes: no new field appears in any response and every existing call behaves as before.

### Added

- **`AuthErrorCode.MFA_REQUIRED` and `verifyMfaLogin({ challengeId, code?, recoveryCode? })`**: when the account has an authenticator app and the server enforces MFA, `loginWithPassword`, `loginWithMagicLink`, `verifyLoginCode` and `forceResetPassword` throw `MFA_REQUIRED` with the challenge in `error.details.mfa` (same shape as `TwoFactorChallenge`, channel `totp`). Pass the TOTP code or a single-use recovery code to `verifyMfaLogin` to get the `Session`. The challenge is short-lived and the number of attempts is limited. Passkey login never asks for it.
- **`AuthErrorCode.STEP_UP_REQUIRED`**: the risk step-up (`stepUpRequired` in the login response) used to fall through to a generic token error. It now throws `STEP_UP_REQUIRED` with the e-mail code challenge in `error.details.stepUp`; finish it with `verifyLoginCode`.
- **`auth.account.getTwoFactorStatus()`** also returns `backupCodesRemaining` (`number | null`).
- **`PasskeyInfo.backupEligible` and `backupState`** (`boolean | null`, `null` when unknown): a passkey with either one `false` is bound to its device, so a UI can warn the user before it becomes their only way in. The server limits how many passkeys an account can have (`invalid_operation` when the limit is reached).
- New exported types `MfaChallenge` and `VerifyMfaLoginOptions`.
- **`DeviceInfo` new optional fields**: `clientId` (`string | null`, `null` means a browser), `clientName` (`string | null`), `activeSessions` (`number`) and `canTrust` (`boolean`), as returned by `GET /v2/me/devices`. They depend on nuria-auth with PR #31 deployed. All four are optional, so the change is backward compatible: payloads from older backends, without these fields, remain valid and `listDevices()` passes the JSON through unchanged.

### Changed

- **`enrollTotp` and `regenerateRecoveryCodes` accept an optional `{ code }`** (current TOTP code), because the server may require it to re-enroll or regenerate. Existing call sites still compile.
- **`disableTotp` and `getRecoveryCodes` now require `{ code }`**, because the server always required the current TOTP code for both. A missing, empty or blank code throws `INVALID_CONFIG` before any request. Call sites that passed no argument stop compiling, and they could never succeed against the server anyway.
- **`AuthClient` and `TwoFactorStatus` gained required members** (`verifyMfaLogin`, `backupCodesRemaining`). Code that implements or mocks these interfaces by hand must add them.
- **`AuthErrorCode` gained `MFA_REQUIRED` and `STEP_UP_REQUIRED`**: an exhaustive `switch` over `AuthErrorCode` (one that relies on `never` in the default branch) stops compiling until it handles the two new members.

### Fixed

- **`getRecoveryCodes`** called a `GET` route that does not exist. It now calls `POST /v2/me/2fa/totp/recovery-codes/view` with the TOTP code, and returns `null` when the server answers 404. The 404 check read `error.status`, which `AuthError` does not have, so the call threw instead; it now reads `error.details.status`. The server only answers 404 for TOTP off after nuria-tech/nuria-auth#40 is deployed; a caller whose user has no TOTP should check `getTwoFactorStatus()` first.
- **Login challenge guard**: a response with `mfaRequired: true` and no `mfa` object, or `stepUpRequired: true` and no `stepUp` object, or a challenge with an empty `challengeId`, now throws `AuthError` with `TOKEN_EXCHANGE_FAILED` instead of exposing a challenge with `challengeId: ''`.
- **`disableTotp`** sent no body although the server always required the TOTP code, so it could never succeed. It now sends the required `{ code }`.

## [9.6.0] - 2026-07-09

### Added

- **`buildOAuthAuthorizeUrl({ resource })`**: forwards an RFC 8707 Resource Indicators `resource` request across the accounts sign-in handoff. Without this, a client requesting a `resource` on `/v2/oauth/authorize` while the user needed a fresh login silently lost it on the round-trip through the IdP's sign-in page — the token minted afterward lacked the resource audience, with no error surfaced. Apps building their own post-login redirect (e.g. accounts/IdP portals) should pass through `route.query.resource` here alongside `scope`/`nonce`.

## [9.5.0] - 2026-07-09

### Added

- **`redirectOnSessionInvalidated` config option (defaults to `true`)**: when a permanent session invalidation fires (see `onSessionInvalidated`), the SDK now automatically calls `startLogin()` right after clearing the session — no app code required. This closes a real gap in every route-middleware-based auth guard: guards only re-run on navigation, so a session that dies while the user sits idle on an already-loaded page (e.g. a background silent-refresh failure) never triggered a redirect on its own — the user was left stranded on a stale page making calls that 401 forever. `onSessionInvalidated` still fires as before; this flag only adds the redirect alongside it. Apps with their own dedicated sign-in route (e.g. the accounts/IdP portal itself) should set this to `false` and do the redirect themselves inside `onSessionInvalidated`.

### Fixed

- Corrected a stale doc comment on `loginMethods` — the default is `password + google + passwordless` all enabled with nothing marked "coming soon" (previously documented `passwordless`/`aws_sso` as "coming soon", which no longer matched `DEFAULT_LOGIN_METHODS`).

## [9.4.3] - 2026-07-08

### Fixed

- **`getAccessToken` — spurious session breaks on transient refresh failures**: a losing 429 from a concurrent-refresh race, a network blip, or a cold-start 5xx inside the proactive `REFRESH_BUFFER_MS` window used to make `getAccessToken()` return `null` even though the current access token had not actually expired yet. Now the still-valid token keeps being served on transient failures; only a definitive 4xx rejection (invalid_grant, etc.) clears the session. The next `startSilentRefresh` tick or reactivation listener retries the refresh before real expiry.
- **`checkSession` — same hardening**: a transient `userinfoEndpoint` failure (5xx, network error) no longer clears the in-memory session / refresh cookie state. Only a definitive 4xx does.

## [9.4.0] - 2026-06-13

### Added

- **All frameworks — `hasRole` / `hasGroup`**: `useAuthSession` (Vue, React), `useAuth` (React context), `AngularAuthState` (Angular) now expose `hasRole(role)` and `hasGroup(group)` delegates so portals can drive role-based UI without reaching the raw `AuthClient`.

- **All frameworks — step-up methods**: `getAssurance()`, `satisfiesStepUp()`, and `stepUp()` exposed in React `AuthContextValue`, Vue `UseVueAuthSessionResult`, and `AngularAuthFacade`.

- **All frameworks — silent refresh auto-start**: `AuthProvider` (React), `useAuthSession` (Vue), and `createAngularAuthFacade` (Angular) now call `auth.startSilentRefresh()` automatically on mount and `stopSilentRefresh()` on unmount/destroy. Portals no longer need to call it manually.

- **Vue — `provideAuth` / `useAuth`**: New provide/inject helpers in `@nuria-tech/auth-sdk/vue`. Equivalent of React's `AuthProvider` + `useAuth()` context pattern.

- **Vue — `isImpersonating` and `actor` in `useAuthSession`**: Reactive `Ref` values updated on every `onAuthStateChanged` event, bringing Vue to parity with React.

- **Angular — `mountImpersonationBanner`**: Now exported from `@nuria-tech/auth-sdk/angular`. Re-uses the Vue DOM mount — works in any Angular portal that renders to the DOM.

- **Nuxt — `ImpersonationBanner` / `mountImpersonationBanner`**: Re-exported from `@nuria-tech/auth-sdk/nuxt` (wraps the Vue component).

- **Next — `ImpersonationBanner` / `mountImpersonationBanner`**: Re-exported from `@nuria-tech/auth-sdk/next` (wraps the React component).

- **`AccountClient.renamePasskey`**: New method to rename a passkey via `PATCH /v2/me/passkeys/{credentialId}`.

## [9.3.1] - 2026-06-13

### Fixed

- **Tests**: add coverage for React `ImpersonationBanner`, `mountImpersonationBanner`,
  `useAuthSession` impersonation state, `AuthContext` impersonation methods, and Angular
  facade `startImpersonation`/`stopImpersonation` — restoring function coverage above 80%.
- Fix `vue-entrypoint` test asserting `ImpersonationBanner` is a `function`; Vue components
  defined with `defineComponent` are objects.

## [9.3.0] - 2026-06-13

### Added

- **React — `ImpersonationBanner` + `mountImpersonationBanner`** exported from
  `@nuria-tech/auth-sdk/react`. Same API as the Vue counterpart: call
  `mountImpersonationBanner(auth, options?)` once in your root and the banner
  mounts automatically via `ReactDOM.createRoot`. Requires `react-dom >= 18`.

- **React — impersonation state in `useAuthSession` and `useAuth`**: `UseAuthSessionResult`
  now includes `isImpersonating: boolean` and `actor: ActorClaim | null`, updated on every
  `onAuthStateChanged` event.

- **React — impersonation methods in `AuthContextValue`**: `useAuth()` now exposes
  `startImpersonation(accessToken, expiresAt)` and `stopImpersonation()` so React apps
  can drive impersonation from context without reaching into `auth` directly.

- **Angular — `isImpersonating` and `actor` in `AngularAuthState`**: state observable
  now reflects impersonation status on every auth change.

- **Angular — impersonation methods in `AngularAuthFacade`**: `createAngularAuthFacade`
  now exposes `startImpersonation(accessToken, expiresAt)` and `stopImpersonation()`.

- **`react-dom >= 18`** added to `peerDependencies` (required by `mountImpersonationBanner`
  in the React subpath).

## [9.2.3] - 2026-06-13

### Added

- **`mountImpersonationBanner(auth, options?)`** exported from `@nuria-tech/auth-sdk/vue` — mounts
  `ImpersonationBanner` as a standalone Vue app appended to `document.body`. Call once in your auth
  plugin and the banner appears automatically on every page without any template changes. Idempotent
  (safe to call multiple times). Returns an `unmount()` teardown function.
- **`docs/impersonation-banner.md`** — full usage guide covering automatic setup, custom stop
  handlers, layout offset via `--nuria-imp-banner-height`, the declarative component alternative,
  and the security rationale for non-dismissability.

## [9.2.2] - 2026-06-13

### Added

- **`ImpersonationBanner` Vue component** — exported from `@nuria-tech/auth-sdk/vue`. Renders a
  fixed-position banner (`position: fixed; top: 0; z-index: 10000`) that overlays all content when
  an operator session is active. The banner cannot be dismissed while impersonation is in progress
  — only the "Encerrar sessão" button (which calls `stopImpersonation()`) removes it. Sets the
  `--nuria-imp-banner-height` CSS custom property (`44px` when active, `0px` when inactive) on
  `<html>` so layouts can adjust their top offset. Displays actor name/email, target user name/email,
  and a LGPD compliance notice. Accepts optional `stopLabel` and `onStop` props for customization.

## [9.2.1] - 2026-06-13

### Added

- **Cross-portal impersonation persistence via `nuria_imp` cookie** — `startImpersonation()` now
  writes a parent-domain cookie (`Domain=.nuria.com.br`) so F5 and cross-portal navigation
  (hub, portal, RSD, accounts…) automatically restore impersonation state via `init()` without
  any extra setup in each portal.

### Fixed

- **`init()` impersonation bootstrap** — reads `nuria_imp` cookie before the normal `authed`
  marker check. If the cookie is present and not expired, enters impersonation mode directly
  and skips silent refresh (impersonation tokens have no refresh token).

- **`stopImpersonation()` cookie cleanup** — clears `nuria_imp` before bootstrapping the
  operator's own session, preventing subsequent `init()` calls from re-entering impersonation.

- **`getAccessToken()` during impersonation** — no longer attempts a refresh-token rotation when
  an impersonation token nears expiry. On expiry, discards only the cookie and in-memory session
  without touching the operator's `authed` marker, ensuring `stopImpersonation()` can still
  restore the original session.

## [9.2.0] - 2026-06-13

### Added

- **`auth.startImpersonation(accessToken, expiresAt)`** — switches the
  in-memory session to an impersonation token obtained from the management
  API (`POST /v2/management/users/{id}/impersonate`). Silent refresh is
  paused for the duration; the operator's HttpOnly refresh cookie is left
  intact so `stopImpersonation()` can restore the original session.

- **`auth.stopImpersonation()`** — ends impersonation by bootstrapping the
  operator's own session from the HttpOnly refresh cookie and resuming
  silent refresh. If the cookie is invalid or expired the session is cleared
  (normal logout behaviour).

## [9.1.7] - 2026-06-12

### Added

- **`auth.isImpersonating()`** — returns `true` when the current session token
  was issued via impersonation (JWT carries an `act` claim). Portals use this
  to render the operator-identity banner without parsing the JWT directly.

- **`AuthConfig.onSessionInvalidated`** — optional callback fired after a
  permanent server-side refresh rejection (`invalid_grant`, revoked token, DPoP
  mismatch). Fires after the in-memory session is cleared and
  `onAuthStateChanged(null)` is sent. Use it to show a "sua sessão expirou" toast
  so users understand they were logged out involuntarily.

### Fixed

- **bfcache re-bootstrap** — `startSilentRefresh()`'s `pageshow` handler now
  calls `getAccessToken()` directly after nulling the in-memory session, instead
  of delegating to `triggerCheck()` whose `if (this.session)` guard was
  short-circuiting the refresh. Without the fix, a bfcache restore triggered by
  `persisted=true` produced 0 transport calls instead of 1 — meaning the SDK
  silently served an expired or SES-002-revoked token.

- **`doRefresh` body param** — OAuth flows (`authorization_code`, `device_code`)
  return the refresh token in the response body. `doRefresh` now includes it as
  `refresh_token` in the POST body when available, avoiding DPoP-proof failures
  in environments where the `__Host-nuria_rt` HttpOnly cookie cannot be sent.

## [9.1.5] - 2026-06-11

### Chore

- Re-tag release to trigger npm CI publish (v9.1.4 tag was pushed alongside
  many other tags simultaneously, which prevented the GitHub Actions workflow
  from firing).

## [9.1.4] - 2026-06-11

### Security

- **Remove access token from localStorage** — `createSession()` no longer
  writes the AT or its expiry to the storage adapter. Only the non-sensitive
  `has_session` marker (`'1'`) is persisted. The AT stays in memory only,
  consistent with the v8 design goal of keeping all sensitive tokens out of
  JS-accessible storage. On every page reload, `init()` calls `/refresh` via
  the HttpOnly cookie — no performance shortcut that trades security for speed.

## [9.1.3] - 2026-06-11

### Changed

- Style-only: reformatted long `if` condition in `init()` for readability — no behaviour change.

## [9.1.2] - 2026-06-11

### Fixed

- **`init()` callback URL race** — `autoInit` no longer attempts a cookie-based
  silent refresh when the current URL contains both `code` and `state` query
  parameters. On an OAuth callback, `handleRedirectCallback()` is about to
  establish a fresh session via code exchange; an overlapping refresh would race
  against that exchange (potentially rotating the refresh token before the code
  can be redeemed) and — in frameworks that `await auth.ready` before routing,
  such as Angular's `provideAppInitializer` — would block the callback route
  from ever loading, producing an infinite spinner or a login loop.

## [9.0.7] - 2026-06-11

### Fixed

- **Mock type errors** — `AuthClient` mock objects in `angular-entrypoint.spec.ts`
  and `react-hooks.spec.ts` were missing the `ready` property introduced in
  9.0.6, causing `tsc --noEmit` to fail and block the CI publish pipeline.

### Added

- **`auth.account.getConsentStatus(clientId, scope)`** — queries
  `GET /v2/oauth/consent/status` and returns a `ConsentStatusResult`
  (`{ granted, missing_scopes, granted_scopes, client_name }`). Used by the
  OAuth consent screen to decide whether to prompt the user.

- **`auth.account.grantConsent(clientId, scope)`** — posts to
  `POST /v2/oauth/consent`. Persists the user's consent decision so the
  authorization server can skip the prompt on future requests with the same
  scope.

## [9.0.6] - 2026-06-11

### Added

- **`autoInit` — zero-boilerplate client initialization.** `createAuthClient()`
  now calls `init()` automatically in browser environments (`autoInit: true` by
  default). Apps no longer need `void auth.init()` in their setup code.
  Set `autoInit: false` to opt out and keep explicit control (e.g. in tests or
  when init must be sequenced after other async work).

- **`auth.ready: Promise<void>`** — resolves when initialization is complete.
  Await it whenever you need to be sure the session has been hydrated before
  proceeding (e.g. `await auth.ready` in a Nuxt plugin instead of
  `await auth.init()`). Resolves immediately when `autoInit: false`.

## [9.0.5] - 2026-06-10

### Added

- **DPoP auto-initialization in browser environments.** The `dpop` config field
  now accepts `"auto"` (new default in browser) in addition to a custom
  `DpopProofSigner` or `false` (disabled). When `"auto"`, the SDK generates and
  persists an ES256 key pair in IndexedDB on first use. Subsequent page loads
  restore the same key so the `cnf.jkt` binding is stable. Falls back to an
  ephemeral in-memory key when IndexedDB is unavailable (e.g. Safari private
  mode). SSR / Node.js: DPoP stays disabled (no `window`).

  Apps that previously created and wired up a signer manually can now remove
  that boilerplate — `createAuthClient({...})` handles it automatically.

## [9.0.4] - 2026-06-10

### Fixed

- Prettier formatting in `tryRestoreSessionFromCache` and `createSession` that
  was causing the CI lint step to fail, preventing the 9.0.3 npm publish.

## [9.0.3] - 2026-06-10

### Changed

- **Reload-resilient session** — the access token is now cached in `localStorage`
  (`nuria:auth:at` + `nuria:auth:at_exp`) after every successful refresh or login.
  On `init()`, if the cached AT is still valid, the SDK restores the session
  immediately without any network call. This eliminates the CTRL+SHIFT+R logout
  race: rapid reloads no longer trigger concurrent `/refresh` requests whose
  `Set-Cookie` gets cancelled. The refresh token remains exclusively in the
  `HttpOnly` cookie — this is not a rotation path. The cache is cleared on
  `logout()`, `revokeSession()`, and any permanent server rejection (4xx).

## [9.0.2] - 2026-06-10

### Added

- **`AuthClient.hasSessionMarker()`** — zero-network check that returns `true`
  when the `nuria:auth:has_session` storage key is set. Middleware and server
  components can use this to distinguish a genuine "not logged in" state (marker
  absent) from a transient init failure (marker present, token null — e.g. a
  CTRL+SHIFT+R RT rotation race). No HTTP call is made.

- **`auth.account.listSessions()`** — lists the caller's active refresh-token
  sessions (`GET /v2/me/sessions`). Each `SessionInfo` entry includes
  `sessionId`, `ipAddress`, `userAgent`, `clientId`, `createdAt`,
  `expiresAt`, and `lastUsedAt`.

- **`auth.account.revokeSession(sessionId)`** — revokes a specific session by
  its ID (`DELETE /v2/me/sessions/{id}`). Allows a user to sign out individual
  devices from the account security page.

### Fixed

- **Middleware resilience to rapid CTRL+SHIFT+R** — when `getAccessToken()`
  returns null but `hasSessionMarker()` is true (refresh token rotation race),
  the Nuxt global middleware now waits 900 ms and retries once before treating
  the user as logged out. Prevents spurious `/signin` redirects after 2–3 hard
  reloads in quick succession.

---

## [9.0.1] - 2026-06-10

### Fixed

- **`init()` no longer clears the session marker on transient refresh failures.**
  Previously, any error during `bootstrapFromCookie()` in `init()` removed
  `nuria:auth:has_session`, causing a hard logout on cold-Lambda starts and
  brief network blips. The marker is now only removed when the server returns a
  definitive 4xx (e.g. `401 Invalid token`) — network errors, `408`, `425`, and
  `429` leave the marker intact so the next `getAccessToken()` call can retry.

- **`FORCE_PASSWORD_RESET` error code exposed** — `AuthErrorCode.FORCE_PASSWORD_RESET`
  is now exported so callers can detect the legacy-hash upgrade path without
  checking raw strings.

- **`updateProfile({ name?, cellphone? })`** added to `auth.account` →
  `PATCH /v2/me`. Allows in-place name/phone updates from the accounts portal.

---

## [9.0.0] - 2026-06-10

### BREAKING — AWS SSO removed

`startAwsLogin`, `parseAwsQueryCallback`, `AWS_STORAGE_KEYS`,
`StartAwsLoginOptions`, and `AwsCallbackResult` are gone. The AWS IAM Identity
Center flow was incomplete — the helper returned an `idToken` but there was no
`loginWithAwsSsoToken()` to exchange it with the Nuria backend. Consumers that
need AWS federation should drive the standard OAuth 2.1 Authorization Code +
PKCE flow on their own (the backend `/v2/sso/aws` endpoint continues to exist for
non-SDK callers).

`LoginMethod` no longer includes `'aws_sso'`. `DEFAULT_LOGIN_METHODS` is now
`{ enabled: ['password', 'google', 'passwordless'], comingSoon: [] }`.

### BREAKING — `handleOidcCallback` no longer reads token from URL fragment

The OIDC callback flow now delivers a **bridge code** (`?oidc_code=…`) instead of
`#access_token=…`. The SDK exchanges that code at `POST /v2/login/oidc/redeem`
and receives the access token in the JSON body — eliminating the deprecated
implicit-flow pattern (OAuth 2.1 §2.1.2; token visible in browser history and
`Referer` headers).

**Migration:** the browser-side code does not change — `handleOidcCallback()` is
still the one call you make on the return page. The kernel version must be
≥ 2026-06-10 (commit `80ac557`) to emit `?oidc_code=` rather than `#access_token=`.
SPAs running the old kernel with the new SDK (or vice-versa) will throw
`CALLBACK_ERROR`.

### Added — magic-link login

Two new methods on `AuthClient`:

```ts
// Step 1 — send the link
await auth.sendMagicLink({ email: 'user@example.com' });

// Step 2 — user clicks link, URL carries ?token=…
const session = await auth.loginWithMagicLink({ token });
```

- `sendMagicLink({ email })` → `POST /v2/login/magic/send`
- `loginWithMagicLink({ token })` → `POST /v2/login/magic/verify`

### Added — account self-service: profile, email + phone verification

New methods on `auth.account`:

- `updateProfile({ name?, cellphone? })` → `PATCH /v2/me`
- `sendEmailVerification()` → `POST /v2/me/email/verify/send`
- `confirmEmailVerification(token)` → `POST /v2/email/verify/confirm` *(no session required)*
- `sendPhoneVerification()` → `POST /v2/me/phone/verify/send` → `PhoneVerificationChallenge`
- `confirmPhoneVerification({ challengeId, code })` → `POST /v2/me/phone/verify/confirm`

New exported types: `UpdateProfileOptions`, `UpdateProfileResult`,
`PhoneVerificationChallenge`.

### Added — `forceResetPassword` flow

`loginWithPassword` now throws `AuthError(AuthErrorCode.FORCE_PASSWORD_RESET)`
when the server returns `requiresPasswordReset: true`. The error's `details.body`
carries the scoped reset token. Exchange it:

```ts
try {
  await auth.loginWithPassword({ email, password });
} catch (e) {
  if (e instanceof AuthError && e.code === AuthErrorCode.FORCE_PASSWORD_RESET) {
    const resetToken = (e.details.body as { token: string }).token;
    await auth.forceResetPassword(newPassword, resetToken);
  }
}
```

`forceResetPassword(newPassword, resetToken)` → `POST /v2/password/force-reset`
with `Authorization: Bearer <resetToken>`. Returns a `Session`.

### Fixed — `isAuthenticated()` type guard (`exp == null`)

`isAuthenticated()` was using `!exp` to check for a missing expiry, which
incorrectly treated `exp = 0` (epoch) as "no expiry". Fixed to `exp == null`.

## [8.0.0] - 2026-05-30 — secure token storage (BREAKING)

### BREAKING — tokens are no longer persisted

The SDK now keeps the **access token in memory only** and the **refresh token
solely in the HttpOnly `__Host-nuria_rt` cookie**. Nothing token-shaped is ever
written to `localStorage`/`sessionStorage`/JS-readable cookies — closing the
XSS token-exfiltration exposure that motivated this release.

- **No more `nuria:session` storage key.** The full session is no longer
  serialized to the `StorageAdapter`. `getSession()`/`getClaims()` read the
  in-memory access token; `getSession().tokens.refreshToken` is always
  `undefined` (stripped in `createSession`).
- **`storage` now holds only transient OAuth state** (`state`, `nonce`, PKCE
  `code_verifier`, force-relogin marker, and the new non-sensitive
  `nuria:auth:has_session` marker). It defaults to **`sessionStorage`** in the
  browser (was `MemoryStorageAdapter`), since the redirect/PKCE flow needs to
  survive a full-page navigation.
- **Cookie-based silent refresh.** `doRefresh` always sends
  `credentials: 'include'` and never a `refresh_token` body param; the kernel
  resolves the `__Host-nuria_rt` cookie and rotates it. The authorization-code
  exchange (`exchangeCode`) now also sends `credentials: 'include'` so the
  cookie is set.
- **Bootstrap on load.** `init()` re-establishes the in-memory session via a
  cookie refresh **only** when the `nuria:auth:has_session` marker is present
  (set on login, cleared on logout); otherwise it stays anonymous with no
  network call. `getAccessToken()` follows the same rule.
- **`revokeSession()`** posts `/v2/logout` with `credentials: 'include'` and an
  empty body (cookie identifies the session).

**Migration:** remove any `storage: new WebStorageAdapter(localStorage)` you
passed to persist the session — it's unnecessary and no longer stores tokens.
Make sure the app origin and the kernel can share the `__Host-nuria_rt` cookie
(same registrable site, `credentials: 'include'`, CORS
`Access-Control-Allow-Credentials: true`). No public method signatures changed.

## [7.0.0] - 2026-05-30 — additive, non-breaking over v6

Every v7 addition is opt-in; the entire v6 surface is unchanged. The major
bump reflects the size of the new surface, not any removal.

### Added — self-service account management (`auth.account`)

A new `account` namespace on the auth client wrapping the kernel's
`/v2/me/*` endpoints.

- **2FA (TOTP):** `getTwoFactorStatus`, `enrollTotp`, `confirmTotp`, `disableTotp`.
- **Passkeys (WebAuthn/FIDO2):** `listPasskeys`, `enrollPasskey`, `deletePasskey`.
- **OAuth consents:** `listConsents`, `revokeConsent`.
- **Known devices:** `listDevices`, `trustDevice`, `untrustDevice`, `forgetDevice`.
- **Federated identities:** `listIdentities`, `unlinkIdentity`.
- **LGPD data rights:** `exportData`, `eraseAccount`.

### Added — passkeys (WebAuthn / FIDO2)

- `auth.loginWithPasskey(options?)` — passwordless login over
  `/v2/login/passkey/begin|finish` (usernameless when `email` is omitted).
- `auth.account.enrollPasskey/listPasskeys/deletePasskey`.
- Browser glue: `createPasskeyCredential`, `getPasskeyAssertion`,
  `isWebAuthnSupported`, `isPlatformAuthenticatorAvailable`, plus
  `base64UrlEncode`/`base64UrlDecode`.

### Added — federated OIDC IdP login

- `auth.listOidcProviders()`, `auth.startOidcLogin({ provider, returnUrl })`,
  `auth.handleOidcCallback()` (reads the access token from the callback URL
  fragment; refresh token stays in the `__Host` cookie).

### Added — DPoP sender-constrained tokens (RFC 9449)

- `createDpopSigner`, `persistDpopSigner`, `loadDpopSigner`, `DpopSigner`
  (ES256 key, RFC 7638 `jkt` thumbprint, `dpop+jwt` proofs, IndexedDB
  persistence).
- Opt in via `createAuthClient({ dpop })`: token requests attach a binding
  proof; resource + account requests present the bound token under the `DPoP`
  scheme with a fresh `ath` proof. Unset → plain Bearer (unchanged).

### Added — step-up authentication (RFC 8176)

- `auth.getAssurance()`, `auth.satisfiesStepUp(requiredAcr, maxAgeSeconds?)`,
  `auth.stepUp(options?)`.
- Pure helpers mirroring the kernel `StepUpPolicy`: `ACR_*`/`AMR_*` constants,
  `deriveAcr`, `satisfiesAcr`, `satisfiesMaxAge`, `readAssurance`.
- `acr`, `amr`, `auth_time` added to `TokenClaims`.

New exported types: `AccountClient`, `TwoFactorStatus`, `TotpEnrollment`,
`ConsentInfo`, `DeviceInfo`, `FederatedIdentityInfo`, `DataExport`,
`PasskeyInfo`, `PasskeyLoginOptions`, `OidcProvider`, `OidcLoginOptions`,
`AssuranceLevel`, `StepUpOptions`, `DpopProofSigner`, `DpopProofParams`,
`DpopPersistenceOptions`, and the WebAuthn option/result shapes.

## [6.0.0] - 2026-05-05

### BREAKING — legacy/idToken login methods removed

Cleanup of redundant and idToken-implicit-flow methods. The SDK now
exposes a single coherent set of login surfaces aligned with v2 OAuth
+ PKCE; legacy v1 flows continue to live in the backend's `/api/v1/*`
routes (untouched by this release) and are NOT in the SDK contract.

**Removed methods (and their types):**

| Removed | Replacement | Why |
|---|---|---|
| `loginWithGoogle(idToken)` | `loginWithGoogleCode(code)` | Implicit `id_token` flow proved unreliable in production (FedCM cooldown / inert iframe). The OAuth 2.0 code flow via `createGoogleCodeClient` is Google's officially supported path for custom buttons. |
| `loginWithAws(idToken)` | `startAwsLogin` (OAuth code + PKCE) | Same reason — implicit flow replaced by code flow. |
| `loginWithCodeSent` | `startLoginCodeChallenge` | Pure alias, removed for surface clarity. |
| `completeLoginWithCode` | `verifyLoginCode` | Pure alias. |
| `LoginCodeChallengeOptions.destination` | (gone) | Backend resolves destination from the stored user profile; client value was ignored. |
| `GoogleLoginOptions`, `AwsLoginOptions` types | (gone) | Type exports tied to the removed methods. |

**Migration:**

```ts
// Before (v5)
await auth.loginWithGoogle({ idToken });
await auth.loginWithAws({ idToken });
await auth.loginWithCodeSent({ email });
await auth.completeLoginWithCode({ challengeId, code });

// After (v6)
await auth.loginWithGoogleCode({ code });          // popup flow via createGoogleCodeClient
await startAwsLogin({ /* ... */ });                // OAuth code + PKCE redirect
await auth.startLoginCodeChallenge({ email });
await auth.verifyLoginCode({ challengeId, code });
```

### Changed — `loginWithPassword` un-deprecated, scoped to portal

`loginWithPassword` was tagged `@deprecated` since the product
direction is passwordless, but it remains the authentication primitive
that the SSO portal (`accounts.nuria.com.br`) needs. Promoted to
first-class v2 method with an explicit doc comment: **portal-only —
consumer SPAs should use `startLogin()` (OAuth + PKCE) and let
accounts handle credentials**, so the user sees a single sign-in
surface across apps.

### Notes

- Backend `/v2/login`, `/v2/google` (idToken), and `/v2/sso/aws` endpoints
  remain in the kernel for backward compatibility with any non-SDK
  caller; they are simply no longer reached from this SDK.
- Backend `/api/v1/*` routes are untouched and continue under the
  existing `Sunset: 2026-12-31` header.

## [5.1.0] - 2026-05-05

### Changed — wider refresh buffer (2 min → 5 min)

The threshold at which `getAccessToken()` proactively rotates the access
token was sized for ideal-world timer behaviour. Real browsers throttle
backgrounded tabs hard (Chrome intensive throttling caps `setInterval`
at 1 fire/min after 5 min hidden; Safari freezes timers under memory
pressure; mobile battery savers defer wakeups by minutes), and the
2-min cushion was thin enough that a missed tick produced visible
session loss. Bumped to **5 min** and extracted to a documented
`REFRESH_BUFFER_MS` constant.

Pairs with the kernel's new 60-min access TTL (was 15 min) — the SDK
now schedules rotation at ~minute 55 with comfortable headroom for
any throttle.

### Added — bfcache and offline reactivation paths

`startSilentRefresh()` now wires three listeners (was one):

- `visibilitychange` (existing) — tab returns from another tab/window.
- `pageshow` with `event.persisted=true` — bfcache restore on
  Safari/Firefox. The page's JS state is frozen-and-thawed without a
  full reload, so `init()` does NOT re-run; this is the only reliable
  signal that we're resuming from cache.
- `online` — refreshes after the network comes back, in case we were
  offline through an expiry window.

Each fires a single `getAccessToken()` which is a no-op if the access
token is still healthy. Cleanup tracking is now an array, so
`stopSilentRefresh()` and `logout()` detach all three.

### Added — regression tests for refresh contract

New `tests/silent-refresh.spec.ts` with 8 tests pinning the buffer
threshold, each reactivation listener, and teardown — so future PRs
that accidentally shrink the buffer or drop a listener fail CI.

## [5.0.1] - 2026-05-01

### Added — `getActor()` and `ActorClaim` (RFC 8693)

The kernel now stamps and parses the RFC 8693 §4.1 `act` claim as
plumbing for the upcoming support-impersonation flow. The SDK exposes
the typed shape so apps can render an "acting as" banner without
casting through `unknown`:

- `ActorClaim` interface: `{ sub: string; name?: string; email?: string }`.
- `TokenClaims.act?: ActorClaim` on the decoded payload.
- `AuthClient.getActor(): ActorClaim | null` — defensive parser that
  mirrors the kernel: returns `null` for missing/malformed claims so
  the call never throws on a regular session.

Inert today (no token producer stamps the claim yet); declaring it now
keeps the eventual rollout purely additive.

## [5.0.0] - 2026-04-30

### BREAKING — `attachCustomGoogleButton` removed

The transparent-GIS-overlay helper (added in 4.1.0) is gone, along with
its `AttachCustomGoogleButtonOptions` and `CustomGoogleButtonHandle`
types. The overlay pattern was a workaround for Google's "no custom
buttons on `google.accounts.id`" rule and proved unreliable in practice:
the personalized FedCM iframe enters cooldown / layout-shift states
where it visually renders but the click is inert (cursor flips to
default), and there's no client-side fix because the iframe is
cross-origin.

**Migration:**
- For fully custom-styled buttons, use `createGoogleCodeClient` (added
  in 4.2.0) — Google's officially supported `google.accounts.oauth2`
  code flow, which allows programmatic invocation. Pair with
  `loginWithGoogleCode({ code })` which posts to the backend's
  `/v2/google/code` exchange endpoint.
- For the GIS-rendered button (no custom styling), keep using
  `renderGoogleSignInButton` and `loginWithGoogle({ idToken })`.

## [4.2.0] - 2026-04-30

### Added — `loginWithGoogleCode` on the AuthClient

`AuthClient.loginWithGoogleCode({ code, redirectUri? })` posts to the new
backend endpoint `POST /v2/google/code`, which exchanges the auth code at
`oauth2.googleapis.com/token` server-side (with `client_secret`) and
returns a session — same shape as `loginWithGoogle({ idToken })`. Pair
with `createGoogleCodeClient` (below).

### Added — `createGoogleCodeClient` (OAuth 2.0 code flow)

New helper for the **OAuth 2.0 Authorization Code flow** with a fully
custom button. Wraps `google.accounts.oauth2.initCodeClient` — Google's
separate API that, unlike `google.accounts.id`, **officially supports**
programmatic invocation from custom-styled buttons.

```ts
import { createGoogleCodeClient } from '@nuria-tech/auth-sdk';

const client = await createGoogleCodeClient({
  clientId,
  scope: 'openid email profile',
  uxMode: 'popup',
  onCode: ({ code }) => fetch('/v2/google/code', {
    method: 'POST',
    body: JSON.stringify({ code }),
  }),
});
myCustomButton.addEventListener('click', () => client.requestCode());
```

Popup mode opens an OAuth consent window; the code arrives via JS
callback. Redirect mode is also supported. The SDK auto-generates and
verifies a CSRF `state`. **Code-to-token exchange must happen on the
backend** — Google's `/token` lacks reliable CORS for SPAs and the
exchange requires `client_secret`.

### Refactor — shared GIS script loader

Extracted `loadGisScript()` and `GIS_SCRIPT_URL` into `utils/gis-loader.ts`
so `google.ts` (Sign in with Google / FedCM) and the new
`google-oauth2.ts` (OAuth 2.0 code flow) load `accounts.google.com/gsi/client`
through a single page-scoped promise — the script tag is fetched at most
once regardless of which helper consumers use first.

## [4.1.0] - 2026-04-30

### Added — `attachCustomGoogleButton`

New helper for shipping a custom-branded Google sign-in button while keeping
GIS' click handling. The helper renders the official GIS button as a
transparent overlay on top of a caller-styled container, so real user
clicks land on the GIS iframe (preserving FedCM user activation and
avoiding the cooldown problems that affect `prompt()`-only integrations).

```ts
import { attachCustomGoogleButton } from '@nuria-tech/auth-sdk';

const handle = await attachCustomGoogleButton({
  clientId,
  container: myStyledButtonEl,
  onCredential: ({ idToken }) => signIn(idToken),
});
// later: handle.refresh() | handle.destroy()
```

The container should be roughly the size of the natural GIS button
(~40px tall for `size: 'large'`, width 200–400px) so the overlay fully
covers the visible click area. The helper auto-promotes `position: static`
containers to `relative` and keeps the overlay sized via ResizeObserver.

## [4.0.2] - 2026-04-30

### Added — Google GIS customization options

`renderGoogleSignInButton()` now exposes the supported Google Identity
Services button options (`type`, `theme`, `size`, `text`, `shape`,
`logoAlignment`, `width`, `locale`, `clickListener`, `state`) plus the
safe `initialize()` options apps commonly need (`loginHint`, `hd`,
`context`, `uxMode`, `promptParentId`, `stateCookieDomain`,
`allowedParentOrigin`, `cancelOnTapOutside`, `itpSupport`,
`useFedcmForPrompt`, `useFedcmForButton`, `buttonAutoSelect`, etc.).

The SDK still owns `client_id`, `callback`, and `nonce` so nonce
validation cannot be bypassed by consumers. Existing defaults are
preserved; apps can now opt out of the personalized FedCM button with
`useFedcmForButton: false` when that iframe causes layout shifts.

## [4.0.1] - 2026-04-30

### Fixed — Sign-in with Google button: deterministic personalized variant

`gsi.initialize()` now passes `use_fedcm_for_button: true` alongside the
existing `use_fedcm_for_prompt: true`. Without this flag, the personalized
button variant ("Sign in as <Name>", rendered via cross-origin iframe)
relied on third-party cookies to negotiate the Google session — a path
that is unreliable on Chrome 120+ and any browser with 3PC blocked.

The legacy 3PC path could (a) silently fail to render the personalized
variant or (b) swap from the generic inline `div[role="button"]` to the
iframe variant several seconds after first paint, causing visible
layout instability in pages that styled the GIS host element via
`:deep()` selectors.

With FedCM as the canonical channel for the button, the variant
selection is deterministic across browsers and the swap (if any) is
gated by the FedCM handshake rather than ambient cookie state.

No API surface change — the flag is internal to `ensureGsiInitialized()`.

## [4.0.0] - 2026-04-30

### BREAKING — `logout()` now forces re-authentication on next sign-in

Calling `auth.logout()` used to clear local state and let the next
`auth.startLogin()` glide silently through the upstream SSO session,
which meant a user who pressed "Sair" in an app would frequently land
back inside it without any visible login step. Some browsers were even
silently re-issuing tokens via Google FedCM auto-select.

`logout()` now persists a one-shot marker that the next
`startLogin()` consumes and translates into the OIDC standard
`prompt=login` parameter on the authorize URL. The IdP renders its
login UI even when its own session is still warm, so the user always
sees and clicks through a real credential challenge.

```ts
// Default — recommended for app "Sair" buttons
await auth.logout();
await auth.startLogin(); // → ?prompt=login on the authorize URL

// Opt out — preserve classic SSO across logout. Use only when the
// app has a deliberate reason (e.g. a background refresh failure
// where the user should glide back into the same identity).
await auth.logout({ keepSso: true });
```

The marker is per-app-storage (origin-scoped on `WebStorageAdapter`).
Logging out of app A does not affect app B; each app independently
arms its own re-authentication on its next `startLogin()`. Explicit
`startLogin({ prompt: ... })` always wins over the marker;
`extraParams.prompt` overrides both.

The marker is consumed only **after the redirect dispatches** — if
`onRedirect` (or `window.location.assign` configuration) throws before
navigation succeeds, the marker stays armed so the user's retry still
goes through `prompt=login`.

`MemoryStorageAdapter` loses the marker on page reload (in-memory
only). Use `WebStorageAdapter` / `CookieStorageAdapter` for the
force-relogin guarantee to survive reload.

`LogoutOptions` is exported from the package root.

#### Migration

| Before                          | After (default)                              |
| ------------------------------- | -------------------------------------------- |
| `auth.logout()` then user clicks "Entrar" → silent SSO re-signs them in | `auth.logout()` then user clicks "Entrar" → IdP shows login UI |
| `auth.logout()` then `auth.startLogin()` → no `prompt` on URL | `auth.logout()` then `auth.startLogin()` → `prompt=login` on URL |

If your app *intentionally* depended on the old silent-SSO-after-logout
behavior, switch the call to `auth.logout({ keepSso: true })`.

The `accounts.nuria.com.br` portal opted out of the marker because it
is itself the IdP — there is no upstream SSO above it for the marker
to influence.

### Added — Typed `prompt` option on `startLogin()`

`StartLoginOptions.prompt` accepts the OIDC values
`'none' | 'login' | 'consent' | 'select_account'` directly. Equivalent
to passing it through `extraParams.prompt` (which still works and can
override, useful for OIDC space-separated combos like
`"login consent"`).

### Added — Server-side OIDC `prompt` plumbing

`buildOAuthAuthorizeUrl` forwards `prompt` to the kernel's
`/v2/oauth/authorize`, and the kernel forwards it onward to
`accounts/signin` when no SSO session is present. The accounts portal
honors `prompt=login` and `prompt=select_account` by rendering the
login form even with an active session.

### Added — `disableGoogleAutoSelect()` integrated into accounts logout

The accounts portal now calls `disableGoogleAutoSelect()` from its
"Sair" handler so Google Identity Services / FedCM cannot silently
re-issue a credential on the next `/signin` visit. Apps embedding the
SDK can do the same in their own logout flow if they render the GIS
button.

## [3.2.0] - 2026-04-30

### Added — `AuthError.details` carries the server error body

`FetchAuthTransport` now parses non-OK responses and attaches the body
to the thrown `AuthError` as `details: AuthErrorDetails`. Consuming apps
no longer have to choose between using the SDK and reading
`errorCode`/`errorDescription`/`traceId` from the `/v2/*` envelope —
both are available on the same exception.

```ts
try {
  await client.loginWithGoogle({ idToken });
} catch (e) {
  if (e instanceof AuthError) {
    e.details.status;            // 404
    e.details.errorCode;         // "resource_not_found"
    e.details.errorDescription;  // server-provided message
    e.details.traceId;           // for support / log correlation
  }
}
```

`AuthErrorDetails` is exported from the package root. The shape
mirrors the v2 contract (`error`, `errorCode`, `errorDescription`,
`traceId`, `feature`) plus `status` and the raw `body` for callers
that need the full payload. Legacy `/api/v1/*` responses populate
whichever of those fields the server happens to send.

`AuthError`'s constructor gained a 4th optional argument
(`details: AuthErrorDetails = {}`) — fully backwards-compatible with
existing call sites that pass `(code, message)` or
`(code, message, cause)`. The `details` field is always present
(empty object when not set) so consumers can skip null checks.

The `HTTP_ERROR` message format changed from `HTTP <status>` to
`HTTP <status> (<errorCode>)` when an `errorCode` is available — old
callers that only inspect `error.code === HTTP_ERROR` are unaffected.

## [3.1.0] - 2026-04-30

### Added — Device authorization grant (RFC 8628) verification helpers

The kernel now supports the OAuth Device Authorization Grant for
headless devices (TVs, IoT, SSH terminals, CI runners). Polling on the
device side belongs to the device's own runtime — out of scope for a
browser SDK — but the **verification page** the user opens to approve
the flow runs in the browser. Three new methods on `AuthClient` cover
that surface so consuming SPAs (notably `accounts.nuria.com.br/device`)
don't have to wire raw fetch calls:

- `lookupDeviceUserCode(userCode)` → `Promise<DeviceUserCodeLookup>`
  (`{ userCode, clientId, clientName, scope, expiresAt }`). Calls
  `GET /v2/oauth/device?user_code=` and returns the metadata needed to
  render "you are about to authorize &lt;client&gt;" before the user
  confirms. Throws on unknown / expired / non-pending codes
  (anti-enumeration — collapsed by design).
- `approveDeviceUserCode(userCode)` → calls
  `POST /v2/oauth/device/approve` with `Authorization: Bearer <session>`.
  Binds the caller's subject onto the device-flow row; the next poll
  on the device's `/v2/oauth/token` will succeed with access + refresh
  tokens.
- `denyDeviceUserCode(userCode)` → calls
  `POST /v2/oauth/device/deny`. Idempotent for already-denied codes.
  Bearer-required (otherwise anyone could DOS another user's device flow).

Both approve and deny use `getAccessToken()` internally, so silent
refresh handles short-lived access tokens transparently. Calls without
a session throw `AuthError(UNAUTHENTICATED)`.

### Changed

- `AuthErrorCode` gained `UNAUTHENTICATED` for the new approve/deny
  helpers (the existing `INVALID_CONFIG` was the wrong shape — it
  signals misconfiguration, not a missing session).

### Removed

- **Server-side launch links are gone.** The kernel removed
  `POST /v2/oauth/launch-link` + `/exchange` and the
  `OAuthLaunchState` DDB table. The use case those endpoints served
  (backends emailing a deep link that drops the user logged in at a
  client app) is better covered by the standard authorization code
  flow with the loopback or device grant — both fully OAuth 2.1
  compliant. No SDK code referenced those endpoints, but the
  `AGENTS.md` "Server-side launch links" section is replaced with the
  new "Native and headless flows (RFC 8252 + RFC 8628)" section.

### Native CLI / desktop apps (RFC 8252)

The kernel now permits loopback redirect URIs for the standard
`/v2/oauth/authorize` + `/v2/oauth/token` flow: register
`http://127.0.0.1/<path>` once on the OAuth client and any port the
native app picks at request time matches. Path and query still have to
be exact. `localhost` is intentionally **not** treated as loopback
(RFC 8252 §8.3). The SDK does not ship a CLI runtime — but the same
endpoints + PKCE rules apply, so a native app can reuse the SDK's
`createCodeChallenge` + `randomString` primitives if it bundles them.

### Migration

If you weren't using the launch-link endpoints, nothing changes for
you. If you were:

- Single-flight, browser-based deep links (Nuria Portal-style): the
  user clicks a link in an email and lands logged in. The standard
  `/v2/oauth/authorize` PKCE flow (the one `auth.startLogin()` already
  uses) does this without the launch-link hop. The accounts SSO cookie
  carries the existing session into the authorize page.
- Native CLI launching login via email: switch to the loopback redirect
  flow above. Polling on `/v2/oauth/device` is also an option if the
  CLI cannot bind a port.

## [3.0.4] - 2026-04-29

### Changed

- **`extractRoles()` no longer reads the OAuth `scope` / `scopes` claims.**
  Scopes are a distinct concept from roles in the Nuria token model
  (`profile:write`, `nuria:developer`, `myconnect:read` are scopes; roles
  like `cmauth:list_users` come from the SubjectSession in DDB and the
  /v2/verify response). The previous behaviour caused scope strings to
  leak into role-gated UI checks. Consumers that want the scope list now
  call the new `extractScopes()` helper.

### Added

- `extractScopes(...sources)` — deduplicated list of OAuth scopes pulled
  from the standard `scope` claim (RFC 6749 §3.3, space-separated) and
  the array-form `scopes` alias used by the /v2/verify response.
- `TokenClaims` gained typed fields for the JWT additions stamped by the
  kernel (`iss`, `aud`, `sub`, `jti`) and the Nuria-specific claims that
  were previously only reachable via the index signature (`subject_type`,
  `subject_phone`, `subject_guid`, `company_origin`, `scope`). Existing
  consumers keep working — these are additive optional fields with the
  same names the kernel emits.

### Migration

If any downstream code was relying on `extractRoles()` returning the
contents of the `scope` claim, switch that call to `extractScopes()`.
The shape (deduplicated `string[]`) is identical; only the input claims
change.

## [3.0.3] - 2026-04-29

### Changed

- `renderGoogleSignInButton()` / `promptGoogleOneTap()` are now idempotent
  for the same client_id within a single page lifecycle. The Google
  Identity Services nonce is minted once per page load, stored in
  `sessionStorage`, and reused across re-renders. This suppresses the
  `[GSI_LOGGER]: google.accounts.id.initialize() is called multiple times`
  warning that fired when callers re-rendered the button (theme switches,
  responsive resize, HMR remounts) — `gsi.initialize()` is now invoked
  exactly once and a single internal delegate routes credentials to the
  most recently registered `onCredential` callback. Nonce freshness is
  preserved across page loads (every reload mints a new nonce); replay
  defense is unchanged because the kernel still validates the JWT
  `nonce` claim against the stored value.
- `disableGoogleAutoSelect()` now also resets the in-memory init state so
  the next login mints a fresh nonce and re-binds GIS callbacks.

## [3.0.1] - 2026-04-29

### Changed

- `startLoginCodeChallenge()` / `loginWithCodeSent()` no longer serialize
  `destination` in the `/v2/login-code/challenge` request body. The backend
  resolves the destination from the stored user profile and already ignored
  client-supplied values.
- `LoginCodeChallengeOptions.destination` is now marked `@deprecated` for
  source compatibility while consumers migrate away from passing it.

## [3.0.0] - 2026-04-29

### Breaking — Google + AWS SSO migrated to OAuth 2.1 compliant flows

The Implicit grant (`response_type=id_token`) used for Google and
AWS IAM Identity Center is forbidden by OAuth 2.1 (RFC 9700 / Browser-Based
Apps BCP). Both providers now follow flows that the spec explicitly
endorses:

- **Google → Google Identity Services (GIS / FedCM).** The browser no
  longer redirects to `accounts.google.com/o/oauth2/v2/auth?response_type=id_token`.
  The SDK loads `accounts.google.com/gsi/client`, renders the official
  Sign in with Google button, and surfaces the id_token through a JS callback.
  No more URL fragment handoff, no more `pendingIdToken` shuffle through
  `sessionStorage`.
- **AWS IAM Identity Center → Authorization Code + PKCE.** The browser
  receives a `code` in the query string, exchanges it at the issuer's
  `/token` endpoint with the stored `code_verifier`, and validates the
  `nonce` claim before returning the id_token. AWS supports PKCE-only
  public clients, so no `client_secret` is ever in play.

Backend (`/v2/google`, `/v2/sso/aws`) is unchanged — both endpoints still
take `{ idToken }` and validate it the same way. Only the *client-side
acquisition* of the id_token changes.

#### Removed (Google)

- `startGoogleLogin(...)` — the implicit redirect entry point.
- `parseGoogleHashCallback(hash)` — the URL-fragment parser.
- `consumePendingGoogleIdToken()` — the cross-page handoff.
- `StartGoogleLoginOptions` type.
- `GOOGLE_STORAGE_KEYS.state` / `.returnSearch` / `.pendingIdToken` keys
  (only `nonce` survives).

#### Added (Google)

- `renderGoogleSignInButton({ clientId, element, onCredential, onError, ... })`
  — loads GIS, mints a nonce, renders the official button into the DOM
  element, and validates the `nonce` claim of the returned id_token with
  `timingSafeEqual` before invoking `onCredential`.
- `promptGoogleOneTap({ clientId, onCredential, onError })` — triggers
  the FedCM/One Tap UI without a button.
- `cancelGooglePrompt()` — cancels an in-flight prompt.
- `disableGoogleAutoSelect()` — call on logout to prevent silent
  re-sign-in.
- `GoogleCredentialResponse`, `RenderGoogleSignInButtonOptions`,
  `PromptGoogleOneTapOptions` types.

#### Removed (AWS)

- `parseAwsHashCallback(hash)` — synchronous URL-fragment parser.
- `consumePendingAwsIdToken()` — the cross-page handoff.
- `AWS_STORAGE_KEYS.nonce` / `.state` / `.returnSearch` / `.pendingIdToken`
  (replaced by a single per-state PKCE bag).

#### Added (AWS)

- `parseAwsQueryCallback(search)` — async. Parses `?code&state`,
  exchanges the code at the bag's `tokenEndpoint`, validates the nonce in
  the returned id_token, returns `{ idToken, returnSearch }` or `null` if
  no code is present. Throws `AuthError` for explicit failure modes
  (`MISSING_STATE`, `STATE_MISMATCH`, `TOKEN_EXCHANGE_FAILED`,
  `CALLBACK_ERROR`).
- `tokenEndpoint` option on `StartAwsLoginOptions` (defaults to
  `${issuerUrl}/token`).
- `AwsCallbackResult` type.

#### Behaviour changes (AWS, internal)

- `startAwsLogin` is now `async` (computes the S256 challenge via
  `crypto.subtle.digest`).
- PKCE bag is keyed by `state` (`nuria:aws:pkce:<state>`), so concurrent
  tabs no longer clobber each other.
- State validation is **strict**: a bag missing for the returned `state`
  is treated as replay, not "soft" backwards compatibility.
- Nonce validation uses `timingSafeEqual` against the id_token claim.

### Migration

Most apps will only touch their sign-in page:

```diff
- import { startGoogleLogin, consumePendingGoogleIdToken } from '@nuria-tech/auth-sdk';
+ import { renderGoogleSignInButton } from '@nuria-tech/auth-sdk';

- <button @click="startGoogleLogin({ clientId, redirectUri })">Sign in with Google</button>
+ <div ref="googleHost"></div>
+ onMounted(() => renderGoogleSignInButton({
+   clientId,
+   element: googleHost.value,
+   onCredential: ({ idToken }) => $auth.loginWithGoogle({ idToken }),
+ }));
```

The middleware that intercepted Google's hash callback (`#id_token=...`)
can be deleted entirely — GIS never puts the id_token in the URL.

For AWS IAM Identity Center:

```diff
- const result = parseAwsHashCallback(window.location.hash);
- if (result) await $auth.loginWithAws({ idToken: result.idToken });
+ const result = await parseAwsQueryCallback(window.location.search);
+ if (result) await $auth.loginWithAws({ idToken: result.idToken });
```

### Security

- Closes the audit findings flagged on 2.0.10: implicit-flow id_token
  no longer crosses `sessionStorage`; state validation in both flows is
  now strict and uses constant-time comparison; multi-tab PKCE bags
  isolated by state prevent cross-tab clobber.
- Google Identity Services (GIS) / FedCM is the path Google has officially recommended for SPAs since
  the implicit-flow deprecation.

## [2.0.10] - 2026-04-29

> Docs-only release. No runtime change vs. 2.0.9 — published to keep the
> npm version aligned with the AGENTS.md / README updates and the
> kernel-side launch-link feature documented in this window.

### Documentation

- **OAuth 2.1 posture stated explicitly.** Top of `README.md` and
  `AGENTS.md` now call out that the SDK targets OAuth 2.1: PKCE
  mandatory on every flow, no `client_secret` pathway,
  `code_challenge_method=S256` hardcoded. `package.json` description
  updated to match. No behavioural change — the SDK has always enforced
  these — the docs just stop calling it "OAuth 2.0" loosely.
- **Server-side launch links documented** in `AGENTS.md`. The kernel
  gained `POST /v2/oauth/launch-link` (+ `/exchange`) for backends that
  need to mint authorize URLs without a browser session. The SDK is
  browser-only and doesn't ship a client for these endpoints, but
  consumers will inevitably ask "how do I mint URLs from my server?" —
  the docs now answer it (with a pointer to the kernel's
  `CONTRACT_V2.md`) instead of letting the question loop back as a
  feature request.
- **`README.md` Public API section** now lists `revokeSession()` and
  `revokeAllSessions()`. Both shipped in 2.0.7 / 2.0.9 and were
  documented in `AGENTS.md` and the changelog, but missed the
  README's `interface AuthClient` block.

## [2.0.9] - 2026-04-29

> 2.0.8 was tagged but not published — CI lint broke on a long ternary
> in the new method. 2.0.9 ships the same change with the formatting
> fix.

### Added

- **`AuthClient.revokeAllSessions()`** — best-effort
  `POST /v2/logout/global` (Bearer required) that revokes **every** refresh
  token belonging to the authenticated subject server-side. Intended for
  the SSO portal (accounts.nuria.com.br): when a user signs out at the
  account center, every device, browser tab, and OAuth-integrated app the
  subject ever logged into loses the ability to renew. Per-app
  integrations should keep using `revokeSession()` for local-only
  sign-out.

  Same best-effort posture as `revokeSession`: does not clear the local
  session (caller pairs with `logout()`), and 4xx / network errors are
  swallowed so the caller's local cleanup always proceeds.

  Dev tokens (`/v2/auth/dev-token`, carry a `jti`) are intentionally NOT
  affected — the kernel keeps them on a separate revocation trail and
  `EvaluateAccess` bypasses the session kill-switch for JTI-bearing
  tokens. Developers signing out of the SSO portal don't lose their
  long-lived testing credential.

  Requires backend with `POST /v2/logout/global` deployed (added in the
  same release window). Calls against older deploys 404 silently — same
  no-op end state as a successful revoke.

## [2.0.7] - 2026-04-28

### Added

- **`AuthClient.revokeSession()`** — best-effort `POST /v2/logout` with the
  current session's refresh token. Server-side only; does not clear the
  local session, so callers can sequence `revokeSession()` →
  `logout()` without losing the refresh token mid-flight. Network and
  4xx errors are swallowed (already-revoked, unknown token, transient
  failure) so the caller's local cleanup always proceeds. Replaces the
  reimplementation each consumer was carrying inline.

### Changed

- `TokenClaims` now declares `avatar_url?: string` explicitly. The Nuria
  backend emits the claim only for Google logins (with the real picture);
  password / AWS SSO logins omit it so consumers can fall back to
  initials. `picture` (standard OIDC) is still recognized by
  `extractAvatarUrl` as a secondary source.

## [2.0.6] - 2026-04-28

### Changed

- **`DEFAULT_AUTH_BASE_URL` flipped to `https://auth.nuria.com.br`.** The
  v2 backend now lives at `auth.nuria.com.br` (shorter, no version suffix).
  `ms-auth-v2.nuria.com.br` continues to work as a legacy alias from the
  same stack — set `baseUrl` explicitly if you need to keep using it.
  `ms-auth.nuria.com.br` still points to the (legacy) v1 backend, so
  consumers relying on the previous default were always hitting v1 by
  accident.

## [2.0.5] - 2026-04-28

> Consolida o trabalho que estava previsto para 2.0.5 e 2.0.6 (nenhuma das
> duas chegou a ser publicada). AWS SSO, login-methods config, hardening
> diversos, e a virada do `DEFAULT_AUTH_BASE_URL` saem juntos nesta release.

### Added

- **AWS IAM Identity Center (AWS SSO) federated login** in the same shape as
  the existing Google flow. Targets a *customer-managed application* registered
  in your IAM Identity Center instance.
  - `startAwsLogin(options)` — generates `nonce` + `state`, persists them and
    `returnSearch` to `sessionStorage`, then redirects to the IAM Identity
    Center authorization endpoint with `response_type=id_token`. The endpoint
    is derived from `issuerUrl` (`${issuerUrl}/authorize`) or taken verbatim
    from `authorizationEndpoint` when the discovery document advertises a
    non-standard path.
  - `parseAwsHashCallback(hash)` — extracts `id_token` from the URL hash and
    validates the `state` round-trip before consuming it. Stores the token as
    `pendingIdToken` and clears `nonce`/`state`/`returnSearch`.
  - `consumePendingAwsIdToken()` — reads and removes the pending IAM Identity
    Center id token from `sessionStorage`.
  - `AWS_STORAGE_KEYS` — constant storage key names used by the AWS utilities.
  - `AuthClient.loginWithAws({ idToken })` — exchanges the id token for a
    Nuria `Session` via `POST /v2/sso/aws`. The kernel validates the token
    against the IAM Identity Center JWKS (issuer + audience pulled from
    Secrets Manager) and only signs in users that are already provisioned
    and active — no auto-create. Browser/SSO mode also rotates the
    `__Host-nuria_rt` cookie, mirroring `/v2/google`.
  - New `AwsLoginOptions` type + `StartAwsLoginOptions` exported from the main
    entrypoint.
- **Login-methods config in `createAuthClient`.** New `AuthConfig.loginMethods`
  option `{ enabled, comingSoon }` (subset of `'password' | 'google' |
  'passwordless' | 'aws_sso'`) tells login UIs which buttons to render and
  which to advertise as "Em breve". Read back synchronously with the new
  `AuthClient.getLoginMethods()` — no network call. Static config replaces
  any per-OAuth-client backend lookup; everything an integrating app needs
  lives in its own `createAuthClient` call.
  - Defaults exported as `DEFAULT_LOGIN_METHODS`: `enabled: ['password',
    'google']`, `comingSoon: ['passwordless', 'aws_sso']` — matches the
    legacy Nuria signin page behaviour.
  - Either field can be omitted to fall back to its default; unknown method
    values are silently dropped; methods listed in `enabled` are stripped
    from `comingSoon` to prevent UIs from rendering a duplicate "Em breve"
    badge next to a working button.
  - `LoginMethod`, `LoginMethodsConfig`, and `LoginMethodsConfigInput` types
    exported from the main entrypoint.
  - `startLogin()` now serializes the resolved `loginMethods` into
    `?login_methods_enabled=` / `?login_methods_coming_soon=` (CSV) on the
    redirect URL. The Nuria backend forwards these to accounts/signin so
    the central login UI renders the right buttons for the calling app —
    no per-client backend lookup required for the 99% case where apps
    redirect to accounts. `extraParams` cannot override these reserved
    keys. UI-hint only; the kernel remains the auth gate.

### Changed

- **`DEFAULT_AUTH_BASE_URL` flipped to `https://ms-auth.nuria.com.br`.** The
  legacy `ms-auth-v2.nuria.com.br` host stays live as a CNAME alias on the
  same API Gateway, so apps that pin `baseUrl` in `createAuthClient` keep
  working unchanged. Apps that rely on the SDK default will start hitting
  the new canonical host as soon as they upgrade.

### Fixed

- **`config.logoutEndpoint` is now validated up-front** with the same rule
  applied to `redirectUri` / `baseUrl` (https-only, except http on localhost).
  Without this, an attacker who could influence config (or a typo) could
  point `globalLogout()`'s redirect at any URL — including
  `javascript:`-style payloads — turning sign-out into an open-redirect.
  `createAuthClient` now throws `INVALID_CONFIG` for malformed, http-non-
  localhost, or non-URL `logoutEndpoint` values.
- **`onAuthStateChanged` listeners are isolated from each other.** A listener
  that threw used to abort `notify()` mid-fan-out, skipping every subsequent
  subscriber and the cross-tab `BroadcastChannel.postMessage` call. One buggy
  React component could silently freeze the rest of the app's auth state.
  Each listener now runs inside a try/catch; throws are reported via
  `console.error` and the rest of the fan-out continues.
- **`startGoogleLogin` now emits a CSRF state parameter** alongside the
  existing nonce, persisted to `sessionStorage` under
  `nuria:google:state`. `parseGoogleHashCallback` validates it against the
  hash on return. Validation is deliberately **soft** — only rejects when
  both the URL hash and `sessionStorage` carry a state value AND they
  disagree. If either side is missing the check is skipped. Two real-world
  scenarios drove the soft mode:
  - **Mid-flight upgrades.** A user starts login on an older build (no
    state stored) and lands on the callback after a deploy of the new SDK.
    Strict validation would silently fail every login in transit.
  - **Storage-wipe.** Privacy-mode browsers, extension cleanups, and
    Strict-Mode-style double parses can drop `state` from `sessionStorage`
    while leaving the URL fragment intact. Strict mode would reject the
    second pass; soft mode accepts because storage is empty on that side.
  Defense-in-depth is preserved: the kernel still verifies the id_token's
  signature/audience server-side via Google's JWKS, which is the actual
  security boundary. The state check is purely client-side hardening, on
  par with what `startAwsLogin` already does.
- **React `AuthProvider` no longer triggers re-render storms.** The context
  `value` is now memoized with `useMemo`, and `login` / `logout` /
  `globalLogout` are wrapped in `useCallback`. Consumer effects that depend on
  these callbacks no longer re-run on every render — this was the root cause
  of the "infinite loop on login problem" report when paired with a
  non-navigating `onRedirect` callback.
- **React `useAuth().login(...)` accepts `StartLoginOptions`.** The wrapper
  silently dropped `loginHint`, `scopes`, and `extraParams`; it now forwards
  them to `auth.startLogin`.
- **Angular `createAngularAuthFacade(...)` `login(...)` accepts
  `StartLoginOptions`** for parity with the React facade.
- **`useAuthSession` (React + Vue) clears `error`** on a successful hydrate so
  a stale error doesn't survive a recovery refresh.
- **`getAccessToken()` notifies subscribers** when it clears the session
  because of a refresh failure (or because refresh is disabled and the token
  expired). Other components and the cross-tab `BroadcastChannel` now stay in
  sync. Previously only the 401 path notified, via the auto-logout interceptor.
- **Removed the global 401 → auto-logout transport interceptor.** It was
  redundant for refresh failures (already handled inside `getAccessToken()`)
  and harmful for every other authenticated endpoint the SDK calls. With it
  in place, `auth.changePassword({ oldPassword: '<wrong>', ... })` would log
  the user out of their active session because the kernel maps
  `InvalidCredentials` to 401 — the user only typed the old password wrong,
  but the SDK responded by wiping the session. Same problem with a transient
  `getUserinfo`/`checkSession` 401: the next `getAccessToken()` would silently
  refresh and recover, but the interceptor pre-empted that by logging out.
  The refresh-failure path inside `getAccessToken()` still handles its own
  cleanup; callers handle 401s on app-level requests.
- **`handleRedirectCallback` clears PKCE artifacts on early-throw paths.**
  When the OAuth provider returned an error (`?error=access_denied`), or the
  callback was missing `code`/`state`, or the state failed validation, the
  method threw without touching `nuria:oauth:state` /
  `nuria:oauth:code_verifier` / `nuria:oauth:nonce`. Storage stayed primed
  with stale PKCE state until the next `startLogin()` overwrote it. The
  cleanup now runs on every error path; only `exchangeCode` was correctly
  cleaning up before.

### Tests

- 34 new unit tests covering AWS SSO helpers, `loginWithAws`, the
  `getLoginMethods` resolver and CSV serialization on `startLogin`,
  `logoutEndpoint` validation, listener isolation in `notify`, the Google
  state CSRF parameter, the 401-with-no-session guard, the React `login`
  option pass-through, and the React stable-reference invariant for
  `useAuth()` callbacks.

---

## [2.0.4] - 2026-04-23

### Added

- `extractAvatarUrl(...sources)` — extracts the user avatar URL from JWT claims or verify-context objects. Accepts the field variants `avatar_url`, `avatarUrl`, `picture`, and `photo`. Returns an empty string when absent. Exported from the main entrypoint.
- `extractDisplayName(...sources)` — extracts the user's display name from JWT claims or verify-context objects. Falls back across `subject_name`, `subjectName`, `given_name`, `name`, and finally the local part of the email. Exported from the main entrypoint.
- `getInitials(name, max=2)` — pure helper that returns up to `max` uppercase initials for a name (`"Lucas Passos"` → `"LP"`, `"Lucas"` → `"L"`). Useful as an avatar fallback when the remote image fails to load.

### Tests

- 21 new unit tests covering the new claim extractors and `getInitials` edge cases.

### Maintenance

- Bumped transitive dev dependencies flagged by `pnpm audit`:
  `defu >= 6.1.5` (prototype pollution), `vite >= 7.3.2` (fs.deny bypass +
  path traversal + ws arbitrary read), `unhead >= 2.1.13`
  (hasDangerousProtocol bypass), `next >= 16.2.3` (Server Components DoS).
  All transitive via dev-only chains; runtime package unaffected.
- Fixed a lint error in `extractDisplayName` (prettier wrap).

---

## [2.0.1] - 2026-04-02

### Changed

- Production package build is now minified for all public runtime entrypoints.
- Added packaging verification in CI to assert published entrypoints are emitted, minified, and packed without `src/`, `tests/`, or coverage artifacts.
- Aligned repository package metadata for the `2.x` line by updating the npm lockfile version from the stale `1.2.1` value.

---

## [2.0.0] - 2026-04-01

### Breaking Changes

- **`logout()` no longer accepts options or calls the server.** It now only clears the local session (storage + in-memory state) and notifies `onAuthStateChanged` listeners. No network call is made. No redirect happens.
- **`globalLogout(options?)` is the new method for full sign-out.** It calls `logout()` first, then calls the `logoutEndpoint` (if configured) and redirects. `returnTo` validation rules are unchanged (https-only, localhost exception).

  Migration guide:

  ```ts
  // Before (v1.x)
  await auth.logout({ returnTo: 'https://app.example.com' }); // called server + redirect

  // After (v2.0.0)
  await auth.logout();                                          // local only
  await auth.globalLogout({ returnTo: 'https://app.example.com' }); // server + redirect
  ```

### Added

- `globalLogout(options?: { returnTo?: string }): Promise<void>` — clears the local session and calls the configured `logoutEndpoint`, then redirects. Accepts the same `returnTo` validation as the old `logout()`.
- `extractRoles(...sources)` — extracts role strings from JWT claims or verify-context objects; handles comma-separated strings, arrays, and MS WS-Federation schema variants. Exported from the main entrypoint.
- `extractCompanyOrigin(...sources)` — extracts the company origin ID string from JWT claims or verify-context objects. Returns `string` (empty string when absent). Exported from the main entrypoint.
- `buildOAuthAuthorizeUrl(params)` — builds a `/v2/oauth/authorize` URL with a `session_token` parameter for IdP-side redirect flows. Exported from the main entrypoint.
- Google OAuth utilities exported from the main entrypoint:
  - `startGoogleLogin(options)` — generates a nonce, persists it to `sessionStorage`, and redirects to Google's OAuth endpoint.
  - `parseGoogleHashCallback(hash)` — extracts `id_token` from a URL hash fragment and stores it as `pendingIdToken` in `sessionStorage`.
  - `consumePendingGoogleIdToken()` — reads and removes the pending Google ID token from `sessionStorage`.
  - `GOOGLE_STORAGE_KEYS` — constant storage key names used by the Google utilities.

### Deprecated

- **`loginWithPassword()`** — use `startLoginCodeChallenge()` + `verifyLoginCode()` (or their aliases `loginWithCodeSent()` / `completeLoginWithCode()`) instead. The method remains functional but is marked `@deprecated` and will be removed in a future major version.

### Changed

- Angular facade (`createAngularAuthFacade`): `logout()` delegates to local-only `auth.logout()`; new `globalLogout(options?)` delegates to `auth.globalLogout(options)`.
- React facade (`AuthProvider` / `useAuth`): same split — `logout()` is local only; `globalLogout(options?)` calls the server.

---

## [1.2.1] - 2026-04-01

### Fixed

- Package publishing no longer includes `.map` source map files in the npm tarball.

### Changed

- Patch release created to replace the broken `1.2.0` package contents. npm does not allow republishing an existing version, so this fix ships as `1.2.1`.

---

## [1.2.0] - 2026-04-01

### Added

- `checkSession()` — validates the current session against the server via `userinfoEndpoint`. Clears the local session and notifies `onAuthStateChanged` listeners if the server rejects the token. Falls back to `isAuthenticated()` when `userinfoEndpoint` is not configured. Useful for detecting server-side revocation or deactivated users without waiting for a 401 on a regular API call.

### Fixed

- **Nonce validation bypass**: when `storedNonce` was present but neither the access token nor the ID token contained a nonce claim, the validation was silently skipped. It now throws `TOKEN_EXCHANGE_FAILED` if the nonce is missing from the server response, preventing potential token replay attacks.

---

## [1.1.1] - 2026-03-18

### Security

- **PKCE modulo bias eliminated** — `randomString()` now uses rejection sampling (threshold = `256 − 256 % 66 = 204`) so all 66 characters in the alphabet are selected with equal probability. The previous modulo approach produced a measurable, though low-impact, statistical bias.
- **Timing-safe state validation** — `handleRedirectCallback()` and `exchangeCode()` now compare OAuth `state` and `nonce` values with `timingSafeEqual()`, a constant-time XOR comparison, preventing timing side-channel attacks.
- **Concurrent refresh deduplicated** — simultaneous `getAccessToken()` calls when the token is expired now share a single in-flight refresh request via `refreshPromise`. Previously, two concurrent callers could both trigger independent refresh requests, leading to a race condition.

## [1.1.0] - 2026-03-18

### Added

- `init()` — hydrates session from storage and notifies listeners; use with `APP_INITIALIZER` / `provideAppInitializer` to avoid re-login on page reload
- `getClaims()` — decodes the JWT access token payload via native `atob()`, no external dependency; returns `TokenClaims | null`
- `hasRole(role)` — checks the `roles` claim; supports comma-separated string and array
- `hasGroup(group)` — checks the `groups` claim; supports comma-separated string and array
- `TokenClaims` interface: standard OIDC claims + `roles`, `groups`, `auth_provider`, index signature
- `TokenSet.authProvider` — extracted from `auth_provider` or `authProvider` in the token response
- `Session.provider` — persisted from `tokens.authProvider`; preserved across silent refresh
- `userinfoEndpoint` now has a default (`${baseUrl}/v2/oauth/userinfo`); no longer throws when omitted
- Cross-tab sync via `BroadcastChannel('nuria:auth:sync')` — login/logout in one tab automatically updates all other open tabs; `init()` does not broadcast (local hydration only)
- Angular entrypoint: `createBearerInterceptor(auth)` — returns an `HttpInterceptorFn` that attaches `Authorization: Bearer <token>` and triggers silent refresh if needed
- `@angular/common >= 16` added as optional peer dependency (required for `HttpInterceptorFn` types)
- CI: pnpm upgraded from v9 to v10 to match local development environment

### Fixed

- `isAuthenticated()` now returns `true` when the access token is expired but `enableRefreshToken: true`, because `getAccessToken()` will silently renew it. Previously it returned `false`, causing guards to redirect to login unnecessarily.

### Changed

- `ResolvedAuthConfig.userinfoEndpoint` is now `string` (required) — always resolved with a default, no longer `string | undefined`

## [1.0.7] - 2026-03-18

### Added

- `resetPassword({ email })` — calls `POST /v2/password/reset`; does not require authentication
- `recoverPassword({ token, newPassword })` — calls `POST /v2/password/recover` with the reset token as `Authorization: Bearer`
- `changePassword({ oldPassword, newPassword })` — calls `PATCH /v2/me/password`; requires an active session
- Unit tests for `resetPassword`, `recoverPassword`, and `changePassword` in `create-client.spec.ts`
- Updated React and Angular test mocks to include the new password management methods

### Fixed

- `doRefresh()` no longer throws when `refreshToken` is absent from the session; it omits the `refresh_token` parameter from the body so that cookie-based (HttpOnly) refresh flows continue to work
- `getAccessToken()` now proactively refreshes 30 seconds before expiry instead of after
- `getAccessToken()` catches refresh errors, clears the stale session, and returns `null` instead of propagating the error to the caller

## [1.0.6] - 2026-03-10

### Changed

- Updated `pnpm-lock.yaml` to include complete dependency trees for framework peer deps (`@angular/core`, `next`, `nuxt`)

## [1.0.5] - 2026-03-10

### Fixed

- Wrapped global `fetch` in an arrow function inside `FetchAuthTransport` to prevent "Illegal invocation" errors in environments where `fetch` is detached from the global context

### Changed

- Updated installation instructions to use `--legacy-peer-deps` for environments where peer dep resolution requires it
- Declared `@angular/core`, `next`, and `nuxt` as optional peer dependencies

## [1.0.4] - 2026-03-06

### Security

- Hardened `logout({ returnTo })` validation:
  - Allows `https://` URLs by default.
  - Allows `http://` only for local development hosts (`localhost`, `127.0.0.1`, `[::1]`).
  - Rejects URLs containing embedded credentials.
- `isAuthenticated()` now considers token expiry (`expiresAt`) when present.
- Browser cookie storage now safely encodes/decodes values and escapes cookie key matching.

### Fixed

- OAuth callback flow now removes stored `state` only after successful token exchange, improving retry behavior on transient exchange failures.
- Added regression tests for:
  - expired session auth-state behavior,
  - `returnTo` protocol/host restrictions,
  - callback failure retry safety,
  - cookie special-character value handling.

## [1.0.3] - 2026-03-05

### Fixed

- Type-level and test compatibility after `AuthClient` expansion:
  - Updated React/Angular test mocks to include new auth methods.
  - Added Node test typing support (`@types/node`, tsconfig `types`) for e2e tests.
  - Fixed React provider test typing for required `children`.
- Build/test reliability updates for expanded test matrix.

## [1.0.2] - 2026-03-05

### Added

- New login methods in `AuthClient`:
  - `startLoginCodeChallenge(options)`
  - `verifyLoginCode(options)`
  - `loginWithCodeSent(options)` (alias)
  - `completeLoginWithCode(options)` (alias)
  - `loginWithGoogle(options)`
  - `loginWithPassword(options)`
- Auth flow matrix/documentation updates for Google, password, and code-sent flows.

### Changed

- Token normalization now accepts backend envelope variants (`Token`, `RefreshToken`, `ExpiresAt`) in addition to OAuth-style fields.

## [1.0.1] - 2026-03-04

### Added

- Framework entrypoints:
  - `@nuria-tech/auth-sdk/react` (`useAuthSession`, `AuthProvider`, `useAuth`)
  - `@nuria-tech/auth-sdk/vue` (`useAuthSession`)
  - `@nuria-tech/auth-sdk/nuxt` (Nuxt cookie adapter helpers)
  - `@nuria-tech/auth-sdk/next` (Next cookie adapter helpers)
  - `@nuria-tech/auth-sdk/angular` (RxJS facade via `createAngularAuthFacade`)
- Initial framework entrypoint tests and examples structure.

### Changed

- Package exports map expanded to include framework-specific bundles/types.

## [1.0.0] - 2026-03-03

### Added

- Initial release of `@nuria-tech/auth-sdk`
- OAuth 2.0 Authorization Code flow with mandatory PKCE (S256)
- `createAuthClient(config)` factory with explicit endpoint configuration
- `startLogin()` — generates PKCE state + code_verifier, redirects to authorization endpoint
- `handleRedirectCallback()` — validates state, exchanges code for tokens, clears PKCE storage
- `getAccessToken()` — returns current token; auto-refreshes on expiry when `enableRefreshToken: true`
- `getUserinfo()` — fetches user profile from configured `userinfoEndpoint`
- `logout()` — clears session; redirects to `logoutEndpoint` if configured; validates `returnTo`
- `isAuthenticated()` and `onAuthStateChanged()` for reactive auth state
- Browser cookie storage adapter (`createBrowserCookieStorage`)
- Web storage adapter for `sessionStorage` / `localStorage` (`WebStorageAdapter`)
- Server-side cookie storage adapter with async callbacks (`CookieStorageAdapter`)
- In-memory storage adapter (`MemoryStorageAdapter`) — secure default
- Fetch-based HTTP transport with retry logic, timeouts, and interceptor support (`FetchAuthTransport`)
- ESM + CJS dual build output with TypeScript declarations
- `.gitattributes` enforcing LF line endings across the repository

### Security

- `extraParams` in `startLogin()` cannot override reserved OAuth parameters (`state`, `code_challenge`, `code_challenge_method`, etc.)
- `handleRedirectCallback()` now includes `error_description` from the authorization server in the thrown `AuthError` message
- `hydrateSession()` validates that the stored session contains a string `accessToken` before accepting it; malformed entries are cleared from storage

### Changed

- Package renamed from `@nuria/auth-sdk` to `@nuria-tech/auth-sdk` to match the NPM/GitHub organization scope
- Package published to npm.org (`https://registry.npmjs.org`) with Trusted Publishing (OIDC) - no long-lived tokens
- Minimum Node.js version raised to 20 (Node 18 reached EOL April 2025)
