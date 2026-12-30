import { firstValueFrom, from } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import {
  createAngularAuthFacade,
  createBearerInterceptor,
} from '../src/angular';
import type { AuthClient, Session } from '../src/core/types';

function createMockAuth() {
  let session: Session | null = null;
  const listeners = new Set<(next: Session | null) => void>();
  const unsubscribe = vi.fn();

  const auth: AuthClient = {
    startLogin: vi.fn(async () => {}),
    startLoginCodeChallenge: vi.fn(async () => ({
      challengeId: 'challenge-id',
      channel: 'email',
      destinationMasked: 'u***@mail.com',
      expiresAt: Date.now() + 300_000,
      purpose: 'login',
    })),
    verifyLoginCode: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-code' },
      createdAt: Date.now(),
    })),
    verifyMfaLogin: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-mfa' },
      createdAt: Date.now(),
    })),
    beginMfaEnrollment: vi.fn(async () => ({
      secret: 'S',
      otpauthUri: 'otpauth://x',
    })),
    confirmMfaEnrollment: vi.fn(async () => ({
      session: {
        tokens: { accessToken: 'token-from-enrollment' },
        createdAt: Date.now(),
      },
      recoveryCodes: [],
    })),
    loginWithGoogleCode: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-google-code' },
      createdAt: Date.now(),
    })),
    loginWithPassword: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-password' },
      createdAt: Date.now(),
    })),
    forceResetPassword: vi.fn(async () => ({
      tokens: { accessToken: 'token-after-force-reset' },
      createdAt: Date.now(),
    })),
    loginWithPasskey: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-passkey' },
      createdAt: Date.now(),
    })),
    listOidcProviders: vi.fn(async () => []),
    startOidcLogin: vi.fn(async () => {}),
    handleOidcCallback: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-oidc' },
      createdAt: Date.now(),
    })),
    handleRedirectCallback: vi.fn(async () => {
      throw new Error('not used');
    }),
    getSession: vi.fn(() => session),
    getAccessToken: vi.fn(async () => {
      session = {
        tokens: { accessToken: 'token-from-refresh' },
        createdAt: Date.now(),
      };
      return session.tokens.accessToken;
    }),
    logout: vi.fn(async () => {
      session = null;
      listeners.forEach((listener) => listener(session));
    }),
    globalLogout: vi.fn(async () => {
      session = null;
      listeners.forEach((listener) => listener(session));
    }),
    revokeSession: vi.fn(async () => {}),
    revokeAllSessions: vi.fn(async () => {}),
    hasSessionMarker: vi.fn(async () => false),
    isAuthenticated: vi.fn(() => session !== null),
    onAuthStateChanged: vi.fn((handler) => {
      listeners.add(handler);
      return () => {
        unsubscribe();
        listeners.delete(handler);
      };
    }),
    ready: Promise.resolve(),
    init: vi.fn(async () => {}),
    getClaims: vi.fn(() => null),
    getActor: vi.fn(() => null),
    isImpersonating: vi.fn(() => false),
    startImpersonation: vi.fn(),
    stopImpersonation: vi.fn(async () => {}),
    getAssurance: vi.fn(() => null),
    satisfiesStepUp: vi.fn(() => false),
    stepUp: vi.fn(async () => {}),
    hasRole: vi.fn(() => false),
    hasGroup: vi.fn(() => false),
    getUserinfo: vi.fn(async () => ({})),
    checkSession: vi.fn(async () => true),
    resetPassword: vi.fn(async () => {}),
    recoverPassword: vi.fn(async () => {}),
    changePassword: vi.fn(async () => {}),
    getLoginMethods: vi.fn(() => ({ enabled: [], comingSoon: [] })),
    startSilentRefresh: vi.fn(),
    stopSilentRefresh: vi.fn(),
    lookupDeviceUserCode: vi.fn(async () => ({
      userCode: 'WDJB-MJHT',
      clientId: 'client',
      clientName: 'Test',
      expiresAt: '',
    })),
    approveDeviceUserCode: vi.fn(async () => {}),
    denyDeviceUserCode: vi.fn(async () => {}),
    sendMagicLink: vi.fn(async () => {}),
    loginWithMagicLink: vi.fn(async () => ({
      tokens: { accessToken: 'token-from-magic' },
      createdAt: Date.now(),
    })),
    account: {} as AuthClient['account'],
  };

  return { auth, unsubscribe };
}

