/**
 * RFC 8693 §4.1 actor claim. Identifies the principal that is acting on
 * behalf of the token subject. Present only on delegated-access tokens;
 * `null` on every regular login.
 *
 * **Security note**: This is decoded client-side from the JWT payload
 * without signature verification. Use only for UI rendering.
 */
export interface ActorClaim {
  /** Identifier of the acting principal. */
  sub: string;
  name?: string;
  email?: string;
}

export interface TokenClaims {
  // ── RFC 7519 standard claims ───────────────────────────────────────
  /** Subject identifier (RFC 7519 §4.1.2). */
  sub?: string;
  /** Issuer (RFC 7519 §4.1.1). */
  iss?: string;
  /** Audience (RFC 7519 §4.1.3). */
  aud?: string | string[];
  /** Expiration time, epoch seconds (RFC 7519 §4.1.4). */
  exp?: number;
  /** Issued at, epoch seconds (RFC 7519 §4.1.6). */
  iat?: number;
  /** Not before, epoch seconds (RFC 7519 §4.1.5). */
  nbf?: number;
  /** JWT id (RFC 7519 §4.1.7). */
  jti?: string;
  // ── OIDC ──────────────────────────────────────────────────────────
  nonce?: string;
  email?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
  phone_number?: string;
  // ── Nuria-specific ────────────────────────────────────────────────
  /** `user` | `application` — distinguishes session subjects from machine principals. */
  subject_type?: string;
  /** Same value as `sub` / `sid`, kept for callers that key by the kernel's GUID. */
  subject_guid?: string;
  /** Phone number stamped at issue time (or `"NA"` when none). */
  subject_phone?: string;
  /**
   * Numeric origin company id (e.g. `180` for Nuria itself). Stringified
   * because the JWT carries it as a string claim.
   */
  company_origin?: string | number;
  /**
   * Nuria-issued access tokens emit `avatar_url` (snake_case) only when a
   * real avatar is available — Google login. Omitted for password / magic-link
   * logins so consumers can fall back to initials. Standard OIDC `picture`
   * is also accepted by the bundled claim helpers.
   */
  avatar_url?: string;
  /**
   * Space-separated OAuth scopes (RFC 6749 §3.3). Distinct from {@link roles}
   * — read it via {@link extractScopes} when you need capabilities like
   * `profile:write`, `myconnect:read`, `nuria:developer`.
   */
  scope?: string;
  /** Roles list, when present. The kernel keeps roles in DDB and exposes them via /v2/verify; first-party tokens don't carry them. */
  roles?: string | string[];
  /** Groups list, when present. Same shape/source as {@link roles}. */
  groups?: string | string[];
  auth_provider?: string;
  /**
   * OIDC Authentication Context Class Reference (RFC 8176 / step-up). Nuria
   * emits `urn:nuria:acr:1` (single-factor) or `urn:nuria:acr:2`
   * (multi-factor). Absent on refresh/app-minted tokens.
   */
  acr?: string;
  /**
   * OIDC Authentication Method References (RFC 8176): the methods used this
   * session, e.g. `["pwd","otp"]` or `["hwk","mfa"]`. String or array form.
   */
  amr?: string | string[];
  /** Epoch seconds of the original authentication event (OIDC `auth_time`). */
  auth_time?: number;
  /**
   * RFC 8693 §4.1 actor claim — present on delegated-access tokens.
   * See {@link ActorClaim}.
   */
  act?: ActorClaim;
  [key: string]: unknown;
}

export interface TokenSet {
  accessToken: string;
  tokenType?: string;
  expiresIn?: number;
  refreshToken?: string;
  idToken?: string;
  scope?: string;
  expiresAt?: number;
  authProvider?: string;
}

export interface Session {
  tokens: TokenSet;
  createdAt: number;
  provider?: string;
}

export interface StartLoginOptions {
  loginHint?: string;
  scopes?: string[];
  /**
   * OIDC `prompt` parameter (Core 1.0 §3.1.2.1). Set to `login` or
   * `select_account` to force the IdP to render its login UI even when an
   * SSO session is still valid — typically what an app wants right after
   * its own logout, so the user is not silently re-authenticated.
   * `none` requests no UI (returns `login_required` if no session).
   * `consent` re-shows the consent screen.
   *
   * If omitted AND a previous `logout()` ran with default options, the
   * SDK injects `prompt=login` automatically (one-shot, then cleared).
   */
  prompt?: 'none' | 'login' | 'consent' | 'select_account';
  extraParams?: Record<string, string>;
}

