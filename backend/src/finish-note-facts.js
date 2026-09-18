export function finishGap(text) {
  const sentence = String(text).split(/(?<=[.!?])\s+|\n/).find(s => /\b(?:finished|crossed the line)\b/i.test(s) && /\b(?:ahead of|behind)\b/i.test(s));
  if (!sentence) return null;
  const m = sentence.match(/\b(?:finished|crossed the line)\s+(?:in\s+)?P\s*(\d+)\s*(?:on[ -]track|across the line)?\s*[,;:]?\s*(\d+(?:\.\d+)?)\s*(?:s\b|secs?\b|seconds?\b)\s+(ahead of|behind)\s+(?:the\s+)?(?:P\s*(\d+)|runner[ -]up)\b/i);
  if (!m) return null;
  return {
    on_track_finish: Number(m[1]),
    seconds: Number(m[2]),
    direction: m[3].toLowerCase(),
    reference_position: Number(m[4] ?? 2)
  };
}
export function continuedCrash(text, lapCount, fieldSize) {
  if (!/\b(?:crashed|spun)\b/i.test(text) || !/\b(?:continued|rejoined|carried on)\b/i.test(text)) return null;
  const lm = text.match(/\blap\s+(\d+)\b/i),
    from = text.match(/\b(?:while running|from)\s+P\s*(\d+)\b/i),
    to = text.match(/\b(?:dropped|fell|rejoined)\s+(?:to |in )?P\s*(\d+)\b/i);
  const lap = Number(lm?.[1]),
    before = Number(from?.[1]),
    after = Number(to?.[1]);
  if (!Number.isInteger(lap) || lap < 1 || lapCount && lap > lapCount || before < 1 || after <= before || after > fieldSize || !Number.isInteger(after)) return null;
  return {
    lap,
    from_position: before,
    to_position: after,
    phase: 'incident'
  };
}
export function extraEventSummary(e) {
  if (e.kind === 'finish_gap') return `P${e.on_track_finish} on track · ${e.seconds}s ${e.direction} P${e.reference_position} at the finish (before penalties)`;
  if (e.kind === 'position_change') return `Lap ${e.lap} · P${e.from_position} → P${e.to_position} after ${e.cause ?? 'a crash'} · continued`;
  return null;
}
