# Account client

`DefaultAccountClient` (`src/client/account-client.ts`) implements `AccountClient`: thin, Bearer-authenticated wrappers over the `/v2/me/*` endpoints. Reach it through `auth.account`.

## Session and token

The access token is fetched on every call through `getAccessToken`, which the auth client keeps fresh with silent refresh. The account client holds no token state. Headers come from `buildAuthHeaders`, injected by the auth client so that DPoP-bound sessions send the `DPoP` scheme with its proof; without injection it falls back to plain Bearer.

## Per-call rules

- `enrollPasskey`: the registration challenge (begin, `navigator.credentials.create()`, finish) is single-use and bound to the subject on the server, so the whole flow must complete in the same session.
- `confirmEmailVerification`: needs no session, the token authenticates itself; it uses the transport directly.
- `disableTotp` and `getRecoveryCodes`: both require `{ code }`, the current TOTP code. A missing, empty or blank code throws `INVALID_CONFIG` before any request is sent.
- `getRecoveryCodes`: returns `null` when the server answers 404 (TOTP off or no recovery codes). The transport turns that into an `AuthError` with `details.status === 404` and the method maps it to `null`; any other error is rethrown. The server only answers 404 for TOTP off after nuria-tech/nuria-auth#40 is deployed.
- A user without TOTP has no code to give, so check `getTwoFactorStatus()` first and only call `disableTotp` or `getRecoveryCodes` when `totpEnabled` is `true`.