export interface LogoutOptions {
  /**
   * Preserve the upstream SSO session for the next `startLogin()`. Default
   * is `false` — i.e. logout *forces re-authentication* on the next sign-in
   * (the SDK persists a one-shot marker that `startLogin()` reads and
   * translates into `prompt=login`).
   *
   * Set to `true` only when the app intentionally wants the silent-SSO
   * behavior, e.g. on background session refresh failures where the user
   * should glide back into the app without retyping credentials.
   */
  keepSso?: boolean;
}

export interface LoginCodeChallengeOptions {
  email: string;
  channel?: 'email' | 'sms';
  purpose?: string;
}

export interface GoogleCodeLoginOptions {
  /** Authorization code obtido pelo `createGoogleCodeClient` no frontend. */
  code: string;
  /** Redirect URI passada pra `initCodeClient`. Deixe ausente para fluxo
   *  popup — o backend usa o sentinel `"postmessage"` do GIS. Passe a URL
   *  exata só pra fluxo redirect com URI cadastrada no GCP. */
  redirectUri?: string;
}

export interface PasswordLoginOptions {
  email: string;
  password: string;
}

/**
 * Login flow identifiers — closed set so consumers (login UIs) can switch on
 * the literal type without coercion.
 */
export type LoginMethod = 'password' | 'google' | 'passwordless';

/**
 * Which login flows a UI should expose. Static config — passed at SDK init,
 * not fetched from the backend. UIs read it via `auth.getLoginMethods()` and
 * gate each button on the result.
 */
export interface LoginMethodsConfig {
  /** Rendered as fully working buttons / forms. */
  enabled: LoginMethod[];
  /** Rendered as disabled buttons with an "Em breve" badge. */
  comingSoon: LoginMethod[];
}

export interface LoginMethodsConfigInput {
  enabled?: LoginMethod[];
  comingSoon?: LoginMethod[];
}

export interface VerifyLoginCodeOptions {
  challengeId: string;
  code: string;
}

export interface TwoFactorChallenge {
  challengeId: string;
  channel: string;
  destinationMasked: string;
  expiresAt: number;
  purpose: string;
}

export type MfaChallenge = TwoFactorChallenge;

export interface VerifyMfaLoginOptions {
  challengeId: string;
  code?: string;
  recoveryCode?: string;
}

export interface MfaEnrollmentChallenge extends TwoFactorChallenge {
  emailCodeRequired: boolean;
}

export interface BeginMfaEnrollmentOptions {
  challengeId: string;
  emailCode?: string;
}

export interface ConfirmMfaEnrollmentOptions {
  challengeId: string;
  code: string;
}

export interface MfaEnrollmentResult {
  session: Session;
  recoveryCodes: string[];
}

export interface StorageAdapter {
  get(key: string): Promise<string | null> | string | null;
  set(key: string, value: string): Promise<void> | void;
  remove(key: string): Promise<void> | void;
}

export interface AuthTransportRequest {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  headers?: Record<string, string>;
  credentials?: RequestCredentials;
  query?: Record<string, string | undefined>;
  body?: unknown;
  timeoutMs?: number;
  retries?: number;
}

export interface AuthTransportResponse<T = unknown> {
  status: number;
  data: T;
  headers: Headers;
}

export interface AuthTransport {
  request<T = unknown>(
    url: string,
    req?: AuthTransportRequest,
  ): Promise<AuthTransportResponse<T>>;
}

export interface TransportInterceptor {
  onRequest?: (
    url: string,
    req: AuthTransportRequest,
  ) => Promise<AuthTransportRequest> | AuthTransportRequest;
  onResponse?: <T>(
    res: AuthTransportResponse<T>,
  ) => Promise<AuthTransportResponse<T>> | AuthTransportResponse<T>;
  onErrorResponse?: (status: number) => Promise<void> | void;
}

