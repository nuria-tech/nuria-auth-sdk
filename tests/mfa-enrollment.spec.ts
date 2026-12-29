import { describe, expect, it, vi } from 'vitest';
import {
  AuthError,
  AuthErrorCode,
  FetchAuthTransport,
  MemoryStorageAdapter,
  createAuthClient,
  type AuthClient,
  type AuthTransport,
  type AuthTransportRequest,
} from '../src';

const BASE_CONFIG = {
  clientId: 'test-client',
  baseUrl: 'https://auth.example.com',
  authorizationEndpoint: 'https://auth.example.com/authorize',
  tokenEndpoint: 'https://auth.example.com/token',
  redirectUri: 'https://app.example.com/callback',
};

const EMPTY_TOKEN_FIELDS = {
  actor: '',
  token: '',
  expiresAt: '0001-01-01T00:00:00',
  refreshToken: null,
  requiresChange: false,
  stepUpRequired: false,
  stepUp: null,
  requiresPasswordReset: false,
};

const PASSKEY_BODY = {
  ...EMPTY_TOKEN_FIELDS,
  mfaRequired: true,
  passkeyRequired: true,
};

const ENROLLMENT_CHALLENGE = {
  emailCodeRequired: true,
  challengeId: 'enroll-1',
  channel: 'email',
  destinationMasked: 'u**r@example.com',
  expiresAt: 1_900_000_000,
  purpose: 'mfa_enroll',
};

const ENROLLMENT_BODY = {
  ...EMPTY_TOKEN_FIELDS,
  mfaEnrollmentRequired: true,
  mfaEnrollment: ENROLLMENT_CHALLENGE,
};

const RECOVERY_CODES = Array.from(
  { length: 10 },
  (_, i) => `aaaa-bbbb-ccc${i}`,
);

const CONFIRM_BODY = {
  ...EMPTY_TOKEN_FIELDS,
  token: 'access-1',
  refreshToken: 'refresh-1',
  expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
  recoveryCodes: RECOVERY_CODES,
};

const SESSION_MARKER = 'nuria:auth:has_session';

function setup(transport: AuthTransport) {
  const storage = new MemoryStorageAdapter();
  const setSpy = vi.spyOn(storage, 'set');
  const client = createAuthClient({ ...BASE_CONFIG, transport, storage });
  const onChange = vi.fn();
  client.onAuthStateChanged(onChange);
  return { client, storage, setSpy, onChange };
}

function setupWithData(data: unknown) {
  const request = vi
    .fn()
    .mockResolvedValue({ status: 200, data, headers: new Headers() });
  return { ...setup({ request }), request };
}

function setupWithStatus(status: number) {
  const fetchFn = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          errorCode: 'invalid_credentials',
          errorDescription: 'rejected',
        }),
        { status, headers: { 'content-type': 'application/json' } },
      ),
  );
  return setup(new FetchAuthTransport({ fetchFn }));
}

async function failure(promise: Promise<unknown>): Promise<AuthError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(AuthError);
  return error as AuthError;
}

async function expectNoSession({
  client,
  storage,
  setSpy,
  onChange,
}: ReturnType<typeof setup>) {
  expect(client.getSession()).toBeNull();
  expect(await storage.get(SESSION_MARKER)).toBeNull();
  expect(setSpy).not.toHaveBeenCalled();
  expect(onChange).not.toHaveBeenCalled();
}

const LOGINS: Array<[string, (client: AuthClient) => Promise<unknown>]> = [
  [
    'loginWithPassword',
    (c) => c.loginWithPassword({ email: 'a@example.com', password: 'pw' }),
  ],
  ['loginWithMagicLink', (c) => c.loginWithMagicLink({ token: 'abc.def' })],
  [
    'verifyLoginCode',
    (c) => c.verifyLoginCode({ challengeId: 'c', code: '123456' }),
  ],
  [
    'forceResetPassword',
    (c) => c.forceResetPassword('new-password', 'reset-token'),
  ],
];