describe('angular entrypoint', () => {
  it('creates facade and refreshes state', async () => {
    const { auth } = createMockAuth();
    const facade = createAngularAuthFacade(auth);

    const events: string[] = [];
    const sub = facade.state$.subscribe((state) => {
      events.push(
        state.isLoading
          ? 'loading'
          : (state.session?.tokens.accessToken ?? 'none'),
      );
    });

    await facade.refresh();
    expect(facade.snapshot().session?.tokens.accessToken).toBe(
      'token-from-refresh',
    );
    expect(events).toContain('token-from-refresh');

    sub.unsubscribe();
    facade.destroy();
  });

  it('destroy unsubscribes listener', () => {
    const { auth, unsubscribe } = createMockAuth();
    const facade = createAngularAuthFacade(auth);
    facade.destroy();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  it('facade login/logout delegates to auth client', async () => {
    const { auth } = createMockAuth();
    const facade = createAngularAuthFacade(auth);

    await facade.login();
    await facade.logout();
    await facade.globalLogout({ returnTo: 'https://app.example.com' });

    expect(auth.startLogin).toHaveBeenCalledTimes(1);
    expect(auth.logout).toHaveBeenCalledTimes(1);
    expect(auth.globalLogout).toHaveBeenCalledWith({
      returnTo: 'https://app.example.com',
    });

    facade.destroy();
  });

  it('facade login forwards StartLoginOptions to auth.startLogin', async () => {
    const { auth } = createMockAuth();
    const facade = createAngularAuthFacade(auth);

    await facade.login({ loginHint: 'user@example.com', scopes: ['openid'] });
    expect(auth.startLogin).toHaveBeenCalledWith({
      loginHint: 'user@example.com',
      scopes: ['openid'],
    });

    facade.destroy();
  });

  it('refresh returns null and stores error when getAccessToken fails', async () => {
    const boom = new Error('refresh-failed');
    const { auth } = createMockAuth();
    auth.getAccessToken = vi.fn(async () => {
      throw boom;
    });
    auth.getSession = vi.fn(() => null);

    const facade = createAngularAuthFacade(auth);
    const result = await facade.refresh();

    expect(result).toBeNull();
    expect(facade.snapshot().error).toBe(boom);
    expect(facade.snapshot().isLoading).toBe(false);

    facade.destroy();
  });

  it('facade exposes isImpersonating and actor in state', async () => {
    const actor = { sub: 'op-1', name: 'Lucas', email: 'lucas@nuria.com.br' };
    const { auth } = createMockAuth();
    auth.isImpersonating = vi.fn(() => true);
    auth.getActor = vi.fn(() => actor);

    const facade = createAngularAuthFacade(auth);
    await facade.refresh();

    const snap = facade.snapshot();
    expect(snap.isImpersonating).toBe(true);
    expect(snap.actor).toEqual(actor);

    facade.destroy();
  });

  it('facade startImpersonation and stopImpersonation delegate to auth client', async () => {
    const { auth } = createMockAuth();
    const facade = createAngularAuthFacade(auth);

    facade.startImpersonation('tok', 9999999999);
    expect(auth.startImpersonation).toHaveBeenCalledWith('tok', 9999999999);

    await facade.stopImpersonation();
    expect(auth.stopImpersonation).toHaveBeenCalledTimes(1);

    facade.destroy();
  });

  it('facade auto-starts silent refresh and stops on destroy', () => {
    const { auth } = createMockAuth();
    const facade = createAngularAuthFacade(auth);

    expect(auth.startSilentRefresh).toHaveBeenCalledTimes(1);

    facade.destroy();
    expect(auth.stopSilentRefresh).toHaveBeenCalledTimes(1);
  });

  it('facade state includes hasRole and hasGroup delegates', async () => {
    const { auth } = createMockAuth();
    auth.hasRole = vi.fn((role) => role === 'admin');
    auth.hasGroup = vi.fn((group) => group === 'engineering');

    const facade = createAngularAuthFacade(auth);
    await facade.refresh();

    const snap = facade.snapshot();
    expect(snap.hasRole('admin')).toBe(true);
    expect(snap.hasRole('other')).toBe(false);
    expect(snap.hasGroup('engineering')).toBe(true);
    expect(snap.hasGroup('other')).toBe(false);

    facade.destroy();
  });

  it('facade exposes stepUp, getAssurance, satisfiesStepUp', async () => {
    const { auth } = createMockAuth();
    auth.stepUp = vi.fn(async () => {});
    auth.getAssurance = vi.fn(() => 'aal1' as never);
    auth.satisfiesStepUp = vi.fn(() => true);

    const facade = createAngularAuthFacade(auth);

    await facade.stepUp();
    expect(auth.stepUp).toHaveBeenCalledTimes(1);

    expect(facade.getAssurance()).toBe('aal1');
    expect(facade.satisfiesStepUp('aal2')).toBe(true);

    facade.destroy();
  });
});

describe('createBearerInterceptor', () => {
  function makeReq(url = 'https://api.example.com/data') {
    return {
      url,
      clone: vi.fn((updates: { setHeaders: Record<string, string> }) => ({
        ...updates,
        url,
      })),
    } as unknown as Parameters<ReturnType<typeof createBearerInterceptor>>[0];
  }

  it('attaches Authorization header when token is available', async () => {
    const { auth } = createMockAuth();
    auth.getAccessToken = vi.fn(async () => 'my-access-token');

    const interceptor = createBearerInterceptor(auth);
    const req = makeReq();
    const next = vi.fn((r: unknown) => from([{ type: 'response', body: r }]));

    await firstValueFrom(interceptor(req, next as never));

    expect(req.clone).toHaveBeenCalledWith({
      setHeaders: { Authorization: 'Bearer my-access-token' },
    });
  });

  it('passes request through unchanged when no token', async () => {
    const { auth } = createMockAuth();
    auth.getAccessToken = vi.fn(async () => null);

    const interceptor = createBearerInterceptor(auth);
    const req = makeReq();
    const next = vi.fn((r: unknown) => from([{ type: 'response', body: r }]));

    await firstValueFrom(interceptor(req, next as never));

    expect(req.clone).not.toHaveBeenCalled();
    expect(next).toHaveBeenCalledWith(req);
  });
});