export interface AuthConfig {
  clientId: string;
  baseUrl?: string;
  authorizationEndpoint?: string;
  tokenEndpoint?: string;
  redirectUri: string;
  scope?: string;
  logoutEndpoint?: string;
  userinfoEndpoint?: string;
  storage?: StorageAdapter;
  transport?: AuthTransport;
  onRedirect?: (url: string) => void | Promise<void>;
  enableRefreshToken?: boolean;
  silentRefreshIntervalMs?: number;
  /**
   * Which login flows the UI should expose. Defaults to `password + google
   * + passwordless` all enabled, nothing marked "coming soon". Override per
   * app/deploy. Either field can be omitted to fall back to its default.
   */
  loginMethods?: LoginMethodsConfigInput;
  /**
   * Enables DPoP (RFC 9449) sender-constrained access tokens. When set, the
   * SDK attaches a DPoP proof to its token requests — so the kernel binds the
   * issued token to this key via `cnf.jkt` — and presents the bound token on
   * resource requests under the `DPoP` auth scheme with a fresh `ath` proof.
   * Controls DPoP (RFC 9449) sender-constrained tokens:
   *
   * - `"auto"` *(default in browser environments)* — the client generates and
   *   persists an ES256 key pair in IndexedDB automatically, falling back to an
   *   ephemeral in-memory key when IndexedDB is unavailable.
   * - `false` — DPoP is disabled; tokens are plain Bearer tokens.
   * - `DpopProofSigner` — bring your own signer (custom key storage, HSM, etc.).
   *
   * When `createAuthClient` is called in a non-browser context (SSR / Node.js)
   * the field defaults to `undefined` and DPoP is not enabled.
   */
  dpop?: DpopProofSigner | 'auto' | false;
  /**
   * When `true` (the default in browser environments), `createAuthClient()`
   * automatically calls `init()` so apps don't need to do it manually.
   * `auth.ready` resolves when initialization completes.
   *
   * Set to `false` to opt out and call `auth.init()` yourself — useful when
   * you need to sequence init after some other async setup, or in test
   * environments that need deterministic control over when init fires.
   *
   * Has no effect in SSR / Node.js (`typeof window === 'undefined'`).
   */
  autoInit?: boolean;
  /**
   * Called when the SDK silently invalidates the session due to a permanent
   * server-side rejection (4xx on the refresh endpoint — e.g. `invalid_grant`,
   * revoked token, or a DPoP binding mismatch). Fires AFTER the in-memory
   * session has been cleared and `onAuthStateChanged(null)` has been sent.
   *
   * Use this to show a "sua sessão expirou" toast or log the event for
   * observability, so users understand they were logged out involuntarily —
   * not as a result of an explicit logout action.
   *
   * Not fired on explicit `logout()` calls or when `enableRefreshToken` is
   * disabled and the token naturally expires.
   */
  onSessionInvalidated?: () => void;
  /**
   * When `true` (the default), a permanent session invalidation (see
   * {@link onSessionInvalidated}) automatically calls `startLogin()` right
   * after clearing the session — no app code required.
   *
   * This closes a gap every route-middleware-based auth guard has: guards
   * only re-run on navigation, so a session that dies while the user sits
   * idle on an already-loaded page (background silent-refresh failure) never
   * triggers a redirect — the user is left on a stale page making calls that
   * 401 forever. Since `onSessionInvalidated` only ever fires on a
   * *definitive* rejection (never on a transient network/5xx blip — see its
   * own doc), auto-redirecting here is safe by default.
   *
   * `onSessionInvalidated` (if set) still fires — this flag only adds the
   * redirect alongside it, in this order: session cleared → `onAuthStateChanged(null)`
   * → `onSessionInvalidated()` → (if this flag is true) `startLogin()`.
   *
   * Set to `false` when the app has its own dedicated sign-in route (not an
   * OAuth relying party bouncing through `startLogin()`) and wants full
   * control — e.g. the accounts/IdP portal itself, which redirects to its
   * local `/signin` instead of round-tripping through its own authorize
   * endpoint. Do the redirect yourself inside `onSessionInvalidated` in that
   * case; don't just log it.
   */
  redirectOnSessionInvalidated?: boolean;
  now?: () => number;
}

/**
 * The DPoP capability the auth client depends on — the subset of
 * {@link DpopSigner} it calls. Typed structurally so a custom signer can be
 * supplied without importing the concrete class.
 */
export interface DpopProofSigner {
  createProof(params: {
    htm: string;
    htu: string;
    accessToken?: string;
  }): Promise<string>;
  getThumbprint(): Promise<string>;
}

export interface ResolvedAuthConfig extends AuthConfig {
  baseUrl: string;
  authorizationEndpoint: string;
  tokenEndpoint: string;
  userinfoEndpoint: string;
  silentRefreshIntervalMs: number;
  loginMethods: LoginMethodsConfig;
  /** Always a concrete signer or undefined after resolution — never "auto" | false. */
  dpop?: DpopProofSigner;
  /** Resolved to a definite boolean — true in browser by default, false in SSR. */
  autoInit: boolean;
}

