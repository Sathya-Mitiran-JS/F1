const words = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  thirteenth: 13,
  fourteenth: 14,
  fifteenth: 15,
  sixteenth: 16,
  seventeenth: 17,
  eighteenth: 18,
  nineteenth: 19,
  twentieth: 20
};
const amounts = {
  five: 5,
  ten: 10,
  fifteen: 15,
  twenty: 20,
  thirty: 30
};
const token = `(?:\\bP\\s*\\d{1,2}\\b|\\bposition\\s*\\d{1,2}\\b|\\b\\d{1,2}(?:st|nd|rd|th)\\b|\\b(?:${Object.keys(words).join('|')})\\b)`;
const number = s => words[s.toLowerCase()] ?? Number(s.match(/\d+/)?.[0]);
export function penaltySeconds(text) {
  const match = text.match(/\b(\d+(?:\.\d+)?|five|ten|fifteen|twenty|thirty)[ -]*(?:s\b|secs?\b|seconds?\b)(?:[ -]*time)?[ -]*penalt/i) ?? text.match(/penalt(?:y|ies)\s*(?:of |was |: )?(\d+(?:\.\d+)?|five|ten|fifteen|twenty|thirty)[ -]*(?:s\b|secs?\b|seconds?\b)/i);
  return match ? amounts[match[1].toLowerCase()] ?? Number(match[1]) : null;
}
export function penaltyPositionChange(text, fieldSize) {
  if (!/penalt/i.test(text) || /\b(?:grid penalty|grid.drop|places? (?:grid )?penalty|rescinded|overturned|cancelled)\b/i.test(text)) return null;
  const mentions = [...text.matchAll(new RegExp(token, 'ig'))].map(m => ({
    position: number(m[0]),
    start: m.index,
    end: m.index + m[0].length
  }));
  const valid = p => p > 0 && p <= fieldSize;
  const result = [];
  for (let i = 0; i < mentions.length - 1; i++) {
    const a = mentions[i],
      b = mentions[i + 1],
      between = text.slice(a.end, b.start),
      prefix = text.slice(Math.max(0, a.start - 65), a.start);
    if (/(?:qualif\w*|started|starting|grid|lap)\s*(?:in |from |position )?$/i.test(prefix)) continue;
    const tail = text.slice(b.end, b.end + 70);
    const explicitOrder = /\bbefore\b.*penalt/i.test(between) && /\bafter\b/i.test(tail) || /\bafter\b.*penalt/i.test(between) && /\bbefore\b/i.test(tail);
    const transition = explicitOrder || /\b(?:became|become|ended up|classified|demot\w*|relegat\w*|drop\w*|went|moved|fell|down to|to|from|instead of)\b|→|->/i.test(between);
    if (!transition || /\b(?:lap|laps|started|qualified)\b/i.test(between)) continue;
    if (/\b(?:served|serving|pit stop|pitlane|pit lane)\b/i.test(text) && !/(?:crossed|finished|classification|classified|after the (?:flag|race))/i.test(text)) continue;
    const reversed = /\b(?:from|before|originally|on.track|across the line)\b/i.test(between) && /\b(?:after|classified|classification|demoted|relegated)\s*(?:in |as |to )?$/i.test(prefix) || /\bafter\b.*penalt/i.test(between) && /\bbefore\b/i.test(tail);
    const from = reversed ? b.position : a.position,
      to = reversed ? a.position : b.position;
    if (valid(from) && valid(to) && from !== to) result.push({
      on_track_finish: from,
      classified_finish: to
    });
  }
  if (!result.length) {
    const p = token;
    const on = text.match(new RegExp(`(?:crossed (?:the )?line|finished|on.track(?: finish)?|originally|was)\\s*(?:in )?(${p})`, 'i'));
    const official = text.match(new RegExp(`(?:classified|classification|demoted|relegated|became|dropped)\\s*(?:in |as |to )?(${p})`, 'i'));
    if (on && official && valid(number(on[1])) && valid(number(official[1])) && number(on[1]) !== number(official[1])) result.push({
      on_track_finish: number(on[1]),
      classified_finish: number(official[1])
    });
  }
  const unique = [...new Map(result.map(r => [`${r.on_track_finish}:${r.classified_finish}`, r])).values()];
  return unique.length === 1 ? {
    ...unique[0],
    seconds: penaltySeconds(text)
  } : null;
}
export function ownedNotePassages(raw, aliases) {
  const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const names = aliases.map(a => escape(a.name)).join('|');
  const subject = new RegExp(`\\b(${names})\\b(?:['’]s)?\\s*(?=(?:[:—-]|P\\s*\\d|(?:crashed|crashes|retired|retires|spun|finished|finishes|crossed|was|is|went|received|got|had|suffered|lost|reached|led|took|dropped|ended|came|qualified|started|penalty|would|could|almost|did|from)\\b))`, 'ig');
  const out = [];
  for (const paragraph of String(raw).split(/\n\s*\n/)) {
    const hits = [...paragraph.matchAll(subject)];
    for (let i = 0; i < hits.length; i++) {
      const hit = hits[i],
        id = aliases.find(a => a.name === hit[1].toLowerCase()).id;
      const prefix = paragraph.slice(0, hit.index),
        includePrefix = i === 0 && !new RegExp(`\\b(?:${names})\\b`, 'i').test(prefix);
      const text = paragraph.slice(includePrefix ? 0 : hit.index, hits[i + 1]?.index ?? paragraph.length).trim();
      if (out.at(-1)?.id === id && out.at(-1).paragraph === paragraph) out.at(-1).text += ' ' + text;else out.push({
        id,
        text,
        paragraph
      });
    }
  }
  return out;
}
