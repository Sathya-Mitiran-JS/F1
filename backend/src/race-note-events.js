import { penaltyPositionChange, penaltySeconds, ownedNotePassages } from './penalty-facts.js';
import { finishGap, continuedCrash, extraEventSummary } from './finish-note-facts.js';
export const NOTE_INTERPRETATION_VERSION = 3;
const clean = s => String(s ?? '').normalize('NFKC').replace(/[‐‑–—]/g, '-');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ordinals = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10
};
const position = '(?:P\\s*\\d{1,2}\\b|\\d{1,2}(?:st|nd|rd|th)\\b|' + Object.keys(ordinals).join('|') + ')';
const number = s => ordinals[s?.toLowerCase()] ?? Number(s?.match(/\d+/)?.[0]);
const valid = (p, max) => Number.isInteger(p) && p > 0 && p <= max;
const mechanicalPattern = /(?:(?:front |rear )?wing|engine|gearbox|brake|suspension|hydraulic|electrical|power unit|tyre|tire) (?:failure|failed|broke|broke off|blew)|(?:failure|failed) (?:of |on )?(?:(?:the|his) )?(?:(?:front|rear) )?(?:wing|engine|gearbox|brakes|suspension)|mechanical (?:failure|issue)|puncture/i;
const mechanicalReason = /wing|engine|gearbox|mechanical|hydraulic|power unit|electrical|reliability|brake failure|suspension failure|puncture/i;
export function isMechanicalReason(reason) {
  return mechanicalReason.test(reason ?? '');
}
function aliasesFor(drivers) {
  const names = new Map();
  for (const d of drivers) for (const alias of [d.name, d.name?.split(' ')[0], d.name?.split(' ').at(-1)].filter(Boolean)) {
    const key = alias.toLowerCase(),
      ids = names.get(key) ?? new Set();
    ids.add(d.driver_id);
    names.set(key, ids);
  }
  return [...names].filter(([, ids]) => ids.size === 1).map(([name, ids]) => ({
    name,
    id: [...ids][0]
  })).sort((a, b) => b.name.length - a.name.length);
}
export function extractRaceNoteEvents({
  notes = '',
  report = '',
  drivers = [],
  lapCount = null,
  fieldSize = drivers.length > 1 ? drivers.length : 30
}) {
  const aliases = aliasesFor(drivers),
    events = [],
    flags = [];
  if (!aliases.length) return {
    events,
    flags
  };
  for (const [source, raw] of [['race notes', notes], ['race report', report]]) {
    for (const {
      id,
      text
    } of ownedNotePassages(clean(raw), aliases)) {
      const d = drivers.find(d => d.driver_id === id);
      if (/\b(?:would|could|might|almost|nearly|did not|didn't|not a|no failure|no penalty|avoided|if he|rescinded|overturned|cancelled)\b/i.test(text)) continue;
      const put = event => {
        const prior = events.find(e => e.driver_id === id && e.kind === event.kind);
        const value = {
          ...event,
          driver_id: id,
          name: d.name,
          source,
          text,
          id: `${event.kind}-${id}`
        };
        if (prior) {
          if (JSON.stringify([prior.lap, prior.position, prior.on_track_finish, prior.classified_finish, prior.cause, prior.seconds]) !== JSON.stringify([value.lap, value.position, value.on_track_finish, value.classified_finish, value.cause, value.seconds])) flags.push(`Conflicting ${source} detail for ${d.name}; the first ${prior.source} event is retained.`);
          return;
        }
        events.push(value);
      };
      if (d.dnf && /\b(?:crashed|retired|spun|failure|failed|broke|puncture|out of the race)\b/i.test(text)) {
        const finalLap = /\b(?:last|final)[ -]lap\b/i.test(text),
          lm = text.match(/\blap\s*(\d+)\b/i);
        const lap = finalLap ? lapCount : lm ? Number(lm[1]) : null;
        if (lap != null && (!Number.isInteger(lap) || lap < 1 || lapCount && lap > lapCount)) {
          flags.push(`Retirement lap for ${d.name} is outside this race's lap count; check the notes or race length.`);
          continue;
        }
        const at = text.match(new RegExp(`(?:while (?:running|in)|running (?:in )?|crashed (?:out )?from|retired from|from|in position)\\s*(${position})`, 'i'));
        const reached = text.match(new RegExp(`(?:after (?:having )?(?:reached|reaching)|(?:had )?reached|up to)\\s*(${position})`, 'i'));
        const leading = /\b(?:while leading|from the lead|crashed out of the lead)\b/i.test(text);
        const p = number(at?.[1] ?? reached?.[1]),
          knownPosition = leading ? 1 : valid(p, fieldSize) ? p : null;
        const mechanical = mechanicalPattern.test(text) || isMechanicalReason(d.dnf_reason);
        const cause = mechanicalPattern.exec(text)?.[0] ?? (mechanical ? d.dnf_reason : null);
        put({
          kind: 'retirement',
          lap,
          final_lap: finalLap,
          position: knownPosition,
          position_context: at || leading ? 'at retirement' : reached ? 'reached before retirement' : null,
          mechanical,
          cause: cause ?? d.dnf_reason ?? null,
          phase: finalLap ? 'final lap' : 'retirement'
        });
      }
      if (source === 'race notes' && !d.dnf) {
        const change = continuedCrash(text, lapCount, fieldSize);
        if (change && lapCount && change.lap === lapCount && (d.finish ?? d.finishing_position ?? d.fp) !== change.to_position && !/penalty/i.test(text)) flags.push(d.name + ': the final-lap crash position conflicts with the saved finish.');else if (change) {
          const mechanical = mechanicalPattern.test(text) || isMechanicalReason(d.dnf_reason);
          put({
            kind: 'position_change',
            ...change,
            mechanical,
            cause: mechanicalPattern.exec(text)?.[0] ?? (/spun/i.test(text) ? 'a spin' : 'a crash')
          });
        }
        const gap = finishGap(text);
        if (gap) {
          if (gap.seconds <= 0 || gap.seconds > 3600 || gap.on_track_finish < 1 || gap.on_track_finish > fieldSize || gap.reference_position < 1 || gap.reference_position > fieldSize) flags.push(d.name + ': finishing gap is outside the supported range.');else if (!(gap.direction === 'ahead of' && gap.on_track_finish === 1 && gap.reference_position === 2 || gap.direction === 'behind' && gap.reference_position === 1 && gap.on_track_finish > 1)) flags.push(d.name + ': use a winner gap ahead of P2, or a finisher gap behind P1.');else put({
            kind: 'finish_gap',
            lap: lapCount,
            phase: 'finish',
            ...gap
          });
        } else if (/(?:finished|crossed the line).*?(?:ahead of|behind)/i.test(text)) flags.push(d.name + ': finish gap not understood. Use "finished P1 on track, 40 seconds ahead of P2" or "finished P2 on track, 40 seconds behind P1".');
      }
      if (!d.dnf && /\bpenalt(?:y|ies)\b/i.test(text) && !/\bgrid penalty\b/i.test(text)) {
        if (source === 'race report' && events.some(e => e.driver_id === id && e.source === 'race notes' && e.kind.startsWith('penalty'))) continue;
        const change = penaltyPositionChange(text, fieldSize),
          saved = d.finish ?? d.finishing_position ?? d.fp;
        if (!change) {
          if (source === 'race notes') {
            put({
              kind: 'penalty_notice',
              lap: null,
              phase: 'penalty',
              classified_finish: saved ?? null,
              seconds: penaltySeconds(text)
            });
            flags.push(`${d.name}: penalty recognized, but the before-and-after finishing positions are unclear. Add the on-track finish and classification to anchor the trace.`);
          }
          continue;
        }
        if (saved != null && change.classified_finish !== saved) {
          flags.push(`The penalty note classifies ${d.name} P${change.classified_finish}, but the saved result is P${saved}. The conflicting penalty has not been applied.`);
          continue;
        }
        put({
          kind: 'penalty',
          lap: null,
          phase: 'classification',
          ...change
        });
      }
      if (source === 'race notes' && /crashed|retired|wing failure/i.test(text) && !events.some(e => e.driver_id === id)) flags.push(`${d.name}: incident mentioned but no retirement anchor was established. Check that the saved DNF status, position and lap agree with this note.`);
    }
  }
  for (const d of drivers) {
    if (d.dnf || !/penalt/i.test(d.dnf_reason ?? '') || /\b(?:no|not|without|rescinded|overturned|cancelled)\b/i.test(d.dnf_reason ?? '') || events.some(e => e.driver_id === d.driver_id && e.kind.startsWith('penalty'))) continue;
    if (/grid penalty/i.test(d.dnf_reason)) continue;
    const change = penaltyPositionChange(d.dnf_reason, fieldSize),
      saved = d.finish ?? d.finishing_position ?? d.fp;
    if (change && saved != null && change.classified_finish !== saved) {
      flags.push(`${d.name}: the penalty in the driver note conflicts with the saved classification.`);
      continue;
    }
    events.push({
      kind: change ? 'penalty' : 'penalty_notice',
      lap: null,
      phase: change ? 'classification' : 'penalty',
      classified_finish: saved ?? null,
      seconds: penaltySeconds(d.dnf_reason),
      ...change,
      driver_id: d.driver_id,
      name: d.name,
      source: 'driver result note',
      text: d.dnf_reason,
      id: 'penalty-' + d.driver_id
    });
    if (!change) flags.push(`${d.name}: ${d.dnf_reason} recorded; the on-track finishing position is unknown. No penalty demotion has been invented.`);
  }
  if (/penalt(?:y|ies)|crashed|retired|wing failure/i.test(notes) && !ownedNotePassages(clean(notes), aliases).length) flags.push('An incident note could not be assigned to a driver. Include a driver name so it can shape the race.');
  const finishers = drivers.filter(d => !d.dnf && (d.finish ?? d.finishing_position ?? d.fp) > 0).sort((a, b) => (a.finish ?? a.finishing_position ?? a.fp) - (b.finish ?? b.finishing_position ?? b.fp));
  const fixed = events.filter(e => e.kind === 'penalty'),
    remaining = finishers.filter(d => !fixed.some(e => e.driver_id === d.driver_id));
  const order = Array.from({
    length: finishers.length
  }, (_, i) => drivers.find(d => fixed.some(e => e.driver_id === d.driver_id && e.on_track_finish === i + 1)) ?? remaining.shift());
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.kind !== 'finish_gap') continue;
    const driver = drivers.find(d => d.driver_id === e.driver_id),
      known = fixed.length ? order.findIndex(d => d?.driver_id === e.driver_id) + 1 : driver.finish ?? driver.finishing_position ?? driver.fp;
    if (events.some(p => p.driver_id === e.driver_id && p.kind === 'penalty_notice') || known && known !== e.on_track_finish) {
      flags.push(e.name + ': the finishing gap conflicts with the known on-track result. Check the result and any penalty note.');
      events.splice(i, 1);
    }
  }
  const gaps = events.filter(e => e.kind === 'finish_gap'),
    anchors = new Map([[1, 0]]);
  let conflict = false;
  for (const e of gaps) {
    const pos = e.direction === 'ahead of' ? 2 : e.on_track_finish;
    if (anchors.has(pos) && anchors.get(pos) !== e.seconds) conflict = true;
    anchors.set(pos, e.seconds);
  }
  const sorted = [...anchors].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < sorted.length; i++) if (sorted[i][1] <= sorted[i - 1][1]) conflict = true;
  if (conflict) {
    flags.push('Conflicting finishing gaps: later finishers must be further behind P1. These gaps have not been applied.');
    for (let i = events.length - 1; i >= 0; i--) if (events[i].kind === 'finish_gap') events.splice(i, 1);
  }
  if (!conflict && drivers.length > 1 && !events.some(e => e.kind === 'penalty_notice')) for (const e of [...events].filter(e => e.kind === 'finish_gap')) {
    if (e.direction !== 'ahead of' || e.on_track_finish !== 1) continue;
    const other = order[e.reference_position - 1];
    if (!other || events.some(x => x.kind === 'finish_gap' && x.driver_id === other.driver_id)) continue;
    events.push({
      ...e,
      driver_id: other.driver_id,
      name: other.name,
      on_track_finish: e.reference_position,
      reference_position: 1,
      direction: 'behind',
      id: 'finish_gap-' + other.driver_id,
      derived_from_driver: e.driver_id
    });
  }
  for (const e of events) {
    const summary = extraEventSummary(e);
    if (summary) e.summary = summary;
  }
  return {
    events,
    flags
  };
}
export function driverRaceIncidents(r) {
  return extractRaceNoteEvents({
    notes: r.race_notes,
    drivers: [{
      ...r,
      driver_id: r.driver_id ?? 0
    }],
    fieldSize: 30
  }).events;
}
