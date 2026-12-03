import { applyD1Migrations, env } from 'cloudflare:test';
import type { D1Migration } from 'cloudflare:test';
import { generateKeyPair, SignJWT } from 'jose';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { Env } from '../../env.js';
import { resolveAuthPolicy } from './policy.js';
import { createIdentityAuth } from './auth.js';
import { resolveAuthSecret } from './secret.js';
import type { JWTVerifyGetKey } from 'jose';
import { InMemoryAuthMailer } from './mailer.js';

const workerEnv = env;
const testMigrations = env.TEST_MIGRATIONS as D1Migration[];
const consumerOrigin = 'https://consumer.fixture.test';
const clientId = '1234567890-fixture.apps.googleusercontent.com';
const googleSubject = 'google-subject-fixture';
const readerId = 'reader-google-fixture';

const { privateKey, publicKey } = await generateKeyPair('RS256', { modulusLength: 2048 });
const localKeyResolver: JWTVerifyGetKey = () => publicKey;
const app = createApp({
  authMailer: new InMemoryAuthMailer(),
  googleCredentialKeyResolver: localKeyResolver,
});

function testEnv(overrides: Partial<Env> = {}): Env {
  return {
    DB: workerEnv.DB,
    ENVIRONMENT: 'test',
    AUTH_REGISTRATION_ENABLED: 'true',
    AUTH_EMAIL_PASSWORD_ENABLED: 'true',
    AUTH_REQUIRE_EMAIL_VERIFICATION: 'true',
    AUTH_GOOGLE_ENABLED: 'true',
    AUTH_GOOGLE_CLIENT_ID: clientId,
    AUTH_CONSUMER_ORIGINS: consumerOrigin,
    ...overrides,
  };
}

function requestHeaders(cookie?: string): Headers {
  const headers = new Headers({
    origin: consumerOrigin,
    'content-type': 'application/json',
  });
  if (cookie !== undefined) headers.set('cookie', cookie);
  return headers;
}

function cookiePair(setCookie: string): string {
  return setCookie.split(';', 1)[0] ?? '';
}

function cookiePairs(response: Response): string[] {
  return response.headers.getSetCookie().map(cookiePair).filter(Boolean);
}

async function signedGoogleCredential(input: {
  readonly nonce: string;
  readonly audience?: string;
  readonly issuer?: string;
  readonly subject?: string;
  readonly expiresInSeconds?: number;
}): Promise<string> {
  const now = Math.floor(Date.now() / 1_000);
  return new SignJWT({ nonce: input.nonce, email: 'google-reader@fixture.test' })
    .setProtectedHeader({ alg: 'RS256', kid: 'fixture-key' })
    .setIssuer(input.issuer ?? 'https://accounts.google.com')
    .setAudience(input.audience ?? clientId)
    .setSubject(input.subject ?? googleSubject)
    .setIssuedAt(now)
    .setExpirationTime(now + (input.expiresInSeconds ?? 300))
    .sign(privateKey);
}

async function issueNonce(
  cookie?: string,
): Promise<{ nonce: string; cookie: string; response: Response }> {
  const response = await app.request(
    '/v1/auth/google/nonce',
    { method: 'POST', headers: requestHeaders(cookie), body: JSON.stringify({}) },
    testEnv(),
  );
  const nonce = (await response.clone().json()) as { nonce: string };
  const cookieFromResponse = cookiePairs(response).find((value) =>
    value.startsWith('reader_google_login_browser='),
  );
  if (cookieFromResponse === undefined) throw new Error('Expected browser binding cookie.');
  return { nonce: nonce.nonce, cookie: cookieFromResponse, response };
}

async function seedLinkedReader(): Promise<void> {
  const now = Math.floor(Date.now() / 1_000);
  await workerEnv.DB.batch([
    workerEnv.DB.prepare(
      `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role)
         VALUES (?, ?, ?, 1, ?, ?, 'user')`,
    ).bind(readerId, 'Google Reader Fixture', 'google-reader@fixture.test', now, now),
    workerEnv.DB.prepare(
      `INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
         VALUES (?, ?, 'google', ?, ?, ?)`,
    ).bind('google-account-fixture', googleSubject, readerId, now, now),
  ]);
}

beforeAll(async () => {
  await applyD1Migrations(workerEnv.DB, testMigrations);
});

beforeEach(async () => {
  await workerEnv.DB.batch([
    workerEnv.DB.prepare('DELETE FROM reader_google_login_attempt'),
    workerEnv.DB.prepare('DELETE FROM session'),
    workerEnv.DB.prepare('DELETE FROM account'),
    workerEnv.DB.prepare('DELETE FROM "user"'),
  ]);
  await seedLinkedReader();
});

