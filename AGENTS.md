# AGENTS.md — @nuria-tech/auth-sdk

## Purpose
Browser-focused **OAuth 2.1** Authorization Code + PKCE (S256) SDK with
zero dependencies. PKCE mandatory on every flow; no `client_secret`
pathway. Supports React, Vue, Nuxt, Next.js, and Angular via separate
entrypoints. Designed for the Nuria backend (`https://auth.nuria.com.br`).

## Commands

```bash
pnpm build          # Compile to dist/ (ESM + CJS + .d.ts) via tsup
pnpm test           # Run full test suite with coverage (vitest)
pnpm test:watch     # Watch mode
pnpm test:coverage  # Coverage report only (v8, lcov output)
pnpm lint           # ESLint (flat config)
pnpm lint:fix       # Auto-fix lint issues
pnpm format         # Prettier
pnpm typecheck      # tsc --noEmit (type check without build)
```

## Project Structure

```
src/
  index.ts                        # Main exports
  client/
    create-client.ts              # createAuthClient() factory with defaults
    nuria-auth-client.ts          # DefaultAuthClient implementation
    account-client.ts             # DefaultAccountClient — v7 auth.account namespace (/v2/me/*)
  core/
    types.ts                      # All public TypeScript interfaces
    pkce.ts                       # PKCE S256 challenge/verifier
    base64url.ts                  # base64UrlEncode/Decode — shared by WebAuthn + DPoP
    utils.ts                      # STORAGE_KEYS, normalizeTokenSet(), helpers
  errors/auth-error.ts            # AuthError class + AuthErrorCode enum
  storage/
    memory-storage-adapter.ts     # In-memory (default, no persistence)
    web-storage-adapter.ts        # localStorage / sessionStorage
    cookie-storage-adapter.ts     # Cookie-based (for SSR)
    browser-cookie-storage.ts     # Browser cookie helpers
  transport/fetch-transport.ts    # FetchAuthTransport (fetch + retries)
  utils/
    claims.ts                     # extractRoles(), extractScopes(), extractCompanyOrigin(), extractAvatarUrl(), extractDisplayName(), getInitials()
    oauth.ts                      # buildOAuthAuthorizeUrl()
    gis-loader.ts                 # loadGisScript() / GIS_SCRIPT_URL — single page-scoped loader for accounts.google.com/gsi/client; shared by google.ts and google-oauth2.ts so the script tag is fetched once
    google.ts                     # renderGoogleSignInButton(), promptGoogleOneTap(), cancelGooglePrompt(), disableGoogleAutoSelect() — wraps `google.accounts.id` (Sign in with Google / FedCM); validates id_token nonce client-side. Custom-button consumers should use `google-oauth2.ts#createGoogleCodeClient` instead — Google's id namespace explicitly forbids programmatic activation from custom buttons, and the previous overlay workaround (`attachCustomGoogleButton`, removed in 5.0.0) was unreliable under FedCM cooldown / personalized-iframe layout shifts
    google-oauth2.ts              # createGoogleCodeClient() — wraps `google.accounts.oauth2.initCodeClient`; OAuth 2.0 Authorization Code flow with popup (or redirect) UX. Custom buttons are officially supported here (unlike `google.accounts.id`). Returns an auth code via JS callback; consumer forwards to backend for `/token` exchange. SDK validates the `state` round-trip with `timingSafeEqual`
    aws.ts                        # REMOVED in v9 — AWS IAM Identity Center helper was incomplete (no loginWithAwsSsoToken to exchange the id_token with the backend)
    webauthn.ts                   # (v7) createPasskeyCredential()/getPasskeyAssertion() — navigator.credentials glue + support probes; kernel does all WebAuthn verification
    dpop.ts                       # (v7) DpopSigner, createDpopSigner/persist/load — RFC 9449 proofs (ES256, RFC 7638 jkt); IndexedDB-persisted non-extractable key
    step-up.ts                    # (v7) ACR/AMR constants + deriveAcr/satisfiesAcr/satisfiesMaxAge/readAssurance — mirrors kernel StepUpPolicy
  react/                          # useAuthSession, AuthProvider, useAuth
  vue/                            # useAuthSession (Vue 3 composable)
  nuxt/                           # createNuxtAuthClient(), createNuxtCookieStorageAdapter()
  next/                           # createNextAuthClient(), createNextCookieStorageAdapter()
  angular/                        # createAngularAuthFacade() — RxJS facade; createBearerInterceptor() — HttpInterceptorFn