describe.each(LOGINS)('required second factor on %s', (_name, login) => {
  it('throws PASSKEY_REQUIRED without creating a session', async () => {
    const ctx = setupWithData(PASSKEY_BODY);
    const error = await failure(login(ctx.client));

    expect(error.code).toBe(AuthErrorCode.PASSKEY_REQUIRED);
    expect(error.details.mfa).toBeUndefined();
    await expectNoSession(ctx);
  });

  it('throws MFA_ENROLLMENT_REQUIRED with the typed challenge', async () => {
    const ctx = setupWithData(ENROLLMENT_BODY);
    const error = await failure(login(ctx.client));

    expect(error.code).toBe(AuthErrorCode.MFA_ENROLLMENT_REQUIRED);
    expect(error.details.mfaEnrollment).toEqual(ENROLLMENT_CHALLENGE);
    await expectNoSession(ctx);
  });

  it.each([undefined, null, {}, { ...ENROLLMENT_CHALLENGE, challengeId: '' }])(
    'fails closed on a malformed enrollment challenge (%j)',
    async (mfaEnrollment) => {
      const ctx = setupWithData({ ...ENROLLMENT_BODY, mfaEnrollment });
      const error = await failure(login(ctx.client));

      expect(error.code).toBe(AuthErrorCode.TOKEN_EXCHANGE_FAILED);
      expect(error.message).toContain('mfaEnrollment');
      await expectNoSession(ctx);
    },
  );
});

describe('required second factor precedence', () => {
  const login = LOGINS[0]![1];

  it('passkeyRequired wins over an mfa challenge', async () => {
    const { client } = setupWithData({
      ...PASSKEY_BODY,
      mfa: { ...ENROLLMENT_CHALLENGE, channel: 'totp', purpose: 'mfa' },
    });
    expect((await failure(login(client))).code).toBe(
      AuthErrorCode.PASSKEY_REQUIRED,
    );
  });

  it('keeps emailCodeRequired false when the email was already proved', async () => {
    const { client } = setupWithData({
      ...ENROLLMENT_BODY,
      mfaEnrollment: { ...ENROLLMENT_CHALLENGE, emailCodeRequired: false },
    });
    const error = await failure(login(client));
    expect(error.details.mfaEnrollment?.emailCodeRequired).toBe(false);
  });

  it('surfaces the 429 of the enrollment email limit', async () => {
    const ctx = setupWithStatus(429);
    const error = await failure(login(ctx.client));
    expect(error.code).toBe(AuthErrorCode.HTTP_ERROR);
    expect(error.details.status).toBe(429);
    await expectNoSession(ctx);
  });
});

describe('beginMfaEnrollment', () => {
  const ENROLLMENT = {
    secret: 'JBSWY3DPEHPK3PXP',
    otpauthUri: 'otpauth://totp/x?secret=JBSWY3DPEHPK3PXP',
  };

  it('sends the email code and returns the secret without a session', async () => {
    const ctx = setupWithData({ ...ENROLLMENT, extra: 'ignored' });
    const result = await ctx.client.beginMfaEnrollment({
      challengeId: ' enroll-1 ',
      emailCode: ' 123456 ',
    });

    const [url, req] = ctx.request.mock.calls[0] as [
      string,
      AuthTransportRequest,
    ];
    expect(url).toBe('https://auth.example.com/v2/login/mfa/enroll/begin');
    expect(req.method).toBe('POST');
    expect(req.credentials).toBe('include');
    expect(req.body).toEqual({ challengeId: 'enroll-1', emailCode: '123456' });
    expect(result).toEqual(ENROLLMENT);
    await expectNoSession(ctx);
  });

  it.each([undefined, '', '   '])(
    'omits a blank emailCode (%j)',
    async (emailCode) => {
      const ctx = setupWithData(ENROLLMENT);
      await ctx.client.beginMfaEnrollment({
        challengeId: 'enroll-1',
        emailCode,
      });
      expect(ctx.request.mock.calls[0]![1].body).toEqual({
        challengeId: 'enroll-1',
      });
    },
  );

  it.each([null, {}, { ...ENROLLMENT, otpauthUri: '' }])(
    'rejects a malformed response without exposing the secret (%#)',
    async (data) => {
      const ctx = setupWithData(data);
      const error = await failure(
        ctx.client.beginMfaEnrollment({ challengeId: 'enroll-1' }),
      );
      expect(error.code).toBe(AuthErrorCode.TOKEN_EXCHANGE_FAILED);
      expect(error.message + JSON.stringify(error.details)).not.toContain(
        ENROLLMENT.secret,
      );
      await expectNoSession(ctx);
    },
  );

  it('rejects a blank challengeId without calling the network', async () => {
    const ctx = setupWithData(ENROLLMENT);
    const error = await failure(
      ctx.client.beginMfaEnrollment({ challengeId: ' ' }),
    );
    expect(error.code).toBe(AuthErrorCode.INVALID_CONFIG);
    expect(ctx.request).not.toHaveBeenCalled();
  });
});

