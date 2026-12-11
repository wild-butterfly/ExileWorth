// ExileWorth's anonymous usage counter.
//
// While ExileWorth is open it sends, every ten minutes:
//   POST /ping {"id": <random id made on first launch>, "platform": "mac"|"windows",
//               "game": "poe1"|"poe2", "version": "0.1.32"}
// Nothing else: no IP address, account, item, league or chat is stored. The id
// is a random UUID with no link to the person or the computer; it only lets
// the counter tell "one copy pinged twice" from "two copies".
//
// GET /stats?key=<STATS_KEY> returns the counts as JSON, and GET /?key=... a
// small page that shows them. STATS_KEY is a Worker secret.

const PLATFORMS = new Set(['mac', 'windows']);
const GAMES = new Set(['poe1', 'poe2']);
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSION = /^\d{1,3}\.\d{1,3}\.\d{1,3}$/;
/** A copy counts as open "now" when it pinged in the last 15 minutes. */
const NOW_WINDOW_MS = 15 * 60 * 1000;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/ping' && request.method === 'POST') return ping(request, env);
    if (url.pathname === '/stats' && request.method === 'GET') {
      if (!authorised(url, env)) return new Response('Forbidden', { status: 403 });
      return json(await stats(env));
    }
    if (url.pathname === '/' && request.method === 'GET') {
      if (!authorised(url, env)) return new Response('Forbidden', { status: 403 });
      return new Response(PAGE, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-store',
        },
      });
    }
    return new Response('Not found', { status: 404 });
  },

  async scheduled(_event, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM seen WHERE last_seen < ?').bind(now - 2 * 86400000),
      env.DB.prepare('DELETE FROM daily WHERE day < ?').bind(day(now - 90 * 86400000)),
    ]);
  },
};

export function parsePing(body) {
  if (!body || typeof body !== 'object') return null;
  const { id, platform, game, version } = body;
  if (typeof id !== 'string' || !ID.test(id)) return null;
  if (!PLATFORMS.has(platform) || !GAMES.has(game)) return null;
  if (typeof version !== 'string' || !VERSION.test(version)) return null;
  return { id, platform, game, version };
}

async function ping(request, env) {
  if ((request.headers.get('content-length') ?? '0') > 512)
    return new Response(null, { status: 413 });
  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const entry = parsePing(body);
  if (!entry) return new Response(null, { status: 400 });
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO seen (id, platform, game, version, last_seen) VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (id) DO UPDATE SET platform = ?2, game = ?3, version = ?4, last_seen = ?5`,
    ).bind(entry.id, entry.platform, entry.game, entry.version, now),
    env.DB.prepare(
      'INSERT OR IGNORE INTO daily (day, id, platform) VALUES (?, ?, ?)',
    ).bind(day(now), entry.id, entry.platform),
  ]);
  return new Response(null, { status: 204 });
}

async function stats(env) {
  const now = Date.now();
  const [open, today, days, versions] = await env.DB.batch([
    env.DB.prepare(
      'SELECT platform, game, COUNT(*) AS n FROM seen WHERE last_seen >= ? GROUP BY platform, game',
    ).bind(now - NOW_WINDOW_MS),
    env.DB.prepare(
      'SELECT platform, COUNT(*) AS n FROM daily WHERE day = ? GROUP BY platform',
    ).bind(day(now)),
    env.DB.prepare(
      'SELECT day, platform, COUNT(*) AS n FROM daily WHERE day >= ? GROUP BY day, platform ORDER BY day',
    ).bind(day(now - 29 * 86400000)),
    env.DB.prepare(
      'SELECT platform, version, COUNT(*) AS n FROM seen WHERE last_seen >= ? GROUP BY platform, version ORDER BY n DESC',
    ).bind(now - 86400000),
  ]);
  const zero = () => ({ mac: 0, windows: 0 });
  const result = {
    updatedAt: new Date(now).toISOString(),
    now: zero(),
    nowByGame: { poe1: 0, poe2: 0 },
    today: zero(),
    last30Days: [],
    versionsToday: versions.results,
  };
  for (const row of open.results) {
    result.now[row.platform] += row.n;
    result.nowByGame[row.game] += row.n;
  }
  for (const row of today.results) result.today[row.platform] = row.n;
  const byDay = new Map();
  for (const row of days.results) {
    if (!byDay.has(row.day)) byDay.set(row.day, { day: row.day, ...zero() });
    byDay.get(row.day)[row.platform] = row.n;
  }
  result.last30Days = [...byDay.values()];
  return result;
}

function authorised(url, env) {
  return Boolean(env.STATS_KEY) && url.searchParams.get('key') === env.STATS_KEY;
}

function day(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

function json(value) {
  return new Response(JSON.stringify(value, null, 2), {
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });
}

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>ExileWorth users</title><style>
body{font:15px system-ui,sans-serif;background:#141213;color:#eee;margin:0;padding:24px}
h1{font-size:18px;margin:0 0 16px}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;max-width:760px}
.card{background:#1f1b1c;border-radius:10px;padding:14px}.n{font-size:34px;font-weight:700}.l{color:#aaa;font-size:13px}
table{border-collapse:collapse;margin-top:20px}td,th{padding:4px 14px 4px 0;text-align:left}th{color:#aaa;font-weight:500}
.muted{color:#888;font-size:12px;margin-top:16px}</style></head><body>
<h1>ExileWorth users</h1><div class="grid" id="cards"></div><table id="days"></table>
<p class="muted" id="when"></p><script>
const key=new URLSearchParams(location.search).get('key');
async function load(){const s=await (await fetch('/stats?key='+encodeURIComponent(key))).json();
const c=(n,l)=>'<div class="card"><div class="n">'+n+'</div><div class="l">'+l+'</div></div>';
document.getElementById('cards').innerHTML=c(s.now.mac+s.now.windows,'Using it right now')+c(s.now.mac,'Mac right now')+
c(s.now.windows,'Windows right now')+c(s.nowByGame.poe2,'On PoE 2 right now')+c(s.today.mac,'Mac today')+c(s.today.windows,'Windows today');
document.getElementById('days').innerHTML='<tr><th>Day (UTC)</th><th>Mac</th><th>Windows</th></tr>'+
s.last30Days.slice().reverse().map(d=>'<tr><td>'+d.day+'</td><td>'+d.mac+'</td><td>'+d.windows+'</td></tr>').join('');
document.getElementById('when').textContent='Updated '+new Date(s.updatedAt).toLocaleTimeString()+'. "Right now" means open in the last 15 minutes. Refreshes every minute.';}
load();setInterval(load,60000);</script></body></html>`;