export interface AuthClient {
  /**
   * Resolves when the client has finished initializing (session restored from
   * cookie / cache, or determined to be anonymous). With `autoInit: true`
   * (the default in browser environments) this happens automatically right
   * after `createAuthClient()`. With `autoInit: false` this resolves only
   * after you call `await auth.init()` yourself.
   */
  readonly ready: Promise<void>;
  init(): Promise<void>;
  startLogin(options?: StartLoginOptions): Promise<void>;
  handleRedirectCallback(callbackUrl?: string): Promise<Session>;
  getSession(): Session | null;
  getAccessToken(): Promise<string | null>;
  /**
   * Clears the local session only (storage + in-memory). No server call,
   * no redirect.
   *
   * Default behavior: persists a one-shot marker so the next
   * {@link AuthClient.startLogin} call adds `prompt=login` to the
   * authorize URL — the IdP renders its login UI even if the SSO
   * session is still warm. Pass `{ keepSso: true }` to preserve the
   * silent-SSO path.
   */
  logout(options?: LogoutOptions): Promise<void>;
  /** Clears the local session AND calls the server logout endpoint, then redirects. */
  globalLogout(options?: { returnTo?: string }): Promise<void>;
  /**
   * Best-effort `POST /v2/logout` with the current refresh token to revoke
   * it server-side. Does NOT clear the local session — pair with
   * {@link AuthClient.logout} for a full local + server sign-out without
   * a redirect. Network/4xx errors are swallowed: the caller's local
   * cleanup must still proceed.
   */
  revokeSession(): Promise<void>;
  /**
   * Best-effort `POST /v2/logout/global` (Bearer required) to revoke
   * **every** refresh token belonging to the authenticated subject — not
   * just the one held by this client. Intended for the SSO portal
   * (accounts.nuria.com.br) "Sair" button: signing out at the account
   * center should kill every device, browser tab, and OAuth-integrated
   * app the subject ever logged into. Per-app integrations should keep
   * using {@link AuthClient.revokeSession} for local-only sign-out.
   *
   * Does NOT clear the local session — pair with {@link AuthClient.logout}
   * for full client-side cleanup. Existing 15-min access tokens still
   * drain naturally; dev tokens (`/v2/auth/dev-token`) survive because
   * they live on a separate revocation trail. Network/4xx errors are
   * swallowed for the same reason as `revokeSession`.
   */
  revokeAllSessions(): Promise<void>;
  isAuthenticated(): boolean;
  onAuthStateChanged(handler: (session: Session | null) => void): () => void;
  getClaims(): TokenClaims | null;
  /**
   * Returns the assurance the current session carries — its `acr`, `amr` and
   * `auth_time` — or `null` when there is no session. Client-side convenience
   * for UI gating; the kernel is the authoritative gate.
   */
  getAssurance(): AssuranceLevel | null;
  /**
   * True when the current session already satisfies a step-up requirement:
   * its `acr` is at least `requiredAcr` AND (if `maxAgeSeconds` is given) the
   * authentication is fresh enough. Use it to decide whether a sensitive
   * action can proceed or {@link stepUp} must run first. Mirrors the kernel's
   * `StepUpPolicy`; a session with no assurance only meets "no requirement".
   */
  satisfiesStepUp(requiredAcr?: string, maxAgeSeconds?: number): boolean;
  /**
   * Forces a higher-assurance (or fresher) re-authentication by starting an
   * authorization request with `acr_values` + `max_age` and `prompt=login`.
   * Drives the same redirect as {@link startLogin}; complete it with
   * {@link handleRedirectCallback}.
   */
  stepUp(options?: StepUpOptions): Promise<void>;
  /**
   * Returns the RFC 8693 `act` claim for a delegated-access token, or
   * `null` for regular sessions and malformed payloads. Use only to
   * render informational UI (e.g. an "acting as" banner).
   *
   * **Security note**: decoded client-side without signature verification.
   * Never use the return value for authorization decisions — always
   * validate server-side.
   */
  getActor(): ActorClaim | null;
  /**
   * Returns `true` when the current session token carries an RFC 8693
   * `act` claim (delegated-access token).
   *
   * **Security note**: client-side check only — no signature verification.
   * Must not be used as an authorization gate; use server-side validation
   * for any security-relevant decision.
   */
  isImpersonating(): boolean;
  /**
   * Switches the in-memory session to an impersonation token obtained from
   * the management API (`POST /v2/management/users/{id}/impersonate`).
   * Silent refresh is paused — impersonation tokens are short-lived and have
   * no associated refresh token. Call `stopImpersonation()` to restore the
   * operator's own session.
   */
  startImpersonation(accessToken: string, expiresAt: string | number): void;
  /**
   * Ends impersonation and restores the operator's own session from the
   * HttpOnly refresh cookie. Resumes silent refresh on success.
   */
  stopImpersonation(): Promise<void>;
  hasRole(role: string): boolean;
  hasGroup(group: string): boolean;
  getUserinfo(): Promise<Record<string, unknown>>;
  checkSession(): Promise<boolean>;
  startLoginCodeChallenge(
    options: LoginCodeChallengeOptions,
  ): Promise<TwoFactorChallenge>;
  verifyLoginCode(options: VerifyLoginCodeOptions): Promise<Session>;
  /** Completes a login that threw `AuthErrorCode.MFA_REQUIRED` with a TOTP or recovery code. */
  verifyMfaLogin(options: VerifyMfaLoginOptions): Promise<Session>;
  beginMfaEnrollment(
    options: BeginMfaEnrollmentOptions,
  ): Promise<TotpEnrollment>;
  confirmMfaEnrollment(
    options: ConfirmMfaEnrollmentOptions,
  ): Promise<MfaEnrollmentResult>;
  loginWithGoogleCode(options: GoogleCodeLoginOptions): Promise<Session>;
  /**
   * Direct password login against `/v2/login`. First-class v2 method —
   * intended for the SSO portal (accounts.nuria.com.br) only. Consumer
   * SPAs should always use `startLogin()` (OAuth Authorization Code +
   * PKCE) and let accounts handle the credential collection so the user
   * sees a single sign-in surface across apps.
   */
  loginWithPassword(options: PasswordLoginOptions): Promise<Session>;
  /**
   * Completes a forced password-reset after `loginWithPassword` throws
   * `AuthErrorCode.FORCE_PASSWORD_RESET`. The `resetToken` is the scoped
   * 15-min JWT from `AuthError.details.body.token`; the server upgrades
   * the legacy SHA-256 hash to Argon2id and returns a full session.
   */
  forceResetPassword(newPassword: string, resetToken: string): Promise<Session>;
  /**
   * Passwordless passkey (WebAuthn) login against
   * `/v2/login/passkey/begin|finish`. Drives `navigator.credentials.get()`
   * and, on success, establishes a session exactly like the other login
   * methods. Intended for the SSO portal; consumer SPAs should use
   * `startLogin()`. Requires a browser with WebAuthn support.
   */
  loginWithPasskey(options?: PasskeyLoginOptions): Promise<Session>;
  /**
   * Lists the federated OIDC identity providers the kernel has configured
   * (`GET /v2/login/oidc/providers`). Render one "Sign in with …" button per
   * entry and pass its {@link OidcProvider.key} to {@link startOidcLogin}.
   * Public read — no session required.
   */
  listOidcProviders(): Promise<OidcProvider[]>;
  /**
   * Starts an SP-initiated login against a federated OIDC IdP. Fetches the
   * provider's authorize URL (`/v2/login/oidc/{provider}/begin`) — which the
   * kernel mints with state/nonce/PKCE — and redirects the browser to it.
   * The kernel handles the code exchange on its callback and redirects back
   * to `returnUrl` with the access token in the URL fragment; complete the
   * flow with {@link handleOidcCallback}.
   */
  startOidcLogin(options: OidcLoginOptions): Promise<void>;
  /**
   * Completes an OIDC IdP login by reading the access token the kernel placed
   * in the callback URL fragment (`#access_token=…&expires_at=…`) and
   * establishing a session. The refresh token rides in the `__Host` cookie,
   * so silent refresh works without it being exposed to JS. Returns the new
   * session. Throws {@link AuthErrorCode.CALLBACK_ERROR} when the fragment
   * carries an `error`, or no token is present.
   */
  handleOidcCallback(callbackUrl?: string): Promise<Session>;
  resetPassword(options: { email: string }): Promise<void>;
  recoverPassword(options: {
    token: string;
    newPassword: string;
  }): Promise<void>;
  /**
   * Sends a magic-link sign-in e-mail. Always resolves successfully so the
   * caller cannot enumerate whether the account exists.
   * Maps to `POST /v2/login/magic/send`.
   */
  sendMagicLink(options: { email: string }): Promise<void>;
  /**
   * Completes a magic-link sign-in by submitting the one-time token from the
   * e-mail link. Returns a new session on success.
   * Maps to `POST /v2/login/magic/verify`.
   */
  loginWithMagicLink(options: { token: string }): Promise<Session>;
  changePassword(options: {
    oldPassword: string;
    newPassword: string;
  }): Promise<void>;
  /**
   * Returns the resolved login-methods config for this client (the value
   * passed to `createAuthClient` merged with the SDK defaults). Synchronous
   * — no network call.
   */
  getLoginMethods(): LoginMethodsConfig;
  startSilentRefresh(intervalMs?: number): void;
  stopSilentRefresh(): void;
  /**
   * Looks up a pending RFC 8628 device-flow `user_code` and returns the
   * client metadata the verification UI needs to confirm "you are about
   * to authorize &lt;client&gt;" before approving. Public read — does NOT
   * mutate the device-flow row. Throws on unknown / expired / non-pending
   * codes (collapsed by design — anti-enumeration).
   */
  lookupDeviceUserCode(userCode: string): Promise<DeviceUserCodeLookup>;
  /**
   * Approves the pending device-flow `user_code` with the current user
   * session, binding the caller's subject onto the row. Requires an
   * authenticated session; pairs with the device's polling on
   * `POST /v2/oauth/token` (`grant_type=urn:ietf:params:oauth:grant-type:device_code`),
   * which will then succeed with access + refresh tokens.
   */
  approveDeviceUserCode(userCode: string): Promise<void>;
  /**
   * Marks a pending device-flow `user_code` as denied. Requires an
   * authenticated session (so anonymous abuse can't DOS another user's
   * device flow). Idempotent for already-denied codes.
   */
  denyDeviceUserCode(userCode: string): Promise<void>;
  /**
   * v7 — self-service account management for the signed-in subject: 2FA
   * (TOTP), OAuth consents, known devices, federated-identity links and
   * LGPD data rights. Every method is Bearer-authenticated against the
   * current session. Purely additive: the v6 surface above is unchanged.
   */
  /**
   * Returns true when the session-presence marker (`nuria:auth:has_session`)
   * is set in storage — WITHOUT making any network request. Use this as a
   * lightweight check when `getAccessToken()` returned null to distinguish
   * "genuinely not logged in" from "init failed transiently (cold Lambda,
   * CTRL+SHIFT+R RT rotation race)". When the marker is present and no token
   * is in memory, the user's session may still be recoverable — give it a
   * moment and retry.
   */
  hasSessionMarker(): Promise<boolean>;
  readonly account: AccountClient;
}

