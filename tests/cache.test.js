import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startStack, signIn } from './helpers.js';

let stack, cookie;
const get = path => fetch(`${stack.base}${path}`, { headers: { Cookie: cookie } });
before(async () => { stack = await startStack({ TABLE_TTL_MS: '200' }); cookie = await signIn(stack.base); });
after(async () => { await stack?.stop(); });

test('cache: past its fresh time, the last result is served at once while TMR fails', async () => {
  const first = await get('/api/dashboard?dateRange=7');
  assert.equal(first.status, 200);
  const before = await first.json();
  await new Promise(r => setTimeout(r, 300)); // older than the 200 ms fresh time
  await stack.failNext(500, 'TMR down', 50);
  const t0 = Date.now();
  const second = await get('/api/dashboard?dateRange=7');
  assert.equal(second.status, 200, 'stale data, not an error');
  assert.ok(Date.now() - t0 < 1000, 'answered without waiting on TMR');
  assert.deepEqual(await second.json(), before);
  await new Promise(r => setTimeout(r, 300));
  assert.match(stack.logs(), /background refresh of brand_.* failed/);
  await stack.failNext(200, '', 0);
});

test('cache: a background refresh replaces the stale copy when TMR is back', async () => {
  await new Promise(r => setTimeout(r, 300));
  const n = (await stack.tmrRequests()).length;
  await get('/api/dashboard?dateRange=7');          // stale: served, refresh starts
  await new Promise(r => setTimeout(r, 500));
  assert.ok((await stack.tmrRequests()).length > n, 'refresh queried TMR');
});

test('warmer: the default view is loaded before anyone visits', async () => {
  const warm = await startStack({ WARM_CACHE: 'true', WARM_DELAY_MS: '50' });
  try {
    for (let i = 0; i < 50 && (await warm.tmrRequests()).length < 8; i++) await new Promise(r => setTimeout(r, 100));
    await new Promise(r => setTimeout(r, 300));
    const warmed = (await warm.tmrRequests()).length;
    assert.ok(warmed >= 8, `warmer queried TMR (${warmed})`);
    const c = await signIn(warm.base);
    const g = p => fetch(`${warm.base}${p}`, { headers: { Cookie: c } });
    const t0 = Date.now();
    for (const p of ['/api/dashboard?dateRange=7', '/api/goals?dateRange=7&trend=1', '/api/commerce?dateRange=7', '/api/commerce/monthly']) {
      assert.equal((await g(p)).status, 200, p);
    }
    assert.ok(Date.now() - t0 < 1000, 'answered from the warmed cache');
    assert.equal((await warm.tmrRequests()).length, warmed, 'no new TMR requests for the first visit');
  } finally { await warm.stop(); }
});