tests/                            # Vitest test suite (*.spec.ts)
```

## Package Entrypoints

| Import | File | Contents |
|--------|------|----------|
| `@nuria-tech/auth-sdk` | `dist/index.js` | `createAuthClient`, storage adapters, transport, errors, types, `extractRoles`, `extractScopes`, `extractCompanyOrigin`, `extractAvatarUrl`, `extractDisplayName`, `getInitials`, `buildOAuthAuthorizeUrl`, Google OAuth helpers |
| `@nuria-tech/auth-sdk/react` | `dist/react.js` | `useAuthSession`, `AuthProvider`, `useAuth` |
| `@nuria-tech/auth-sdk/vue` | `dist/vue.js` | `useAuthSession` |
| `@nuria-tech/auth-sdk/nuxt` | `dist/nuxt.js` | `createNuxtAuthClient`, `createNuxtCookieStorageAdapter` |
| `@nuria-tech/auth-sdk/next` | `dist/next.js` | `createNextAuthClient`, `createNextCookieStorageAdapter` |
| `@nuria-tech/auth-sdk/angular` | `dist/angular.js` | `createAngularAuthFacade`, `createBearerInterceptor` |

## Default Backend Endpoints

| Config | Default |
|--------|---------|
| `baseUrl` | `https://auth.nuria.com.br` |
| `authorizationEndpoint` | `${baseUrl}/v2/oauth/authorize` |
| `tokenEndpoint` | `${baseUrl}/v2/oauth/token` |
| `userinfoEndpoint` | `${baseUrl}/v2/oauth/userinfo` |
| `scope` | `openid profile email` |
| `enableRefreshToken` | `true` |

## OAuth profile

The SDK targets **OAuth 2.1**: PKCE is mandatory for every authorization
code flow. There is no `client_secret` pathway. `code_challenge_method`
is hardcoded to `S256`.

