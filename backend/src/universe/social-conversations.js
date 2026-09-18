import { baseHumanResponse, decorate, humanFacts, socialHash } from './social-human.js';
import { SOCIAL_STYLE } from './social-style.js';
const initialized = new WeakSet(),
  queues = new WeakMap();
export function initHumanSocial(db) {
  if (initialized.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS social_conversations(driver_id INTEGER NOT NULL REFERENCES drivers(id) ON DELETE CASCADE,weekend_id INTEGER NOT NULL REFERENCES race_weekends(id) ON DELETE CASCADE,facts_hash TEXT NOT NULL,posts_json TEXT,provider TEXT,status TEXT NOT NULL DEFAULT 'pending',error TEXT,updated_at TEXT,PRIMARY KEY(driver_id,weekend_id));`);
  initialized.add(db);
}
export function remoteSocialEnabled(db) {
  return db.prepare("SELECT value FROM experience_meta WHERE key='social-groq-consent'").get()?.value === 'approved';
}
export function validateConversation(posts, c) {
  if (!Array.isArray(posts) || posts.length !== c.performance.postCount) throw Error('The conversation did not contain the requested number of posts.');
  const cleaned = posts.map((p, i) => {
    if (!['fan', 'driver', 'team', 'pundit'].includes(p.kind) || typeof p.text !== 'string' || p.text.trim().length < 3 || p.text.length > 700) throw Error('Invalid post format.');
    const text = p.text.trim();
    if (/result sheet|spreadsheet|postcode|factory wall|scrapbook|the data|as recorded|the notes|maximum 26|fastest.lap bonus|secret plan|cheat|deliberately let|team orders/i.test(text)) throw Error('The writing repeated stock copy or introduced an unsupported claim.');
    if (c.performance.lateWin && /final straight|last straight/i.test(text)) throw Error('The reaction contradicted the final-corner race note.');
    if (/championship winner|world champion|clinched the title|won the title|championship secured|first.ever win|first career win/i.test(text)) throw Error('An unprovided milestone was introduced.');
    if (!/pit|tyre|tire|safety car|strategy|penalt|crash|spin/i.test(c.race_notes ?? '') && /pit (?:stop|wall|strategy)|safety car|red flag|on (?:softs|hards|mediums)|penalty|team screwed|team ruined/i.test(text)) throw Error('An unrecorded race incident was introduced.');
    const reply = Number.isInteger(p.reply_to) && p.reply_to >= 0 && p.reply_to < i ? p.reply_to : null;
    return {
      kind: p.kind,
      text,
      handle: String(p.handle ?? '').replace(/[^a-zA-Z0-9_]/g, '').slice(0, 36),
      reply_to: reply
    };
  });
  if (new Set(cleaned.map(p => p.text.toLowerCase().replace(/[^a-z0-9]/g, ''))).size !== cleaned.length) throw Error('Repeated posts.');
  if (cleaned.filter(p => p.kind === 'fan').length < Math.ceil(cleaned.length * .7)) throw Error('Too few fan voices.');
  if (cleaned.filter(p => p.reply_to !== null).length < (cleaned.length === 20 ? 3 : 2)) throw Error('Missing conversational replies.');
  if (cleaned.filter(p => p.text.split(/\s+/).length <= 14).length < 3) throw Error('The voices lack short reactions.');
  if (c.gp !== c.fp && c.gp && c.fp && cleaned.filter(p => p.text.includes('P' + c.gp) && p.text.includes('P' + c.fp)).length > 2) throw Error('The same result comparison was repeated.');
  return cleaned;
}
export function driverSocialResponse(db, id, wid) {
  initHumanSocial(db);
  const r = baseHumanResponse(db, id, wid);
  if (!r._context) return r;
  const c = r._context,
    factsHash = socialHash({
      version: 4,
      facts: humanFacts(c)
    }),
    cached = db.prepare('SELECT * FROM social_conversations WHERE driver_id=? AND weekend_id=?').get(Number(id), c.wid);
  const enabled = remoteSocialEnabled(db),
    ready = cached?.facts_hash === factsHash && cached.status === 'ready';
  if (ready) {
    try {
      r.feed = decorate(c, JSON.parse(cached.posts_json), 'ai');
      r.generated_by = 'AI-written fan conversations';
    } catch {}
  }
  r.writing = {
    ready,
    enabled,
    status: ready ? 'ready' : enabled ? cached?.facts_hash === factsHash && cached.status === 'error' ? 'paused' : 'pending' : 'local',
    provider: ready ? cached.provider : null
  };
  if (enabled && !ready && !(cached?.facts_hash === factsHash && cached.status === 'error' && Date.now() - Date.parse(cached.updated_at) < 300000)) enqueue(db, c, factsHash);
  delete r._context;
  return r;
}
function enqueue(db, c, factsHash) {
  let q = queues.get(db);
  if (!q) {
    q = {
      items: [],
      keys: new Set(),
      running: false
    };
    queues.set(db, q);
  }
  const key = c.driver_id + ':' + c.wid + ':' + factsHash;
  if (q.keys.has(key)) return;
  q.keys.add(key);
  q.items.push({
    c,
    factsHash,
    key
  });
  if (!q.running) {
    q.running = true;
    void drain(db, q);
  }
}
async function drain(db, q) {
  try {
    while (q.items.length && remoteSocialEnabled(db)) {
      const jobs = [q.items.shift()];
      if (q.items[0] && q.items[0].c.driver_id !== jobs[0].c.driver_id) jobs.push(q.items.shift());
      for (const j of jobs) db.prepare("INSERT INTO social_conversations(driver_id,weekend_id,facts_hash,status,updated_at) VALUES(?,?,?,'pending',?) ON CONFLICT(driver_id,weekend_id) DO UPDATE SET facts_hash=excluded.facts_hash,status='pending',error=NULL,updated_at=excluded.updated_at").run(j.c.driver_id, j.c.wid, j.factsHash, new Date().toISOString());
      let pause = 6000;
      try {
        const recent = db.prepare("SELECT posts_json FROM social_conversations WHERE status='ready' ORDER BY updated_at DESC LIMIT 4").all().flatMap(r => JSON.parse(r.posts_json)).filter(p => p.kind === 'fan').slice(0, 16).map(p => p.text);
        const content = await callSocialGroq(jobs.map(j => humanFacts(j.c)), recent);
        for (const j of jobs) {
          const row = content.drivers?.find(d => Number(d.driver_id) === j.c.driver_id);
          const posts = validateConversation(row?.posts, j.c);
          db.prepare("UPDATE social_conversations SET posts_json=?,provider='groq',status='ready',error=NULL,updated_at=? WHERE driver_id=? AND weekend_id=? AND facts_hash=?").run(JSON.stringify(posts), new Date().toISOString(), j.c.driver_id, j.c.wid, j.factsHash);
        }
      } catch (e) {
        pause = e.retryAfter ?? 10000;
        for (const j of jobs) db.prepare("UPDATE social_conversations SET status='error',error=?,updated_at=? WHERE driver_id=? AND weekend_id=? AND facts_hash=? AND status!='ready'").run(String(e.message).slice(0, 250), new Date().toISOString(), j.c.driver_id, j.c.wid, j.factsHash);
      }
      for (const j of jobs) q.keys.delete(j.key);
      if (q.items.length) await new Promise(r => {
        const timer = setTimeout(r, Math.min(60000, pause));
        timer.unref?.();
      });
    }
  } finally {
    q.running = false;
  }
}
async function callSocialGroq(drivers, recent) {
  if (!process.env.GROQ_API_KEY) throw Error('Groq is not configured.');
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer ' + process.env.GROQ_API_KEY
    },
    body: JSON.stringify({
      model: 'openai/gpt-oss-120b',
      reasoning_effort: 'low',
      temperature: 1,
      max_completion_tokens: 4500,
      response_format: {
        type: 'json_object'
      },
      messages: [{
        role: 'system',
        content: SOCIAL_STYLE
      }, {
        role: 'user',
        content: JSON.stringify({
          drivers,
          recently_used_lines: recent
        })
      }]
    }),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) {
    const e = Error(response.status === 429 ? 'Writing paused for the provider rate limit.' : 'The writing provider is temporarily unavailable.');
    if (response.status === 429) e.retryAfter = Math.max(6000, Number(response.headers.get('retry-after') ?? 30) * 1000);
    throw e;
  }
  const body = await response.json();
  return JSON.parse(body.choices?.[0]?.message?.content ?? '{}');
}
export function queueLatestSocial(db) {
  if (!remoteSocialEnabled(db)) return;
  const year = db.prepare('SELECT year FROM seasons WHERE is_current=1').get()?.year;
  for (const r of db.prepare('SELECT driver_id FROM driver_team_history WHERE season=?').all(year)) driverSocialResponse(db, r.driver_id);
}
export function generateDriverSocialFeed(db, id, _limit = 20, wid) {
  return driverSocialResponse(db, id, wid).feed;
}
export function generateGridSocialFeed(db, limit = 24) {
  const year = db.prepare('SELECT year FROM seasons WHERE is_current=1').get()?.year;
  return db.prepare('SELECT driver_id FROM driver_team_history WHERE season=? ORDER BY driver_id').all(year).flatMap(r => generateDriverSocialFeed(db, r.driver_id).slice(0, 1)).slice(0, limit);
}