describe('confirmMfaEnrollment', () => {
  it('installs the session and returns the recovery codes once', async () => {
    const ctx = setupWithData(CONFIRM_BODY);
    const { session, recoveryCodes } = await ctx.client.confirmMfaEnrollment({
      challengeId: ' enroll-1 ',
      code: ' 654321 ',
    });

    const [url, req] = ctx.request.mock.calls[0] as [
      string,
      AuthTransportRequest,
    ];
    expect(url).toBe('https://auth.example.com/v2/login/mfa/enroll/confirm');
    expect(req.method).toBe('POST');
    expect(req.credentials).toBe('include');
    expect(req.body).toEqual({ challengeId: 'enroll-1', code: '654321' });

    expect(recoveryCodes).toEqual(RECOVERY_CODES);
    expect(session.tokens.accessToken).toBe('access-1');
    expect(session.tokens.refreshToken).toBeUndefined();
    expect(ctx.client.getSession()).toEqual(session);
    expect(await ctx.client.getAccessToken()).toBe('access-1');
    expect(ctx.onChange).toHaveBeenCalledTimes(1);
    expect(ctx.onChange).toHaveBeenCalledWith(session);
    expect(ctx.setSpy.mock.calls).toEqual([[SESSION_MARKER, '1']]);
    expect(JSON.stringify(session)).not.toContain('aaaa-bbbb');
  });

  it('keeps the session when the server sends no recovery codes', async () => {
    const { client } = setupWithData({
      ...CONFIRM_BODY,
      recoveryCodes: undefined,
    });
    const result = await client.confirmMfaEnrollment({
      challengeId: 'enroll-1',
      code: '654321',
    });
    expect(result.recoveryCodes).toEqual([]);
    expect(client.getSession()).toEqual(result.session);
  });

  it('fails closed when the response has no token', async () => {
    const ctx = setupWithData({ ...CONFIRM_BODY, token: '' });
    const error = await failure(
      ctx.client.confirmMfaEnrollment({
        challengeId: 'enroll-1',
        code: '654321',
      }),
    );
    expect(error.code).toBe(AuthErrorCode.TOKEN_EXCHANGE_FAILED);
    expect(error.message + JSON.stringify(error.details)).not.toContain(
      'aaaa-bbbb',
    );
    await expectNoSession(ctx);
  });

  it.each([
    { challengeId: '', code: '654321' },
    { challengeId: 'enroll-1', code: '  ' },
  ])(
    'rejects blank input without calling the network (%j)',
    async (options) => {
      const ctx = setupWithData(CONFIRM_BODY);
      const error = await failure(ctx.client.confirmMfaEnrollment(options));
      expect(error.code).toBe(AuthErrorCode.INVALID_CONFIG);
      expect(ctx.request).not.toHaveBeenCalled();
    },
  );
});

describe.each([400, 401, 429])('enrollment HTTP %i', (status) => {
  it.each<[string, (client: AuthClient) => Promise<unknown>]>([
    [
      'beginMfaEnrollment',
      (c) =>
        c.beginMfaEnrollment({ challengeId: 'enroll-1', emailCode: '654321' }),
    ],
    [
      'confirmMfaEnrollment',
      (c) =>
        c.confirmMfaEnrollment({ challengeId: 'enroll-1', code: '654321' }),
    ],
  ])('%s rejects without a session', async (_name, call) => {
    const ctx = setupWithStatus(status);
    const error = await failure(call(ctx.client));

    expect(error.code).toBe(AuthErrorCode.HTTP_ERROR);
    expect(error.details.status).toBe(status);
    expect(error.message).not.toContain('654321');
    await expectNoSession(ctx);
  });
});