Two non-browser scenarios that the SDK does **not** drive directly but
that the kernel supports — see [Native and headless flows](#native-and-headless-flows-rfc-8252--rfc-8628):

- **Native CLI / desktop:** loopback redirect (RFC 8252). The CLI binds
  to `http://127.0.0.1:<port>/callback` and uses the standard authorize
  + token endpoints. The SDK is browser-only, so a native runtime ships
  this flow itself; the only kernel-side requirement is that the
  client's allow-list contain `http://127.0.0.1/<path>` (any port matches).
- **Headless devices:** RFC 8628 device authorization grant via
  `/v2/oauth/device/*`. The SDK exposes the **verification-page**
  helpers (`lookupDeviceUserCode`, `approveDeviceUserCode`,
  `denyDeviceUserCode`) used by the accounts portal; the polling side
  belongs to the device's own runtime.

**Federated providers do not use the redirect-fragment Implicit grant**
— it is forbidden by OAuth 2.1 (RFC 9700 / Browser-Based Apps BCP). The
v6 SDK supports a single Google flow (the OAuth 2.0 Authorization Code
path); the legacy id_token / FedCM flow and the AWS direct id_token
flow were dropped in v6 (see CHANGELOG).

- **Google (`google.accounts.oauth2.initCodeClient` — auth code)** is the
  OAuth 2.0/2.1 Authorization Code path Google officially supports for
  custom-button SPAs. `createGoogleCodeClient` initializes the GIS code
  client (popup or redirect mode), generates a CSRF-defense `state` token,
  stores it in `sessionStorage`, and returns a `requestCode()` handle the
  consumer wires to its custom button. The popup posts the code back via
  GIS internals; the SDK validates the round-trip `state` with
  `timingSafeEqual` before invoking `onCode`. **The SDK does not exchange
  the code** — Google's `/token` lacks reliable CORS for SPAs and the
  exchange requires the GCP client's `client_secret`. The consumer
  forwards the code to `loginWithGoogleCode`, which calls
  `POST /v2/google/code` — the backend exchanges the code at
  `oauth2.googleapis.com/token` (server holds `client_secret`) and
  converges on the same internal session-issuance path used by every
  other login method, so auto-create + session emission stay in one place.

## Auth Flows

| Method | Backend endpoint | Input |
|--------|-----------------|-------|
| `startLogin()` + `handleRedirectCallback()` | `/v2/oauth/authorize` → `/v2/oauth/token` | PKCE redirect (recommended for consumer SPAs) |
| `loginWithPassword({ email, password })` | `POST /v2/login` | Direct password, portal-only (accounts.nuria.com.br). Throws `FORCE_PASSWORD_RESET` when server requires a password upgrade, `MFA_REQUIRED` (`details.mfa`) when the account has TOTP and the server enforces MFA, `STEP_UP_REQUIRED` (`details.stepUp`) on risk step-up, `PASSKEY_REQUIRED` / `MFA_ENROLLMENT_REQUIRED` (`details.mfaEnrollment`) when the company requires a second factor. |
| `forceResetPassword(newPassword, resetToken)` | `POST /v2/password/force-reset` | Exchanges the scoped reset token (from `FORCE_PASSWORD_RESET` error) for a full session. May throw `MFA_REQUIRED` / `PASSKEY_REQUIRED` / `MFA_ENROLLMENT_REQUIRED` / `STEP_UP_REQUIRED`. |
| `loginWithGoogleCode({ code, redirectUri? })` | `POST /v2/google/code` | Google authorization code (custom button / `google.accounts.oauth2.initCodeClient`); backend does the `/token` exchange |
| `sendMagicLink({ email })` | `POST /v2/login/magic/send` | Sends a magic-link email. |
| `loginWithMagicLink({ token })` | `POST /v2/login/magic/verify` | Exchanges the magic-link token for a session. `credentials: 'include'` so the RT cookie is set. May throw `MFA_REQUIRED` / `PASSKEY_REQUIRED` / `MFA_ENROLLMENT_REQUIRED` / `STEP_UP_REQUIRED`. |
| `startLoginCodeChallenge()` + `verifyLoginCode()` | `/v2/login-code/challenge` → `/v2/2fa/verify-login` | Passwordless OTP. May throw `MFA_REQUIRED` / `PASSKEY_REQUIRED` / `MFA_ENROLLMENT_REQUIRED` / `STEP_UP_REQUIRED` (see v9.7.0 and v9.8.0 notes below); also finishes a `STEP_UP_REQUIRED` challenge. |
| `verifyMfaLogin({ challengeId, code?, recoveryCode? })` *(v9.7.0)* | `POST /v2/login/mfa/verify` | Answers an `MFA_REQUIRED` challenge. Exactly one of `code` (6-digit TOTP) or `recoveryCode` (`xxxx-xxxx-xxxx`, single use). Returns `Session`. |
| `beginMfaEnrollment({ challengeId, emailCode? })` *(v9.8.0)* | `POST /v2/login/mfa/enroll/begin` | Starts the enrollment of an `MFA_ENROLLMENT_REQUIRED` challenge. Returns `{ secret, otpauthUri }`; creates no session. |
| `confirmMfaEnrollment({ challengeId, code })` *(v9.8.0)* | `POST /v2/login/mfa/enroll/confirm` | Activates TOTP with the 6-digit code. Installs the session like `verifyMfaLogin` and returns `{ session, recoveryCodes }`. |
| `resetPassword({ email })` | `POST /v2/password/reset` | Public — sends reset email |
| `recoverPassword({ token, newPassword })` | `POST /v2/password/recover` | Recovery token in `Authorization: Bearer` header |
| `changePassword({ oldPassword, newPassword })` | `PATCH /v2/me/password` | Requires active session |
| `getLoginMethods()` | — (static) | Returns the resolved `loginMethods` config (`{ enabled, comingSoon }` of `'password' \| 'google' \| 'passwordless'`) — value passed to `createAuthClient` merged with `DEFAULT_LOGIN_METHODS` (`enabled: ['password','google','passwordless']`, `comingSoon: []`). Unknown values are dropped; methods in `enabled` are stripped from `comingSoon`. |
| `startLogin()` (extends behaviour) | redirects to authorize endpoint | Also serializes `config.loginMethods.enabled` / `comingSoon` as CSV query params `login_methods_enabled` / `login_methods_coming_soon`. The kernel forwards them on the `/v2/oauth/authorize → accounts/signin` redirect, so the centralized login UI renders the right buttons for the calling app. Pure UI hint — kernel still enforces auth. `extraParams` cannot override these (reserved). |
| `logout()` | — (local only) | Clears storage + notifies listeners; no server call |
| `globalLogout({ returnTo? })` | `logoutEndpoint` (configurable) | Calls `logout()` then redirects to server logout |
| `revokeSession()` | `POST /v2/logout` | Best-effort server revoke of the current refresh token; does **not** clear the local session. Pair with `logout()` for full sign-out without a redirect. Errors are swallowed so callers' local cleanup always proceeds. |
| `revokeAllSessions()` | `POST /v2/logout/global` | Best-effort **SSO-portal** sign-out: Bearer-auth, revokes every refresh token of the authenticated subject (all devices, all OAuth apps). Does NOT clear local session and does NOT affect dev tokens (separate revocation trail keyed by JTI). Use this in accounts.nuria.com.br; per-app integrations stay with `revokeSession`. |
| `loginWithPasskey({ email? })` *(v7)* | `POST /v2/login/passkey/begin\|finish` | Passwordless WebAuthn. Drives `navigator.credentials.get()` between begin/finish; usernameless when `email` omitted. Browser only. |
| `listOidcProviders()` *(v7)* | `GET /v2/login/oidc/providers` | Public list of configured federated OIDC IdPs. |
| `startOidcLogin({ provider, returnUrl? })` *(v7)* | `GET /v2/login/oidc/{provider}/begin` → redirect | SP-initiated; fetches the authorize URL and redirects. Kernel does the code exchange on its callback. |
| `handleOidcCallback(callbackUrl?)` *(v7, updated v9)* | `POST /v2/login/oidc/redeem` | Reads `?oidc_code=` from the callback URL, POSTs it to the kernel, receives the access token in the JSON body. Refresh token is in the `__Host` cookie set on the preceding kernel `/callback` redirect. The old implicit-flow `#access_token=` pattern was removed in v9 (OAuth 2.1 §2.1.2). |
| `stepUp({ acr?, maxAgeSeconds?, scopes? })` *(v7)* | redirects to authorize endpoint | Forces re-auth with `acr_values` + `max_age` + `prompt=login`. Pair with `satisfiesStepUp()` / `getAssurance()` (RFC 8176; mirrors kernel `StepUpPolicy`). |

### v9 additions

- **Magic-link login:** `sendMagicLink({ email })` → `POST /v2/login/magic/send`;
  `loginWithMagicLink({ token })` → `POST /v2/login/magic/verify`.
- **`auth.account` new methods:** `updateProfile` (`PATCH /v2/me`),
  `sendEmailVerification` (`POST /v2/me/email/verify/send`),
  `confirmEmailVerification(token)` (`POST /v2/email/verify/confirm`, no session),
  `sendPhoneVerification` (`POST /v2/me/phone/verify/send` → `PhoneVerificationChallenge`),
  `confirmPhoneVerification({ challengeId, code })` (`POST /v2/me/phone/verify/confirm`).
- **`forceResetPassword(newPassword, resetToken)`** — `POST /v2/password/force-reset`.
  Called when `loginWithPassword` throws `FORCE_PASSWORD_RESET`.
- **MFA login (v9.7.0):** when the server enforces MFA and the account has
  TOTP, `loginWithPassword`, `loginWithMagicLink`, `verifyLoginCode` and `forceResetPassword`
  do not return a `Session`. They throw `AuthError` with `code === AuthErrorCode.MFA_REQUIRED`
  and `error.details.mfa` (`MfaChallenge`, same shape as `TwoFactorChallenge`: `challengeId`,
  `channel: 'totp'`, `destinationMasked`, `expiresAt`, `purpose`). `error.details.body` has the
  raw response. Finish with `verifyMfaLogin({ challengeId, code?, recoveryCode? })`
  (`POST /v2/login/mfa/verify`): pass exactly one of `code` (6-digit TOTP) or `recoveryCode`
  (`xxxx-xxxx-xxxx`, single use). The challenge is short-lived and the number of attempts is limited.
  New exported types: `MfaChallenge`, `VerifyMfaLoginOptions`.
- **Risk step-up (v9.7.0):** when the server's risk step-up policy is on, the same four calls throw
  `AuthErrorCode.STEP_UP_REQUIRED` with `error.details.stepUp` (an e-mail code challenge),
  finished with `verifyLoginCode`.
- Both behaviors appear only when the server enables them. Against a server without them nothing changes.
- **Required second factor (v9.8.0):** when the user's company requires a second factor and the user
  has no TOTP, the same four calls throw `PASSKEY_REQUIRED` (no challenge, use `loginWithPasskey`) or
  `MFA_ENROLLMENT_REQUIRED` with `error.details.mfaEnrollment` (`TwoFactorChallenge` plus
  `emailCodeRequired`). `throwIfChallengeRequired` tests `passkeyRequired` before `mfaRequired`, because
  the server sends both `true` without an `mfa` object. A missing challenge fails with
  `TOKEN_EXCHANGE_FAILED`. `secret`, `otpauthUri` and `recoveryCodes` never go to storage, logs or error
  messages; `recoveryCodes` is `[]` if the server sent none, since the session is already valid.
  New exported types: `MfaEnrollmentChallenge`, `BeginMfaEnrollmentOptions`,
  `ConfirmMfaEnrollmentOptions`, `MfaEnrollmentResult`.

### v7 surface notes

- **`auth.account`** — self-service management over `/v2/me/*`: profile, email/phone
  verification, TOTP, passkeys (`enrollPasskey`/`listPasskeys`/`deletePasskey`),
  consents, devices, federated identities, LGPD export/erase. Bearer-auth via the
  shared `getAccessToken`.
- **`auth.account` TOTP and passkey signatures (v9.7.0):**
  - `getTwoFactorStatus()` returns `{ totpEnabled, backupCodesRemaining: number | null }`.
  - `enrollTotp({ code? })` and `regenerateRecoveryCodes({ code? })` accept the current
    TOTP code. The server may require the current TOTP code.
  - `disableTotp({ code })` sends the code in the body (the server always required it).
  - `getRecoveryCodes({ code })` calls `POST /v2/me/2fa/totp/recovery-codes/view`
    (it used to call a route that does not exist).
  - `PasskeyInfo` gains `backupEligible` and `backupState` (`boolean | null`, `null` = unknown).
    A passkey with `backupEligible === false` or `backupState === false` is bound to one
    device: warn the user in the UI.
  - Passkey login is unchanged in the API. The server may require user verification (UV)
    for passkey sign-in and limits how many passkeys an account can have
    (`invalid_operation` when the limit is reached).
- **DPoP (RFC 9449)** — opt in with `createAuthClient({ dpop: createDpopSigner() })`.
  Token requests attach a binding proof (kernel stamps `cnf.jkt`); resource +
  account requests switch from `Authorization: Bearer` to `DPoP <token>` plus a
  fresh `ath`-bound proof header. The `buildAuthHeaders` choke point in
  `DefaultAuthClient` (injected into `DefaultAccountClient`) is the single place
  the scheme is decided. Unset = plain Bearer, byte-for-byte v6 behavior.
- **base64url** — `base64UrlEncode`/`base64UrlDecode` in `core/base64url.ts` is
  the shared choke point for WebAuthn + DPoP binary↔string conversions.

The challenge body carries only `email`, `channel`, and `purpose` — no
client-supplied `destination`. The kernel always resolves the OTP
destination from the stored user email/cellphone based on `channel`,
since honoring a client value would let an attacker who knows only an
email divert the OTP to themselves.

## Storage Keys (transient OAuth state only — NEVER tokens)

> **v8:** tokens are never persisted. The access token is in memory only; the
> refresh token is only in the HttpOnly `__Host-nuria_rt` cookie. The
> `StorageAdapter` holds only the short-lived, non-credential artifacts below.
> Default adapter is `sessionStorage` (browser) / `MemoryStorageAdapter` (SSR).

| Key | Content |
|-----|---------|
| `nuria:auth:has_session` | Non-sensitive marker: "this browser has an active session." Set on login (`createSession`), cleared on logout / permanent-refresh-failure. On load, `init()`/`getAccessToken()` read it to decide whether to attempt a cookie-based silent refresh. NOT a credential. |
| `nuria:oauth:state` | PKCE state string (cleared after callback, always via `finally`) |
| `nuria:oauth:code_verifier` | PKCE verifier (cleared after callback, always via `finally`) |
| `nuria:oauth:nonce` | OIDC nonce string (cleared after callback, always via `finally`) |
| `nuria:google:nonce` | GIS nonce (cleared once the credential callback validates it; `disableGoogleAutoSelect()` also clears it) |
| `nuria:google-oauth2:state` | OAuth 2.0 code-flow CSRF state (cleared after `createGoogleCodeClient`'s callback validates the round-trip) |
| `nuria:auth:force_relogin_next` | One-shot marker armed by `logout()` (default) and consumed by the next `startLogin()` to inject `prompt=login`. Cleared on consumption *after* the redirect dispatch succeeds — if `onRedirect` throws, the marker remains armed for the user's retry. Cleared explicitly by `logout({ keepSso: true })`. |

## Architecture Rules

- **PKCE is mandatory** — cannot be disabled; `randomString()` uses rejection sampling to eliminate modulo bias (threshold = `256 - 256 % 66 = 204`)
- **All endpoints and `redirectUri` must use `https://`** — `http://` is only accepted for `localhost`, `127.0.0.1`, and `[::1]` (enforced in `createAuthClient`)
- **Nonce is always generated** in `startLogin()` and included in the authorization request; validated (timing-safe) against the `nonce` claim in the returned token when the server includes it
- **PKCE artifacts** (`state`, `nonce`, `codeVerifier`) are always cleaned from storage via `finally` — even when token exchange fails, nonce validation fails, or a network error occurs
- **Tokens are never persisted (v8).** Access token in memory only; refresh token only in the HttpOnly `__Host-nuria_rt` cookie. `createSession` strips `refreshToken`; `doRefresh`/`exchangeCode`/login flows use `credentials: 'include'` so the cookie flows. The only thing written to storage about a session is the non-sensitive `nuria:auth:has_session` marker.
- `init()` must be called once at app startup (e.g. `provideAppInitializer`) before routing. v8: it does NOT hydrate tokens — if the `has_session` marker is set it bootstraps the in-memory access token via a cookie refresh; otherwise it stays anonymous with no network call.
- `isAuthenticated()` returns `true` when token is expired but `enableRefreshToken: true` — callers should use `getAccessToken()` to get an always-valid token
- `getClaims()` decodes the JWT payload client-side for UI convenience only — **JWT signature is NOT verified**; never use these claims for server-side authorization decisions
- `getActor()` returns the RFC 8693 §4.1 `act` claim as `ActorClaim` (`{ sub, name?, email? }`) when the session is impersonated (support flow), else `null`. Defensive parser mirrors the kernel's `ParseActor`: missing/non-object/`sub`-less payloads collapse to `null` so the call is always safe. Inert today — no producer stamps `act` yet, but the wiring is in so the impersonation rollout is purely additive.
- `isImpersonating()` — returns `true` when the current in-memory session token carries an `act` claim (i.e. was minted via the support impersonation flow). Safe to call when unauthenticated (returns `false`). Portals use this to render the operator-identity banner without parsing the JWT directly. Guards against claim-confusion attacks: only treats `act` as meaningful when `sub` differs from `act.sub`; if they match (self-delegation) returns `false`.
- `AuthConfig.onSessionInvalidated` — optional callback fired **after** a permanent server-side refresh rejection (`invalid_grant`, revoked token, DPoP mismatch). Fires after the in-memory session is cleared and `onAuthStateChanged(null)` is sent so the portal can surface a "sua sessão expirou" toast. Not called for network errors or 5xx (those are retried) — only for definitive server rejections that make the refresh token permanently unusable.
- `hasRole()`/`hasGroup()` support both comma-separated string and array claims
- `getAccessToken()` triggers proactive refresh **30s before expiry** when `enableRefreshToken: true`; refresh requests have a 10s timeout
- If `enableRefreshToken: false` and the token is **actually expired** (`expiresAt <= now`), `getAccessToken()` clears the session and returns `null` — it never returns an expired token
- If refresh fails (e.g. 401 from backend), session is cleared and `null` is returned — no crash
- Concurrent refresh calls are deduplicated via `refreshPromise`
- Cross-tab sync via `BroadcastChannel('nuria:auth:sync')` — fires on login/logout; `init()` does NOT broadcast; incoming messages are shape-validated before being applied
- `logout(options?)` clears local session only — no server call, no redirect. **Default also arms the one-shot `nuria:auth:force_relogin_next` marker** so the next `startLogin()` injects `prompt=login` (OIDC Core §3.1.2.1). Pass `{ keepSso: true }` to skip arming. Apps that ARE the IdP (e.g. accounts.nuria.com.br) opt out — see accounts repo `useLogout`. The marker survives across page reloads only when the storage adapter is persistent (`WebStorageAdapter` / `CookieStorageAdapter`); `MemoryStorageAdapter` loses it on reload.
- `startLogin()` reads the marker but consumes it **only after the redirect dispatches** (`onRedirect` resolved, or `window.location.assign` called). A throw before dispatch leaves the marker armed for retry. Explicit `options.prompt` always wins over the marker; `extraParams.prompt` overrides both.
- **`prompt` precedence:** `extraParams.prompt` > typed `options.prompt` > armed marker (→ `login`) > nothing. The marker is always consumed when read, regardless of which value won (so `startLogin({ prompt: 'none' })` after `logout()` consumes the marker even though `prompt=none` does not actually re-authenticate — explicit developer override).
- `globalLogout({ returnTo })` calls `logout()` (with default options, so it also arms the marker) then calls `logoutEndpoint` and redirects; `returnTo` only accepts `https://` URLs (or `http://localhost`).
- `revokeSession()` POSTs to `/v2/logout` with the current refresh token to revoke it server-side; does NOT touch the local session. Best-effort: 4xx (already revoked) and network errors are swallowed so callers can sequence `revokeSession()` → `logout()` without leaving the user stuck signed-in client-side if the server call fails. Timeout is 5s.
- `revokeAllSessions()` POSTs to `/v2/logout/global` (Bearer in `Authorization` header) to revoke **every** refresh token of the authenticated subject server-side. Same best-effort posture as `revokeSession`; same 5s timeout; same "doesn't touch local session" contract. Use only in the SSO portal — per-app callers want the per-row `revokeSession`. Dev tokens survive: the kernel keeps `DevTokenRevocation` keyed by JTI on a separate trail and `EvaluateAccess` bypasses the session kill-switch when a JWT carries a `jti`.

## Native and headless flows (RFC 8252 + RFC 8628)

Two scenarios the SDK does not directly drive but knows how to integrate
with at the verification surface.

### Loopback redirect — native CLI / desktop (RFC 8252)

The native runtime (Go CLI, Node CLI, Electron, etc.) binds to a
random ephemeral port on `127.0.0.1` and uses that as the OAuth
`redirect_uri`:

```
http://127.0.0.1:<port>/callback
```

It then issues the **standard** `/v2/oauth/authorize` + `/v2/oauth/token`
exchange (PKCE-mandatory, just like the browser SDK does). No special
endpoints are involved — the only adjustment is in redirect-URI matching
on the kernel: when both the registered and requested URIs are loopback
(`127.0.0.1` or `[::1]`, `http`), port comparison is skipped per RFC 8252
§7.3. Path and query are still enforced exactly. `localhost` is **not**
loopback (RFC 8252 §8.3) — the IP literal is mandatory.

To enable the flow on an OAuth client, register one canonical port-less
URI in the management API:

```
POST /v2/management/oauth-clients/<id>/redirect-uris
  { "uri": "http://127.0.0.1/callback" }
```

### Device authorization grant (RFC 8628)

For devices with no local browser (TVs, IoT, SSH terminals, CI). The
device flow is split between two actors:

- **Device side (SDK does NOT cover):** call
  `POST /v2/oauth/device/authorize`, render the user code + verification
  URI, then poll `POST /v2/oauth/token` with
  `grant_type=urn:ietf:params:oauth:grant-type:device_code` until the
  user approves. Implemented in the device's own runtime — out of scope
  for a browser SDK.
- **Verification side (this SDK):** the user lands at
  `https://accounts.nuria.com.br/device?user_code=...`, confirms what
  they're authorizing, and approves with their existing session. The
  SDK exposes three helpers on the auth client:

```ts
auth.lookupDeviceUserCode(userCode)   // GET  /v2/oauth/device?user_code=
auth.approveDeviceUserCode(userCode)  // POST /v2/oauth/device/approve  (Bearer)
auth.denyDeviceUserCode(userCode)     // POST /v2/oauth/device/deny     (Bearer)
```

`lookupDeviceUserCode` returns `{ userCode, clientId, clientName, scope,
expiresAt }` for the confirmation UI. Approve/deny require an active
session — the SDK calls `getAccessToken()` (so silent refresh is in
effect) and throws `AuthError(UNAUTHENTICATED)` if there's no session.
Both endpoints throw on unknown / expired / non-pending codes
(anti-enumeration — collapsed by design).

**See also:** the kernel's `CONTRACT_V2.md` has the full request/response
shape, error codes, and AWS CLI command to provision
`NuriaAuth.OAuthDeviceCode`.

## Adding a New Framework Integration

1. Create `src/[framework]/index.ts`
2. Implement a `StorageAdapter` wrapper if the framework has its own cookie/storage API
3. Add entrypoint to `tsup.config.ts` `entry` object
4. Add to `package.json` `exports` map
5. Write tests in `tests/[framework]-entrypoint.spec.ts`

## Token Response Normalization (`normalizeTokenSet`)

The SDK reads backend responses flexibly:

| Token field | Accepted keys |
|------------|--------------|
| `accessToken` | `access_token`, `accessToken`, `Token`, `token` |
| `refreshToken` | `refresh_token`, `refreshToken`, `RefreshToken` |
| `authProvider` | `auth_provider`, `authProvider` |
| `expiresAt` | computed from `expires_in` (seconds), or `ExpiresAt`/`expiresAt` (Unix ms **or** ISO string) |

`expiresAt` resolution order:
1. If `expires_in` present → `now + expires_in * 1000`
2. Else if `ExpiresAt`/`expiresAt` is a number → use directly
3. Else if it's an ISO string → `new Date(v).getTime()`
4. Else → `undefined` (no expiry tracking)

## Publishing

Uses GitHub OIDC Trusted Publishing — no long-lived npm tokens.
Trigger: `git tag vX.Y.Z && git push --tags`

## Coverage Thresholds

Lines: 70%, Functions: 80%, Branches: 60%, Statements: 70%
