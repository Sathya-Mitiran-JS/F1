const get = (db, q, ...p) => db.prepare(q).get(...p);
function strHash(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < String(s).length; i++) {
    h ^= String(s).charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
const MOODS = [{
  kw: /aggress|fearless|ruthless|attack/i,
  mood: 'Aggressor',
  hue: 0
}, {
  kw: /calm|cool|ice|measured|composed/i,
  mood: 'Ice-Cool',
  hue: 205
}, {
  kw: /charismatic|showman|fan|popular|flamboyant/i,
  mood: 'Showman',
  hue: 285
}, {
  kw: /determined|relentless|fighter|grit|resilient/i,
  mood: 'Fighter',
  hue: 25
}, {
  kw: /analytic|cerebral|precise|engineer|methodic/i,
  mood: 'The Professor',
  hue: 160
}, {
  kw: /wild|maverick|unpredictable|rebel/i,
  mood: 'Maverick',
  hue: 315
}, {
  kw: /young|rookie|prodigy|wonderkid|raw/i,
  mood: 'Rising Star',
  hue: 50
}];
function hslToHex(h, s, l) {
  s /= 100;
  l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  const to = x => Math.round(255 * x).toString(16).padStart(2, '0');
  return `#${to(f(0))}${to(f(8))}${to(f(4))}`;
}
export function computeTheme(db, driverId) {
  const prof = get(db, 'SELECT personality, epithet, career_arc FROM driver_profiles WHERE driver_id = ?', driverId) ?? {};
  const text = `${prof.personality || ''} ${prof.epithet || ''} ${prof.career_arc || ''}`;
  const cur = get(db, 'SELECT year FROM seasons WHERE is_current = 1')?.year;
  const teamColor = get(db, `SELECT t.color_primary c FROM driver_team_history dth JOIN teams t ON t.id = dth.team_id
    WHERE dth.driver_id = ? ${cur != null ? 'AND dth.season <= ?' : ''} ORDER BY dth.season DESC LIMIT 1`, ...(cur != null ? [driverId, cur] : [driverId]))?.c || '#888888';
  let m = MOODS.find(x => x.kw.test(text));
  if (!m) {
    const hue = strHash(text || String(driverId)) % 360;
    m = {
      mood: 'Enigmatic',
      hue
    };
  }
  const accent = hslToHex(m.hue, 72, 56);
  return {
    accent,
    team_color: teamColor,
    mood: m.mood,
    gradient: `linear-gradient(135deg, ${accent} 0%, ${teamColor} 100%)`
  };
}