/** A consent grant as returned by `GET /v2/me/consents`. */
export interface ConsentInfo {
  clientId: string;
  clientName?: string;
  scopes: string;
  grantedAt: string;
  updatedAt?: string;
}

/** Consent status returned by `GET /v2/oauth/consent/status`. */
export interface ConsentStatusResult {
  granted: boolean;
  missing_scopes: string[];
  granted_scopes: string[];
  client_name: string;
}

/** A known device as returned by `GET /v2/me/devices`. */
export interface DeviceInfo {
  deviceKey: string;
  ipAddress?: string;
  userAgent?: string;
  trusted: boolean;
  firstSeenAt: number;
  lastSeenAt: number;
  clientId?: string | null;
  clientName?: string | null;
  activeSessions?: number;
  canTrust?: boolean;
}

/** A linked federated identity as returned by `GET /v2/me/identities`. */
export interface FederatedIdentityInfo {
  provider: string;
  providerSubject: string;
  email?: string;
  createdAt: string;
  lastLoginAt?: string;
}

export interface TwoFactorStatus {
  totpEnabled: boolean;
  backupCodesRemaining: number | null;
}

/**
 * The assurance a session carries (OIDC `acr`/`amr`/`auth_time`, RFC 8176),
 * distilled from its token claims by {@link AuthClient.getAssurance}.
 */
