const clean = text => String(text ?? '').normalize('NFKC').replace(/[‐‑–—]/g, '-');
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function driverAliases(drivers) {
  const aliases = new Map();
  for (const d of drivers) for (const name of [d.name, d.name.split(' ')[0], d.name.split(' ').at(-1)]) {
    const key = name.toLowerCase();
    const ids = aliases.get(key) ?? new Set();
    ids.add(d.driver_id);
    aliases.set(key, ids);
  }
  return [...aliases].filter(([, ids]) => ids.size === 1).map(([name, ids]) => ({
    name,
    id: [...ids][0]
  })).sort((a, b) => b.name.length - a.name.length);
}
export function extractWinningPass({
  notes = '',
  report = '',
  drivers,
  lapCount
}) {
  const aliases = driverAliases(drivers),
    flags = [],
    candidates = [];
  const winner = drivers.find(d => d.finish === 1 && !d.dnf);
  for (const [source, text] of [['race notes', notes], ['race report', report]]) {
    const sentences = clean(text).split(/(?<=[.!?])\s+|\n+/).filter(Boolean);
    for (const sentence of sentences) {
      if (/\b(?:would|could|might|almost|nearly|failed to|tried to|attempted to|did not|didn't|unable to)\b/i.test(sentence)) continue;
      const finalLap = /\b(?:final|last)[ -]lap\b/i.test(sentence);
      const numbered = sentence.match(/\blap\s+(\d+)\b/i);
      if (!finalLap && !numbered) continue;
      const lap = finalLap ? lapCount : Number(numbered[1]);
      if (lap < 1 || lap > lapCount) {
        flags.push(`Ignored an out-of-range pass in ${source}: ${sentence}`);
        continue;
      }
      let pair = null;
      for (const a of aliases) {
        for (const b of aliases) {
          if (a.id === b.id) continue;
          const direct = new RegExp(`\\b${escape(a.name)}\\b\\s+(?:(?:finally|then|also|eventually|successfully)\\s+)*(?:overtook|overtakes|passed|passes|got past|moved past)\\s+${escape(b.name)}\\b`, 'i');
          const passive = new RegExp(`\\b${escape(b.name)}\\b\\s+was\\s+(?:overtaken|passed)\\s+by\\s+${escape(a.name)}\\b`, 'i');
          if (direct.test(sentence) || passive.test(sentence)) {
            pair = {
              ahead: a.id,
              behind: b.id
            };
            break;
          }
        }
        if (pair) break;
      }
      if (!pair) continue;
      const runner = drivers.find(d => d.driver_id === pair.behind);
      const winning = /\b(?:to (?:take|claim|snatch|secure) (?:the )?(?:win|victory|lead)|for (?:the )?(?:win|victory|lead)|winning pass)\b/i.test(sentence) || finalLap && pair.ahead === winner?.driver_id && runner?.finish === 2;
      if (!winning) continue;
      if (pair.ahead !== winner?.driver_id || runner?.dnf || finalLap && runner?.finish !== 2) {
        flags.push(`A winning-pass claim in ${source} conflicts with the saved result and was not used: ${sentence}`);
        continue;
      }
      if (lap === 1 && runner.grid !== 1) {
        flags.push(`The lap-one pass in ${source} cannot establish the previous lap's leader without contradicting the starting grid.`);
        continue;
      }
      candidates.push({
        ...pair,
        lap,
        source,
        phase: /\b(?:final|last) (?:turn|corner)\b/i.test(sentence) ? 'final corner' : 'end of lap',
        text: sentence
      });
    }
  }
  const notePasses = candidates.filter(c => c.source === 'race notes');
  const preferred = notePasses.length ? notePasses : candidates;
  const event = preferred[0] ?? null;
  for (const c of candidates) if (event && (c.lap !== event.lap || c.ahead !== event.ahead || c.behind !== event.behind)) flags.push(`Conflicting ${c.source} pass was not applied; ${event.source} takes priority: ${c.text}`);
  return {
    event,
    flags,
    reportReviewed: !!report
  };
}
export function anchorWinningPass(order, event, lap, lapCount) {
  if (!event || lap === 0 || lap === lapCount) return order;
  const winner = order.find(d => d.driver_id === event.ahead),
    leader = order.find(d => d.driver_id === event.behind);
  if (!winner || !leader) return order;
  const others = order.filter(d => d !== winner && d !== leader);
  if (lap === event.lap - 1) return [leader, winner, ...others];
  if (lap >= event.lap) return [winner, ...order.filter(d => d !== winner)];
  const wi = order.indexOf(winner),
    li = order.indexOf(leader);
  if (wi < li) {
    const out = [...order];
    out[wi] = leader;
    out[li] = winner;
    return out;
  }
  return order;
}