describe('Google Reader login HTTP contract', () => {
  it('keeps Google disabled and omits its public client ID unless enabled', async () => {
    const disabledEnv = testEnv({ AUTH_GOOGLE_ENABLED: 'false', AUTH_GOOGLE_CLIENT_ID: '' });
    const config = await app.request('/v1/auth/config', { method: 'GET' }, disabledEnv);
    expect(config.status).toBe(200);
    expect(await config.json()).toMatchObject({ googleLogin: { enabled: false } });

    const nonce = await app.request(
      '/v1/auth/google/nonce',
      { method: 'POST', headers: requestHeaders(), body: JSON.stringify({}) },
      disabledEnv,
    );
    expect(nonce.status).toBe(404);
    expect(nonce.headers.get('set-cookie')).toBeNull();
  });

  it('uses one browser-bound nonce flow to establish the normal Reader session through /v1/me', async () => {
    const started = await issueNonce();
    expect(started.response.status).toBe(200);
    expect(started.response.headers.get('set-cookie')).toContain('HttpOnly');
    expect(started.response.headers.get('set-cookie')).toContain('Path=/v1/auth/google');

    const credential = await signedGoogleCredential({ nonce: started.nonce });
    const login = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(started.cookie),
        body: JSON.stringify({ credential }),
      },
      testEnv(),
    );
    expect(login.status).toBe(200);
    const sessionCookies = cookiePairs(login).filter((cookie) => cookie.startsWith('rch-reader.'));
    expect(sessionCookies.length).toBeGreaterThan(0);
    const sessionSetCookies = login.headers
      .getSetCookie()
      .filter((cookie) => cookie.startsWith('rch-reader.'));
    expect(sessionSetCookies.join(';')).toContain('HttpOnly');
    expect(sessionSetCookies.join(';')).toContain('Path=/v1');
    expect(sessionSetCookies.join(';')).not.toContain('Domain=');

    const me = await app.request(
      '/v1/me',
      { method: 'GET', headers: { cookie: sessionCookies.join('; ') } },
      testEnv(),
    );
    expect(me.status).toBe(200);
    expect(await me.json()).toMatchObject({ id: readerId, email: 'google-reader@fixture.test' });
  });

  it('rejects reuse of a consumed nonce and never provisions a Reader by email or subject', async () => {
    const started = await issueNonce();
    const credential = await signedGoogleCredential({ nonce: started.nonce });
    const first = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(started.cookie),
        body: JSON.stringify({ credential }),
      },
      testEnv(),
    );
    expect(first.status).toBe(200);

    const replay = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(started.cookie),
        body: JSON.stringify({ credential }),
      },
      testEnv(),
    );
    expect(replay.status).toBe(401);

    const second = await issueNonce();
    const unlinkedCredential = await signedGoogleCredential({
      nonce: second.nonce,
      subject: 'subject-not-linked',
    });
    const unlinked = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(second.cookie),
        body: JSON.stringify({ credential: unlinkedCredential }),
      },
      testEnv(),
    );
    expect(unlinked.status).toBe(401);
    expect(
      await workerEnv.DB.prepare('SELECT COUNT(*) AS total FROM "user"').first<{ total: number }>(),
    ).toMatchObject({ total: 1 });
    expect(
      await workerEnv.DB.prepare('SELECT COUNT(*) AS total FROM session').first<{
        total: number;
      }>(),
    ).toMatchObject({ total: 1 });
  });

  it('rejects Administrator identities and ambiguous duplicate Google associations', async () => {
    await workerEnv.DB.prepare('UPDATE "user" SET role = \'admin\' WHERE id = ?')
      .bind(readerId)
      .run();
    const administratorAttempt = await issueNonce();
    const administratorCredential = await signedGoogleCredential({
      nonce: administratorAttempt.nonce,
    });
    const administratorLogin = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(administratorAttempt.cookie),
        body: JSON.stringify({ credential: administratorCredential }),
      },
      testEnv(),
    );
    expect(administratorLogin.status).toBe(401);

    const now = Math.floor(Date.now() / 1_000);
    await workerEnv.DB.batch([
      workerEnv.DB.prepare('UPDATE "user" SET role = \'user\' WHERE id = ?').bind(readerId),
      workerEnv.DB.prepare(
        `INSERT INTO "user" (id, name, email, email_verified, created_at, updated_at, role)
           VALUES ('reader-google-duplicate', 'Duplicate Reader', 'duplicate@fixture.test', 1, ?, ?, 'user')`,
      ).bind(now, now),
      workerEnv.DB.prepare(
        `INSERT INTO account (id, account_id, provider_id, user_id, created_at, updated_at)
           VALUES ('google-account-duplicate', ?, 'google', 'reader-google-duplicate', ?, ?)`,
      ).bind(googleSubject, now, now),
    ]);
    const ambiguousAttempt = await issueNonce();
    const ambiguousCredential = await signedGoogleCredential({ nonce: ambiguousAttempt.nonce });
    const ambiguousLogin = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(ambiguousAttempt.cookie),
        body: JSON.stringify({ credential: ambiguousCredential }),
      },
      testEnv(),
    );
    expect(ambiguousLogin.status).toBe(401);
    expect(
      await workerEnv.DB.prepare('SELECT COUNT(*) AS total FROM session').first<{
        total: number;
      }>(),
    ).toMatchObject({ total: 0 });
  });

  it('rejects incorrect audience, issuer, signature, or browser binding', async () => {
    const started = await issueNonce();
    const variants = [
      await signedGoogleCredential({ nonce: started.nonce, audience: 'another-client' }),
      await signedGoogleCredential({ nonce: started.nonce, issuer: 'https://attacker.test' }),
      await signedGoogleCredential({ nonce: 'wrong-nonce' }),
      await signedGoogleCredential({ nonce: started.nonce, expiresInSeconds: -10 }),
    ];
    for (const credential of variants) {
      const response = await app.request(
        '/v1/auth/google/login',
        {
          method: 'POST',
          headers: requestHeaders(started.cookie),
          body: JSON.stringify({ credential }),
        },
        testEnv(),
      );
      expect(response.status).toBe(401);
    }
    const wrongKeyApp = createApp({
      authMailer: new InMemoryAuthMailer(),
      googleCredentialKeyResolver: async () => (await generateKeyPair('RS256')).publicKey,
    });
    const badSignature = await signedGoogleCredential({ nonce: started.nonce });
    const response = await wrongKeyApp.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(started.cookie),
        body: JSON.stringify({ credential: badSignature }),
      },
      testEnv(),
    );
    expect(response.status).toBe(401);

    const otherBrowser = await issueNonce();
    const validCredential = await signedGoogleCredential({ nonce: otherBrowser.nonce });
    const mismatchedBrowser = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(started.cookie),
        body: JSON.stringify({ credential: validCredential }),
      },
      testEnv(),
    );
    expect(mismatchedBrowser.status).toBe(401);

    const expiredAttempt = await issueNonce();
    await workerEnv.DB.prepare('UPDATE reader_google_login_attempt SET expires_at = 0').run();
    const expiredNonceCredential = await signedGoogleCredential({ nonce: expiredAttempt.nonce });
    const expiredNonce = await app.request(
      '/v1/auth/google/login',
      {
        method: 'POST',
        headers: requestHeaders(expiredAttempt.cookie),
        body: JSON.stringify({ credential: expiredNonceCredential }),
      },
      testEnv(),
    );
    expect(expiredNonce.status).toBe(401);
  });

  it('rejects an unapproved request origin before issuing a browser nonce', async () => {
    const response = await app.request(
      '/v1/auth/google/nonce',
      {
        method: 'POST',
        headers: { origin: 'https://unapproved.fixture.test', 'content-type': 'application/json' },
        body: JSON.stringify({}),
      },
      testEnv(),
    );
    expect(response.status).toBe(403);
    expect(response.headers.get('set-cookie')).toBeNull();
  });

  it('does not expose the server-only session operation through HTTP or OpenAPI', async () => {
    const directEnginePath = await app.request(
      '/api/auth/issueGoogleReaderSession',
      {
        method: 'POST',
        headers: requestHeaders(),
        body: JSON.stringify({ subject: googleSubject }),
      },
      testEnv(),
    );
    expect(directEnginePath.status).toBe(404);

    const authEnv = testEnv();
    const auth = createIdentityAuth({
      db: workerEnv.DB,
      policy: resolveAuthPolicy(authEnv),
      mailer: new InMemoryAuthMailer(),
      secret: resolveAuthSecret(authEnv),
      baseURL: 'https://identity.fixture.test',
      background: () => undefined,
    });
    const engineRequest = await auth.handler(
      new Request('https://identity.fixture.test/api/auth/issueGoogleReaderSession', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ subject: googleSubject }),
      }),
    );
    expect(engineRequest.status).toBe(404);

    const openApi = await app.request('/v1/openapi.json', { method: 'GET' }, testEnv());
    const document = (await openApi.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths)).toContain('/v1/auth/google/login');
    expect(JSON.stringify(document.paths)).not.toContain('issueGoogleReaderSession');
  });
});
