import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

async function freeLoopbackPort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolveListen, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.off('error', reject);
      resolveListen();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') {
    server.close();
    throw new Error('Could not allocate a loopback port for the Admin Vite smoke.');
  }
  await new Promise<void>((resolveClose, reject) => {
    server.close((error) => {
      if (error === undefined) {
        resolveClose();
      } else {
        reject(error);
      }
    });
  });
  return address.port;
}

function stopViteProcess(child: ReturnType<typeof spawn>): Promise<void> {
  const childPid = child.pid;
  if (childPid === undefined || child.exitCode !== null || child.signalCode !== null) {
    return Promise.resolve();
  }
  const processGroup = process.platform === 'win32' ? childPid : -childPid;
  try {
    process.kill(processGroup, 'SIGTERM');
  } catch (error) {
    if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) throw error;
    return Promise.resolve();
  }
  return new Promise((resolveExit) => {
    const killTimer = setTimeout(() => {
      try {
        process.kill(processGroup, 'SIGKILL');
      } catch {
        // The Vite process group may have exited during the timeout callback.
      }
      resolveExit();
    }, 5000);
    child.once('exit', () => {
      clearTimeout(killTimer);
      resolveExit();
    });
  });
}

async function main(): Promise<void> {
  const port = await freeLoopbackPort();
  const npmCommand = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const child = spawn(
    npmCommand,
    ['run', 'dev', '--workspace', 'admin', '--', '--port', String(port), '--strictPort'],
    {
      cwd: repositoryRoot,
      detached: process.platform !== 'win32',
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let serverOutput = '';
  const captureOutput = (chunk: Buffer | string) => {
    serverOutput = `${serverOutput}${String(chunk)}`.slice(-5000);
  };
  child.stdout.on('data', captureOutput);
  child.stderr.on('data', captureOutput);

  try {
    const url = `http://127.0.0.1:${String(port)}/admin/src/main.tsx`;
    const deadline = Date.now() + 20_000;
    let response: Response | undefined;
    let lastError: unknown;
    while (Date.now() < deadline) {
      if (child.exitCode !== null || child.signalCode !== null) {
        throw new Error(`Admin Vite exited before serving its module.\n${serverOutput}`);
      }
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(1500) });
        break;
      } catch (error) {
        lastError = error;
        await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
      }
    }
    if (response === undefined) {
      throw new Error(
        `Admin Vite did not answer on loopback: ${String(lastError)}\n${serverOutput}`,
      );
    }
    const body = await response.text();
    if (response.status !== 200) {
      throw new Error(
        `GET /admin/src/main.tsx returned HTTP ${String(response.status)}.\n${body.slice(0, 1200)}\n${serverOutput}`,
      );
    }
    const contentType = response.headers.get('content-type') ?? '';
    if (
      !contentType.includes('javascript') ||
      body.includes('<!doctype html') ||
      !body.includes('jsxDEV')
    ) {
      throw new Error(
        `Vite returned HTTP 200 but not a transformed TSX JavaScript module (content-type: ${contentType}).`,
      );
    }
    console.info(
      `Admin Vite dev smoke passed on 127.0.0.1:${String(port)}: GET /admin/src/main.tsx -> HTTP 200 (${contentType}).`,
    );
  } finally {
    await stopViteProcess(child);
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Admin Vite dev smoke failed.');
  process.exitCode = 1;
});
