'use strict';
/* Checks LinkedIn management clients: the brief, learning a writing style, the ghostwriter draft prompt and the LinkedIn-only calendar.
   Uses a fake AI on this machine. Usage: node test-linkedin.js  (or M1_PGLITE=1 node test-linkedin.js) */
const http = require('http'), os = require('os'), fs = require('fs'), path = require('path'), assert = require('assert');
const { spawn } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let n = 0; const ok = s => console.log('  ok ' + (++n) + '. ' + s);
const AI = 3812;
let seen = [];
const ai = http.createServer((req, res) => {
  let raw = ''; req.on('data', d => raw += d); req.on('end', () => {
    const b = JSON.parse(raw || '{}'), c = b.messages[0].content, text = Array.isArray(c) ? c.map(x => x.text || '').join('') : c;
    seen.push(text); let out = { ok: 1 };
    if (text.includes('studies how one person writes')) out = { notes: '- Short punchy lines\n- Opens with a bold claim\n- No emoji' };
    else if (text.includes('Plan LinkedIn posts')) out = [{ date: '2026-12-15', platform: 'Instagram', type: 'reel', pillar: 'Opinion', topic: 'Most startups hire a CFO two years too late' }, { date: '2026-12-16', platform: 'LinkedIn', type: 'carousel', pillar: 'How-to', topic: 'Five numbers every founder should know weekly' }];
    else if (text.includes('LinkedIn ghostwriter')) out = { visual: 'Text-only post', caption: 'Most founders look at revenue.\n\nI look at burn.', hashtags: '', cta: 'What number do you check first?', summary: 'Wrote it.' };
    else if (text.includes('content calendar')) out = [{ date: '2026-12-15', platform: 'Instagram', type: 'reel', pillar: 'X', topic: 'Company idea' }];
    else if (text.includes('senior content strategist')) out = { visual: 'v', caption: 'company caption', hashtags: '#a', cta: 'c', summary: 's' };
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify(out) }] }));
  });
});
async function start(port, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'm1li-'));
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], { env: Object.assign({}, process.env, { PORT: String(port), DATA_DIR: dir, BASE_PATH: '', ADMIN_EMAIL: 'o@x.test', ADMIN_PASSWORD: 'long-password-123', AI_MODE: 'mock', ANTHROPIC_API_KEY: '', UPSTASH_REDIS_REST_URL: '', KV_REST_API_URL: '', IG_ACCESS_TOKEN: '', FAL_KEY: '', COMFYUI_URL: '' }, env), stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', d => log += d); child.stderr.on('data', d => log += d);
  for (let i = 0; i < 80 && !log.includes('running'); i++) await sleep(100);
  assert(log.includes('running'), 'server did not start: ' + log);
  let cookie = '';
  const call = async (m, p, b) => {
    const r = await fetch('http://127.0.0.1:' + port + p, { method: m, headers: { 'content-type': 'application/json', 'x-m1': '1', cookie }, body: b === undefined ? undefined : JSON.stringify(b) });
    const sc = r.headers.get('set-cookie'); if (sc && sc.startsWith('m1s=')) cookie = sc.split(';')[0];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
  let st = 0; for (let i = 0; i < 60 && st !== 200; i++) { st = (await call('POST', '/api/login', { email: 'o@x.test', password: 'long-password-123' })).status; if (st !== 200) await sleep(250); }
  assert.equal(st, 200);
  return { child, call };
}
const SAMPLES = 'Most founders look at revenue first. Wrong number.\n\nI look at burn. Every Monday.\n\nHere is why it matters more than you think when you are raising your next round and every week counts.\n\n\nHiring a CFO too late is the most expensive mistake I see. Not too early. Too late.\n\nBy the time the board asks, you are already behind and the numbers tell a story you did not choose.';
const LI = { mode: 'linkedin', name: 'Asha Rao', liRole: 'Founder, Northstar Finance', website: 'https://northstar.example', liWho: 'Fractional CFO for funded SaaS startups, 20 to 150 people. Buyer: founder or CEO.', liStyle: SAMPLES, liStyleNotes: '', liDiff: 'Ex-VC, so she knows what boards ask.', liWins: 'A Series A SaaS company extended runway by 9 months after we rebuilt their model.', liSources: 'Podcast: Burn rate basics. Key idea: weekly cash review.', liUse: 'runway, keep it simple', liAvoid: 'synergy, hustle', liGoals: 'Goal: 3 inbound calls a month. Boundary: never name clients.', pillars: '', postsPerWeek: 3, platforms: ['Instagram'], reelsPerWeek: 4 };
(async () => {
  await new Promise(r => ai.listen(AI, r));
  const demo = await start(3821, {});
  const live = await start(3822, { AI_MODE: '', AI_PROVIDER: 'anthropic', AI_API_KEY: 'k', AI_BASE_URL: 'http://127.0.0.1:' + AI });
  try {
    let r = await demo.call('POST', '/api/clients', LI); assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.mode, 'linkedin'); assert.deepEqual(r.json.platforms, ['LinkedIn']); assert.equal(r.json.reelsPerWeek, 0);
    assert.equal(r.json.liWho, LI.liWho); assert.equal(r.json.liAvoid, 'synergy, hustle'); assert.equal(r.json.liStyle, SAMPLES); ok('a LinkedIn client is saved with all seven brief answers, LinkedIn only, no reels');
    r = await demo.call('POST', '/api/clients', { name: 'Cafe', platforms: ['Instagram'] }); assert.equal(r.json.mode, undefined); ok('a normal company client is unchanged');
    r = await demo.call('POST', '/api/li-style', { samples: 'too short' }); assert.equal(r.status, 400); ok('learning a style needs a few real posts');
    r = await demo.call('POST', '/api/li-style', { samples: SAMPLES }); assert.equal(r.status, 200); assert(/Demo analysis/.test(r.json.liStyleNotes) && /No emoji/.test(r.json.liStyleNotes)); ok('demo mode gives basic style notes');

    r = await live.call('POST', '/api/clients', LI); const cl = r.json.id;
    seen = []; r = await live.call('POST', '/api/li-style', { samples: SAMPLES }); assert.equal(r.json.liStyleNotes, '- Short punchy lines\n- Opens with a bold claim\n- No emoji');
    assert(/Hiring a CFO too late/.test(seen[0]) && /never do/.test(seen[0])); ok('the AI studies the pasted posts and returns style notes');
    await live.call('PUT', `/api/clients/${cl}`, { liStyleNotes: r.json.liStyleNotes });
    seen = []; r = await live.call('POST', `/api/clients/${cl}/calendar`, { start: '2026-12-14', weeks: 1, posts: 3, reels: 5 }); assert.equal(r.status, 200, JSON.stringify(r.json));
    const p = seen[0]; assert(/Plan LinkedIn posts/.test(p) && /3 LinkedIn posts/.test(p) && /ideal client/.test(p) && /Never plan a story that is not in the client wins/.test(p));
    r = await live.call('GET', '/api/state'); const its = r.json.items.filter(i => i.clientId === cl);
    assert.equal(its.length, 2); assert(its.every(i => i.platform === 'LinkedIn')); assert.deepEqual(its.map(i => i.type).sort(), ['carousel', 'post']); ok('the calendar plans LinkedIn posts only, and a reel the AI suggests becomes a LinkedIn post');
    const it = its.find(i => i.type === 'post');
    seen = []; r = await live.call('POST', `/api/items/${it.id}/draft`, {}); assert.equal(r.status, 200, JSON.stringify(r.json));
    const d = seen[0];
    assert(/LinkedIn ghostwriter/.test(d) && /first person/.test(d)); assert(/Hiring a CFO too late/.test(d) && /Opens with a bold claim/.test(d)); assert(/never use these\): synergy, hustle/.test(d));
    assert(/extended runway by 9 months/.test(d) && /Never invent numbers, clients/.test(d) && /never name clients/.test(d) && /Burn rate basics/.test(d) && /Ex-VC/.test(d));
    assert(/thrilled to announce/.test(d)); ok('the draft prompt writes as the client in their style, with their wins, sources, words, banned words, goals and boundaries');
    r = await live.call('GET', '/api/state'); assert.equal(r.json.items.find(i => i.id === it.id).content.caption, 'Most founders look at revenue.\n\nI look at burn.'); ok('the LinkedIn draft is saved on the item');
    const car = its.find(i => i.type === 'carousel'); seen = []; await live.call('POST', `/api/items/${car.id}/draft`, {}); assert(/document carousel/.test(seen[0]) && /Slide 1 is the hook/.test(seen[0])); ok('a carousel gets a document-carousel brief');
    r = await live.call('POST', '/api/clients', { name: 'Cafe', platforms: ['Instagram'], voice: 'warm' }); const co = r.json.id;
    r = await live.call('POST', '/api/items', { clientId: co, date: '2026-12-20', platform: 'Instagram', type: 'post', topic: 'Coffee' });
    seen = []; await live.call('POST', `/api/items/${r.json.id}/draft`, {}); assert(/senior content strategist/.test(seen[0]) && !/ghostwriter/.test(seen[0])); ok('company clients still get the normal prompt');
    r = await live.call('PUT', `/api/clients/${cl}`, { mode: 'company', platforms: ['Instagram'] }); assert.equal(r.json.mode, 'company'); assert.deepEqual(r.json.platforms, ['Instagram']); ok('a client can be switched back to company mode');
  } finally { [demo, live].forEach(x => x.child.kill()); ai.close(); }
  console.log('\nAll ' + n + ' LinkedIn checks passed.');
})().catch(e => { console.error('FAILED:', e); process.exit(1); });
