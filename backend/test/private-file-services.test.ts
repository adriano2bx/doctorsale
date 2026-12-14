import { once } from 'node:events';
import net from 'node:net';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ClamAvScanner, MalwareDetectedError, MalwareScanUnavailableError } from '../src/private-file-services.js';

async function scanAgainstResponse(response: Buffer): Promise<void> {
  const server = net.createServer((socket) => {
    let sent = false;
    socket.on('data', () => {
      if (sent) return;
      sent = true;
      socket.write(response);
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  try {
    const scanner = new ClamAvScanner({ host: '127.0.0.1', port: address.port, timeoutMs: 5_000 });
    await scanner.scan(Buffer.from('synthetic-file-bytes'));
  } finally {
    const closed = once(server, 'close');
    server.close();
    await closed;
  }
}

test('ClamAV scanner accepts only a clean INSTREAM response', async () => {
  await scanAgainstResponse(Buffer.from('stream: OK\0'));
});

test('ClamAV scanner rejects an infected INSTREAM response', async () => {
  await assert.rejects(scanAgainstResponse(Buffer.from('stream: Eicar-Test-Signature FOUND\0')), MalwareDetectedError);
});

test('ClamAV scanner rejects an oversized unterminated daemon response', async () => {
  await assert.rejects(scanAgainstResponse(Buffer.alloc(2048, 0x78)), MalwareScanUnavailableError);
});
