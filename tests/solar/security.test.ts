import { describe, expect, test } from 'bun:test';
import express from 'express';
import { readFileSync } from 'node:fs';
import { issueSessionToken, requireSolarSession, verifySessionToken } from '../../src/middleware/solarSession.ts';
import { solarRouter } from '../../src/solar/api.ts';

const serverSrc = readFileSync(new URL('../../server.ts', import.meta.url), 'utf8');
const dummyPool = { query: async () => { throw new Error('DB must not be reached without a valid session'); } } as any;

async function serve(app: express.Express) {
  const srv = await new Promise<import('node:http').Server>((r) => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${(srv.address() as any).port}`;
  return { base, close: () => srv.close() };
}

describe('session tokens', () => {
  test('round-trips and carries claims', () => {
    const c = verifySessionToken(issueSessionToken('alice', 'viewer'));
    expect(c?.uid).toBe('alice'); expect(c?.role).toBe('viewer');
  });
  test('rejects tampered payload, tampered signature, garbage and expired tokens', () => {
    const t = issueSessionToken('alice', 'viewer'); const [p, s] = t.split('.');
    const forged = Buffer.from(JSON.stringify({ uid: 'alice', role: 'admin', exp: 9999999999 })).toString('base64url');
    expect(verifySessionToken(`${forged}.${s}`)).toBeNull();
    expect(verifySessionToken(`${p}.${s.slice(0, -2)}AA`)).toBeNull();
    expect(verifySessionToken('garbage')).toBeNull();
    expect(verifySessionToken(`${p}.${s}.x`)).toBeNull();
    expect(verifySessionToken(issueSessionToken('a', 'viewer', Date.now() - 13 * 3600 * 1000))).toBeNull();
  });
});

describe('/api/solar/* authentication', () => {
  const app = express(); app.use('/api/solar', requireSolarSession, solarRouter(dummyPool));
  const routes = ['/overview', '/sites', '/devangonthi', '/plants', '/plants/hassan', '/plants/mangalore', '/inverters?plant=hassan', '/strings?plant=hassan', '/quality?plant=mangalore', '/inverters', '/inverters/1/series', '/strings', '/quality', '/health'];

  test('every solar route is rejected with 401 without a token, and the DB is never reached', async () => {
    const { base, close } = await serve(app);
    try {
      for (const r of routes) {
        const res = await fetch(`${base}/api/solar${r}`);
        expect({ r, status: res.status }).toEqual({ r, status: 401 });
      }
    } finally { close(); }
  });

  test('forged, malformed and non-Bearer credentials are rejected', async () => {
    const { base, close } = await serve(app);
    try {
      for (const h of ['Bearer not.a.token', 'Bearer ', 'Basic abc', issueSessionToken('a', 'viewer'), `Bearer ${issueSessionToken('a', 'viewer', Date.now() - 13 * 3600 * 1000)}`]) {
        expect((await fetch(`${base}/api/solar/overview`, { headers: { Authorization: h } })).status).toBe(401);
      }
    } finally { close(); }
  });

  test('a valid session passes the gate', async () => {
    const gated = express(); gated.use('/api/solar', requireSolarSession, (_q, r) => r.json({ ok: true }));
    const { base, close } = await serve(gated);
    try {
      const res = await fetch(`${base}/api/solar/overview`, { headers: { Authorization: `Bearer ${issueSessionToken('a', 'viewer')}` } });
      expect(res.status).toBe(200);
    } finally { close(); }
  });

  test('server.ts mounts /api/solar behind requireSolarSession (not optionalAuth)', () => {
    expect(serverSrc).toMatch(/app\.use\('\/api\/solar',\s*requireSolarSession,\s*solarRouter\(\)\)/);
    expect(serverSrc).not.toMatch(/app\.use\('\/api\/solar',\s*optionalAuth/);
  });
});

describe('legacy Studer endpoints require a session', () => {
  test('server.ts gates /api/studer, studer-credentials and studer-locations before their routes are defined', () => {
    const gate = serverSrc.search(/app\.use\(\['\/api\/studer',\s*'\/api\/admin\/studer-credentials',\s*'\/api\/admin\/studer-locations'\],\s*requireSolarSession\)/);
    expect(gate).toBeGreaterThan(0);
    const firstRoute = serverSrc.search(/app\.(get|post|put|delete|all)\('\/api\/(studer|admin\/studer)/);
    expect(firstRoute).toBeGreaterThan(gate);
  });
  test('the gate (as mounted) rejects anonymous and accepts authenticated requests on every legacy route', async () => {
    const app = express(); app.use(express.json());
    app.use(['/api/studer', '/api/admin/studer-credentials', '/api/admin/studer-locations'], requireSolarSession);
    app.all(/.*/, (_q, r) => r.json({ ok: true }));
    const { base, close } = await serve(app);
    try {
      const cases: [string, string][] = [['POST', '/api/studer/login'], ['POST', '/api/studer/solar'], ['GET', '/api/admin/studer-credentials?station=SV-03'],
        ['GET', '/api/admin/studer-locations'], ['POST', '/api/admin/studer-locations'], ['DELETE', '/api/admin/studer-locations/1']];
      const auth = { Authorization: `Bearer ${issueSessionToken('a', 'viewer')}` };
      for (const [m, p] of cases) {
        expect({ m, p, s: (await fetch(base + p, { method: m })).status }).toEqual({ m, p, s: 401 });
        expect({ m, p, s: (await fetch(base + p, { method: m, headers: auth })).status }).toEqual({ m, p, s: 200 });
      }
    } finally { close(); }
  });
});

describe('vendor session cookies never reach clients', () => {
  test('no res.json payload in server.ts carries a sessionCookie', () => {
    const bodies = [...serverSrc.matchAll(/res\.json\(\{[\s\S]*?\}\);/g)].map((m) => m[0]);
    expect(bodies.length).toBeGreaterThan(5);
    for (const b of bodies) expect(b).not.toMatch(/sessionCookie|activeCookie|Set-Cookie/i);
  });
  test('frontend code does not read or store a vendor session cookie', () => {
    for (const f of ['../../src/components/SolarDashboardView.tsx', '../../src/components/solar/ui.tsx']) {
      expect(readFileSync(new URL(f, import.meta.url), 'utf8')).not.toMatch(/sessionCookie/);
    }
  });
});
