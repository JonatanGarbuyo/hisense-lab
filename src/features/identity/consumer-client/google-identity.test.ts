import { describe, expect, it, vi } from 'vitest';
import { initializeGoogleIdentityLogin, type GoogleIdentitySdk } from './google-identity.js';

describe('Google Identity Services consumer adapter', () => {
  it('routes both the official button and One Tap through one callback and nonce', async () => {
    let callback: Parameters<GoogleIdentitySdk['initialize']>[0]['callback'] | undefined;
    const initialize = vi.fn((options: Parameters<GoogleIdentitySdk['initialize']>[0]) => {
      callback = options.callback;
    });
    const loginWithGoogleCredential = vi.fn((credential: string) =>
      Promise.reject(new Error(`fixture session rejection: ${credential}`)),
    );
    const sdk: GoogleIdentitySdk = {
      initialize,
      renderButton: vi.fn(() => callback?.({ credential: 'button-credential' })),
      prompt: vi.fn(() => callback?.({ credential: 'one-tap-credential' })),
    };
    const onError = vi.fn();
    const target = {};
    const login = await initializeGoogleIdentityLogin({
      client: {
        beginGoogleLogin: vi.fn(() => Promise.resolve({ nonce: 'fixture-nonce' })),
        loginWithGoogleCredential,
      },
      sdk,
      clientId: '1234567890-fixture.apps.googleusercontent.com',
      onAuthenticated: vi.fn(),
      onError,
    });

    expect(initialize).toHaveBeenCalledWith(
      expect.objectContaining({
        client_id: '1234567890-fixture.apps.googleusercontent.com',
        nonce: 'fixture-nonce',
      }),
    );
    login.renderButton(target);
    login.promptOneTap();
    await Promise.resolve();
    await Promise.resolve();

    expect(loginWithGoogleCredential.mock.calls).toEqual([
      ['button-credential'],
      ['one-tap-credential'],
    ]);
    expect(onError).toHaveBeenCalledTimes(2);
  });
});