export interface AssuranceLevel {
  /** `urn:nuria:acr:1` | `urn:nuria:acr:2` | undefined. */
  acr?: string;
  /** Methods used this session (normalized to an array), e.g. `["pwd","otp"]`. */
  amr: string[];
  /** Epoch seconds of the original auth event, when present. */
  authTime?: number;
}

/** Options for {@link AuthClient.stepUp}. */
export interface StepUpOptions {
  /**
   * Required assurance to step up to. Defaults to `urn:nuria:acr:2`
   * (multi-factor). Forwarded to the authorize request as `acr_values`.
   */
  acr?: string;
  /**
   * Maximum acceptable age (seconds) of the authentication. Forwarded as
   * `max_age`, forcing a fresh login when the current session is older.
   */
  maxAgeSeconds?: number;
  /** Scopes to request on the step-up authorization (defaults to config). */
  scopes?: string[];
}

/** A configured federated OIDC IdP as returned by `GET /v2/login/oidc/providers`. */
export interface OidcProvider {
  /** Stable key used in the begin/callback URLs (e.g. `azuread`, `okta`). */
  key: string;
  /** Human-readable label for the "Sign in with …" button. */
  displayName: string;
  /** Provider family (currently always `oidc`). */
  type: string;
  /** Absolute URL of this provider's begin endpoint. */
  beginUrl: string;
}

