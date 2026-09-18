import { marketValue } from './negotiations.js';
const SALARY_FLOOR_CAP = 20;
export function contractSalaryCap(db, driverId) {
  const mv = marketValue(db, Number(driverId));
  return Math.max(mv * 5, SALARY_FLOOR_CAP);
}
export function checkContract(db, {
  driverId,
  startSeason,
  endSeason,
  salaryM,
  role = 'driver',
  source = 'unknown'
}) {
  const reasons = [];
  const start = Number(startSeason),
    end = Number(endSeason);
  const overlaps = db.prepare(`
    SELECT id, start_season s, end_season e, status FROM driver_contracts
    WHERE driver_id = ? AND start_season != ? AND status = 'active'
      AND NOT (end_season < ? OR start_season > ?)
  `).all(Number(driverId), start, start, end);
  let ok = true;
  if (overlaps.length) {
    ok = false;
    reasons.push(`overlaps ${overlaps.map(o => `#${o.id}[${o.s}-${o.e}/${o.status}]`).join(', ')}`);
  }
  const cap = contractSalaryCap(db, driverId);
  let salary = Number(salaryM);
  if (!Number.isFinite(salary) || salary < 0) salary = 0;
  let clamped = salary;
  if (salary > cap) {
    clamped = Math.round(cap * 10) / 10;
    reasons.push(`salary $${salary}M > cap $${clamped}M (5× market value) — clamped`);
  }
  if (reasons.length) {
    console.warn(`[contract-guard/${source}] driver ${driverId} ${start}-${end} (${role}): ${reasons.join('; ')}`);
  }
  return {
    ok,
    salaryM: clamped,
    reason: reasons.join('; ')
  };
}
