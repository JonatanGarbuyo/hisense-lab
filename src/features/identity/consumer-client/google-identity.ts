import type { ConsumerClient, ConsumerReaderState } from './client.js';

export interface GoogleIdentityCredentialResponse {
  readonly credential: string;
}

export interface GoogleIdentitySdk {
  initialize(options: {
    readonly client_id: string;
    readonly nonce: string;
    readonly callback: (response: GoogleIdentityCredentialResponse) => void;
  }): void;
  renderButton(target: object, options?: Record<string, unknown>): void;
  prompt(): void;
}

export interface GoogleIdentityLogin {
  renderButton(target: object, options?: Record<string, unknown>): void;
  promptOneTap(): void;
}

// GIS sends the same credential response shape to the official button and
// One Tap callbacks. Both entry points are initialized with this one callback.
export async function initializeGoogleIdentityLogin(input: {
  readonly client: Pick<ConsumerClient, 'beginGoogleLogin' | 'loginWithGoogleCredential'>;
  readonly sdk: GoogleIdentitySdk;
  readonly clientId: string;
  readonly onAuthenticated: (state: ConsumerReaderState) => void;
  readonly onError: (error: unknown) => void;
}): Promise<GoogleIdentityLogin> {
  const { nonce } = await input.client.beginGoogleLogin();
  const callback = (response: GoogleIdentityCredentialResponse): void => {
    void input.client
      .loginWithGoogleCredential(response.credential)
      .then(input.onAuthenticated)
      .catch(input.onError);
  };
  input.sdk.initialize({ client_id: input.clientId, nonce, callback });
  return {
    renderButton: (target, options) => {
      input.sdk.renderButton(target, options);
    },
    promptOneTap: () => {
      input.sdk.prompt();
    },
  };
}