/** Options for {@link AuthClient.startOidcLogin}. */
export interface OidcLoginOptions {
  /** Provider key from {@link OidcProvider.key}. */
  provider: string;
  /**
   * Absolute URL to return to after the IdP round-trip. The kernel only
   * honors `*.nuria.com.br` destinations; anything else falls back to the
   * accounts portal. The access token arrives in the URL fragment of this
   * destination — read it with {@link AuthClient.handleOidcCallback}.
   */
  returnUrl?: string;
}

/** An active refresh-token session as returned by `GET /v2/me/sessions`. */
export interface SessionInfo {
  sessionId: string;
  /** Source IP captured at login time, when available. */
  ipAddress?: string;
  /** User-Agent captured at login time, when available. */
  userAgent?: string;
  /** OAuth client the session was issued to; null for first-party (Accounts portal) sessions. */
  clientId?: string;
  createdAt: string;
  expiresAt: string;
  lastUsedAt?: string;
}

/** A registered passkey as returned by `GET /v2/me/passkeys`. */
export interface PasskeyInfo {
  credentialId: string;
  name?: string;
  /** Authenticator model id (AAGUID), when the authenticator disclosed one. */
  aaguid?: string;
  createdAt: string;
  lastUsedAt?: string;
  backupEligible?: boolean | null;
  backupState?: boolean | null;
}

/** Options for passwordless passkey login (`AuthClient.loginWithPasskey`). */
export interface PasskeyLoginOptions {
  /**
   * Email to scope the credential lookup to. Omit for a usernameless flow —
   * the authenticator offers any resident credential for the RP and the
   * kernel resolves the subject from the assertion (avoids account
   * enumeration on the begin call).
   */
  email?: string;
}

/**
 * One-time TOTP enrollment material. The plaintext `secret` and `otpauthUri`
 * are returned only at enrollment start (render the QR / manual key) and never
 * again — the server keeps only the encrypted secret.
 */
export interface TotpEnrollment {
  secret: string;
  otpauthUri: string;
}

/**
 * LGPD right-of-access export (`GET /v2/me/data`). Kept loosely typed — it is a
 * snapshot document for the user to download, not an API the SDK introspects.
 */
export interface DataExport {
  format?: string;
  version?: number;
  generatedAt?: string;
  [key: string]: unknown;
}

/**
 * Self-service account management surface (v7). Reached via
 * {@link AuthClient.account}. All calls require a valid session.
 */
export interface AccountClient {
  // ── Two-factor (TOTP) ──────────────────────────────────────────────
  /** Current 2FA status for the signed-in user. */
  getTwoFactorStatus(): Promise<TwoFactorStatus>;
  /** Begins TOTP enrollment; returns the one-time secret + otpauth URI. */
  enrollTotp(options?: { code?: string }): Promise<TotpEnrollment>;
  /** Confirms enrollment with a code from the authenticator app. Returns the initial recovery codes — show once. */
  confirmTotp(
    code: string,
  ): Promise<{ enabled: boolean; recoveryCodes: string[] }>;
  /** Disables TOTP for the account. */
  disableTotp(options: { code: string }): Promise<void>;
  /** Returns the existing TOTP recovery codes, or null if TOTP is not enabled. */
  getRecoveryCodes(options: { code: string }): Promise<string[] | null>;
  /** Regenerates 10 fresh recovery codes, invalidating the previous set. */
  regenerateRecoveryCodes(options?: { code?: string }): Promise<string[]>;

  // ── OAuth consents ─────────────────────────────────────────────────
  /** Lists the apps the user has granted access to. */
  listConsents(): Promise<ConsentInfo[]>;
  /** Revokes a previously granted consent by client id. */
  revokeConsent(clientId: string): Promise<void>;
  /** Checks whether the user has consented to a client for the given scopes. */
  getConsentStatus(
    clientId: string,
    scope: string,
  ): Promise<ConsentStatusResult>;
  /** Records consent for a client+scope set. */
  grantConsent(clientId: string, scope: string): Promise<void>;

