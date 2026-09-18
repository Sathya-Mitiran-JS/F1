import { ensureRelationship, adjustRelationship } from './evolution.js';
const REL_DELTAS = {
  rivalry: {
    chem: -6,
    resp: +3,
    tens: +12
  },
  conflict: {
    chem: -12,
    resp: -4,
    tens: +18
  },
  friendship: {
    chem: +12,
    resp: +5,
    tens: -8
  },
  mentor: {
    chem: +8,
    resp: +7,
    tens: -5
  },
  respectful_competitor: {
    chem: -2,
    resp: +9,
    tens: +4
  },
  teammate_chemistry: {
    chem: +6,
    resp: +4,
    tens: +3
  }
};
const VALID = new Set(Object.keys(REL_DELTAS));
function relNews(db, weekendId, ev, driverA, driverB, season, round) {
  const raceName = db.prepare('SELECT race_name FROM race_weekends WHERE id = ?').get(weekendId)?.race_name ?? 'the race';
  const both = [Number(driverA.id), Number(driverB.id)];
  const desc = (ev.description || '').trim();
  const T = {
    rivalry: {
      src: 'sky',
      cat: 'rivalry',
      h: `Sparks fly between ${driverA.name} and ${driverB.name} at the ${raceName}`,
      imp: 3
    },
    conflict: {
      src: 'tabloid',
      cat: 'controversy',
      h: `War of words: ${driverA.name} and ${driverB.name} clash at the ${raceName}`,
      imp: 4
    },
    friendship: {
      src: 'espn',
      cat: 'driver_spotlight',
      h: `${driverA.name} and ${driverB.name} strike up an unlikely friendship`,
      imp: 2
    },
    mentor: {
      src: 'formula1',
      cat: 'driver_spotlight',
      h: `${driverA.name} takes ${driverB.name} under his wing`,
      imp: 2
    },
    respectful_competitor: {
      src: 'motorsport',
      cat: 'rivalry',
      h: `Mutual respect grows between ${driverA.name} and ${driverB.name}`,
      imp: 2
    },
    teammate_chemistry: {
      src: 'sky',
      cat: 'rivalry',
      h: `The ${driverA.name}–${driverB.name} garage dynamic makes headlines`,
      imp: 2
    }
  }[ev.rel_type] ?? {
    src: 'sky',
    cat: 'rivalry',
    h: `${driverA.name} and ${driverB.name} in the spotlight`,
    imp: 2
  };
  db.prepare(`
    INSERT INTO news (season, round_number, race_weekend_id, source, category, headline, summary, importance, drivers_json, is_manual_rel)
    VALUES (?,?,?,?,?,?,?,?,?,1)
  `).run(season, round, weekendId, T.src, T.cat, T.h, desc || `A defining moment in the ${driverA.name}–${driverB.name} story after the ${raceName}.`, T.imp, JSON.stringify(both));
}
export function clearManualRelEvents(db, weekendId) {
  const events = db.prepare('SELECT * FROM manual_relationship_events WHERE race_weekend_id = ?').all(weekendId);
  for (const e of events) {
    const rel = ensureRelationship(db, Number(e.driver_a_id), Number(e.driver_b_id), e.rel_type);
    adjustRelationship(db, Number(rel.id), {
      chemistry: -Number(e.d_chem),
      respect: -Number(e.d_resp),
      tension: -Number(e.d_tens)
    }, `Manual event reverted (weekend re-edited)`, null, null);
  }
  db.prepare('DELETE FROM manual_relationship_events WHERE race_weekend_id = ?').run(weekendId);
  db.prepare('DELETE FROM news WHERE race_weekend_id = ? AND is_manual_rel = 1').run(weekendId);
}
export function applyManualRelEvents(db, weekendId, events, {
  season = null,
  round = null
} = {}) {
  clearManualRelEvents(db, weekendId);
  if (!Array.isArray(events) || !events.length) return {
    applied: 0
  };
  const ins = db.prepare(`
    INSERT INTO manual_relationship_events
      (race_weekend_id, driver_a_id, driver_b_id, rel_type, description, d_chem, d_resp, d_tens)
    VALUES (?,?,?,?,?,?,?,?)
  `);
  let applied = 0;
  for (const ev of events) {
    const aId = Number(ev.driver_a_id),
      bId = Number(ev.driver_b_id);
    if (!aId || !bId || aId === bId) continue;
    const relType = VALID.has(ev.rel_type) ? ev.rel_type : 'rivalry';
    const d = REL_DELTAS[relType];
    const driverA = db.prepare('SELECT id, name FROM drivers WHERE id = ?').get(aId);
    const driverB = db.prepare('SELECT id, name FROM drivers WHERE id = ?').get(bId);
    if (!driverA || !driverB) continue;
    const rel = ensureRelationship(db, aId, bId, relType, {
      description: ev.description ?? null,
      since: season,
      chemistry: 0,
      respect: 60,
      tension: 20
    });
    adjustRelationship(db, Number(rel.id), {
      chemistry: d.chem,
      respect: d.resp,
      tension: d.tens
    }, ev.description?.trim() || `Manual ${relType.replace(/_/g, ' ')} event`, season, round);
    ins.run(weekendId, aId, bId, relType, ev.description ?? null, d.chem, d.resp, d.tens);
    try {
      relNews(db, weekendId, {
        ...ev,
        rel_type: relType
      }, driverA, driverB, season, round);
    } catch {}
    applied++;
  }
  return {
    applied
  };
}
export function getManualRelEvents(db, weekendId) {
  return db.prepare(`
    SELECT mre.id, mre.driver_a_id, mre.driver_b_id, mre.rel_type, mre.description,
           da.name AS driver_a_name, dbb.name AS driver_b_name
    FROM manual_relationship_events mre
    JOIN drivers da ON da.id = mre.driver_a_id
    JOIN drivers dbb ON dbb.id = mre.driver_b_id
    WHERE mre.race_weekend_id = ? ORDER BY mre.id
  `).all(weekendId);
}
