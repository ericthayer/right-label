import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStylesheetFetcher, isBlockedAddress } from './stylesheet-fetch.js';

let server: Server;
let port = 0;

beforeAll(async () => {
  server = createServer((request, response) => {
    const path = request.url ?? '/';
    if (path === '/ok.css') return response.writeHead(200, { 'content-type': 'text/css; charset=utf-8' }).end('.a{color:red}');
    if (path === '/redirect.css') return response.writeHead(302, { location: '/ok.css' }).end();
    if (path === '/secret.css') return response.writeHead(200, { 'content-type': 'application/json' }).end('{"key":"s3cr3t"}');
    if (path === '/drip.css') {
      response.writeHead(200, { 'content-type': 'text/css' });
      const drip = setInterval(() => response.write(' '), 20);
      response.on('close', () => clearInterval(drip));
      return;
    }
    if (path === '/huge.css') {
      response.writeHead(200, { 'content-type': 'text/css' });
      return response.end('a'.repeat(5 * 1024 * 1024 + 10));
    }
    response.writeHead(404).end();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  port = (server.address() as AddressInfo).port;
});

afterAll(() => new Promise<void>((done) => server.close(() => done())));

describe('isBlockedAddress', () => {
  it.each(['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:169.254.169.254', '64:ff9b::a9fe:a9fe', '64:ff9b:1::1', '2002:7f00:1::', '2001:0:1::1', 'fec0::1', '::7f00:1', 'ff02::1', 'not-an-ip'])(
    'blocks %s',
    (address) => expect(isBlockedAddress(address)).toBe(true),
  );
  it.each(['93.184.216.34', '1.1.1.1', '2606:4700:4700::1111', '::ffff:8.8.8.8'])('allows %s', (address) =>
    expect(isBlockedAddress(address)).toBe(false),
  );
});

describe('createStylesheetFetcher', () => {
  it('fetches CSS from the host the user named', async () => {
    const fetchSheet = createStylesheetFetcher([`http://127.0.0.1:${port}/app`]);
    await expect(fetchSheet(`http://127.0.0.1:${port}/ok.css`)).resolves.toBe('.a{color:red}');
  });

  it('refuses loopback, private and link-local hosts the user did not name', async () => {
    const fetchSheet = createStylesheetFetcher(['https://app.example.com/']);
    await expect(fetchSheet(`http://127.0.0.1:${port}/ok.css`)).resolves.toBeNull();
    await expect(fetchSheet('http://169.254.169.254/latest/meta-data.css')).resolves.toBeNull();
    await expect(fetchSheet(`http://[::1]:${port}/ok.css`)).resolves.toBeNull();
  });

  it('gives up on a sheet that keeps dripping bytes', async () => {
    const fetchSheet = createStylesheetFetcher([`http://127.0.0.1:${port}/`], { timeoutMs: 200 });
    await expect(fetchSheet(`http://127.0.0.1:${port}/drip.css`)).resolves.toBeNull();
  });

  it('checks the resolved address, not just the name', async () => {
    const fetchSheet = createStylesheetFetcher(['https://app.example.com/']);
    await expect(fetchSheet(`http://localhost:${port}/ok.css`)).resolves.toBeNull();
  });

  it('refuses redirects, non-CSS responses, oversized sheets and other protocols', async () => {
    const fetchSheet = createStylesheetFetcher([`http://127.0.0.1:${port}/`]);
    await expect(fetchSheet(`http://127.0.0.1:${port}/redirect.css`)).resolves.toBeNull();
    await expect(fetchSheet(`http://127.0.0.1:${port}/secret.css`)).resolves.toBeNull();
    await expect(fetchSheet(`http://127.0.0.1:${port}/huge.css`)).resolves.toBeNull();
    await expect(fetchSheet(`http://127.0.0.1:${port}/missing.css`)).resolves.toBeNull();
    await expect(fetchSheet('file:///etc/passwd')).resolves.toBeNull();
    await expect(fetchSheet(`http://user:pw@127.0.0.1:${port}/ok.css`)).resolves.toBeNull();
  });
});