  // ── Active sessions ────────────────────────────────────────────────
  /** Lists all active (non-expired, non-revoked) refresh-token sessions for the signed-in user. */
  listSessions(): Promise<SessionInfo[]>;
  /** Revokes a single session by its session ID. */
  revokeSession(sessionId: string): Promise<void>;

  // ── Known devices ──────────────────────────────────────────────────
  listDevices(): Promise<DeviceInfo[]>;
  trustDevice(deviceKey: string): Promise<void>;
  untrustDevice(deviceKey: string): Promise<void>;
  forgetDevice(deviceKey: string): Promise<void>;

  // ── Passkeys (WebAuthn / FIDO2) ────────────────────────────────────
  /** Lists the passkeys registered to the signed-in user. */
  listPasskeys(): Promise<PasskeyInfo[]>;
  /**
   * Registers a new passkey for the signed-in user. Drives
   * `navigator.credentials.create()` between the kernel's begin/finish
   * calls; `name` is an optional friendly label. Requires a browser with
   * WebAuthn support and a valid session.
   */
  enrollPasskey(name?: string): Promise<void>;
  /** Removes a registered passkey by its credential id. */
  deletePasskey(credentialId: string): Promise<void>;
  /** Renames a registered passkey by its credential id. */
  renamePasskey(credentialId: string, name: string): Promise<void>;

  // ── Federated identity links ───────────────────────────────────────
  listIdentities(): Promise<FederatedIdentityInfo[]>;
  unlinkIdentity(provider: string): Promise<void>;

  // ── Profile ────────────────────────────────────────────────────────
  /**
   * Updates the signed-in user's mutable profile fields (`name`, `cellphone`).
   * Only the supplied fields are patched — omitted fields are unchanged.
   * Maps to `PATCH /v2/me`.
   */
  updateProfile(options: UpdateProfileOptions): Promise<UpdateProfileResult>;

  // ── Email verification ─────────────────────────────────────────────
  /**
   * Sends a verification e-mail to the signed-in user's address.
   * Maps to `POST /v2/me/email/verify/send`.
   */
  sendEmailVerification(): Promise<void>;
  /**
   * Confirms the e-mail verification using the one-time token from the link.
   * No session required — the token is self-authenticating.
   * Maps to `POST /v2/email/verify/confirm`.
   */
  confirmEmailVerification(token: string): Promise<void>;

  // ── Phone verification ─────────────────────────────────────────────
  /**
   * Sends a verification SMS to the signed-in user's phone number and
   * returns a challenge that must be completed with `confirmPhoneVerification`.
   * Maps to `POST /v2/me/phone/verify/send`.
   */
  sendPhoneVerification(): Promise<PhoneVerificationChallenge>;
  /**
   * Confirms the phone verification by submitting the OTP code from the SMS.
   * Maps to `POST /v2/me/phone/verify/confirm`.
   */
  confirmPhoneVerification(options: {
    challengeId: string;
    code: string;
  }): Promise<void>;

  // ── LGPD data-subject rights ───────────────────────────────────────
  /** Right of access: downloads a structured export of all personal data. */
  exportData(): Promise<DataExport>;
  /**
   * Right to erasure: anonymizes the account and revokes all access.
   * Irreversible. `confirmEmail` must equal the signed-in user's email — a
   * deliberate interlock the server re-checks.
   */
  eraseAccount(confirmEmail: string): Promise<void>;
}

/**
 * Result of <see cref="AuthClient.lookupDeviceUserCode"/>. Mirrors the
 * <c>GET /v2/oauth/device?user_code=</c> response on the kernel.
 */
export interface DeviceUserCodeLookup {
  userCode: string;
  clientId: string;
  clientName: string;
  scope?: string;
  expiresAt: string;
}

/** Options for `AccountClient.updateProfile`. */
export interface UpdateProfileOptions {
  /** Display name. */
  name?: string;
  /** Mobile phone number (E.164 recommended). */
  cellphone?: string;
}

/** Shape returned by `PATCH /v2/me` (subset of the full user response). */
export interface UpdateProfileResult {
  name?: string;
  email?: string;
  cellphone?: string;
  [key: string]: unknown;
}

/** Describes the verification status after `sendPhoneVerification()`. */
export interface PhoneVerificationChallenge {
  challengeId: string;
  channel: string;
  destinationMasked: string;
  expiresAt: number;
}
