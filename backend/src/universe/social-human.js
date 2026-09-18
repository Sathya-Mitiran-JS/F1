import { createHash } from 'node:crypto';
import { incidentConversation } from './social-incident-dialogue.js';
import { THREADS } from './social-dialogue.js';
import { raceContext, socialRaceList, earnedSignature } from './race-reaction-context.js';
export const socialHash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const hash = x => parseInt(socialHash(x).slice(0, 8), 16);
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1000 ? (n / 1000).toFixed(1) + 'K' : String(n);
const handles = ['unpaidraceengineer', 'couchsteward', 'brakingemotionally', 'mondayapologist', 'sector_three_sigh', 'softtyrehardfeelings', 'pitlaneinsomnia', 'notanotherformationlap', 'grandstandgremlin', 'rainonmyvisor', 'quietlyinP11', 'weekendruinedagain', 'teamradioenjoyer', 'apexandtea', 'latebrakingdad', 'actuallyaMidfieldFan', 'justhereforthecars', 'racingwithsnacks', 'grandprixgroupchat', 'carbonfibrefeelings', 'shoutingatlivetiming', 'mildlyoverinvested', 'outlapcoffee', 'tyresandtears', 'hopefuluntilSunday', 'parcfermeparents', 'oneMoreReplay', 'neutraluntiltoday'];
export function humanFacts(c) {
  return {
    driver_id: c.driver_id,
    name: c.name,
    team: c.team,
    race: c.race_name,
    year: c.year,
    round: c.round_number,
    post_count: c.performance.postCount,
    qualifying: c.qp,
    grid: c.gp,
    finish: c.dnf ? 'DNF' : c.fp,
    points: c.points,
    dnf_reason: c.dnf_reason,
    fastest_lap: !!c.fastest_lap,
    grand_slam: !!c.grand_slam,
    driver_of_day: !!c.driver_of_day,
    weather: c.weather,
    notes: c.performance.notes,
    driver_result_note: c.dnf_reason,
    incidents: c.performance.incidents,
    on_track_finish: c.performance.onTrackFinish,
    teammate: c.mate,
    previous_races: c.before,
    performance: c.performance.category
  };
}
export function decorate(c, posts, source = 'local') {
  const seed = hash([c.wid, c.driver_id]),
    audience = c.audience?.followers ?? 350000;
  return posts.map((p, i) => {
    const handle = p.kind === 'driver' ? c.name.toLowerCase().replaceAll(' ', '') : p.kind === 'team' ? c.team.toLowerCase().replaceAll(' ', '') : p.handle || handles[(seed + i * 11) % handles.length];
    const parent = Number.isInteger(p.reply_to) && p.reply_to < i && p.reply_to >= 0 ? posts[p.reply_to] : null;
    const likes = Math.round((p.kind === 'driver' ? .04 : p.kind === 'team' ? .025 : .0003) * audience * (.4 + hash([seed, i]) % 180 / 100) * (c.performance.postCount === 20 ? 2 : 1));
    return {
      ...p,
      id: `human-${c.wid}-${c.driver_id}-${source}-${i}`,
      driver_id: c.driver_id,
      weekend_id: c.wid,
      author: p.kind === 'driver' ? c.name : p.kind === 'team' ? c.team : p.kind === 'pundit' ? 'The Sunday Watch' : handle,
      handle,
      reply_to: parent ? p.reply_to : null,
      reply_author: parent ? parent.kind === 'driver' ? c.name : parent.kind === 'team' ? c.team : parent.handle || handles[(seed + p.reply_to * 11) % handles.length] : null,
      reply_excerpt: parent ? parent.text : null,
      avatar: p.kind,
      verified: ['driver', 'team'].includes(p.kind),
      time: `${3 + i * 11 + seed % 5}m after the flag`,
      context: `${c.race_name} · ${c.year}`,
      likes,
      reposts: Math.round(likes * .12),
      replies: Math.round(likes * .045),
      likes_fmt: fmt(likes),
      reposts_fmt: fmt(Math.round(likes * .12)),
      replies_fmt: fmt(Math.round(likes * .045))
    };
  });
}
function localConversation(c) {
  const p = c.performance,
    n = c.name.split(' ')[0],
    place = {
      'Canadian Grand Prix': 'Canada',
      'British Grand Prix': 'Silverstone',
      'Austrian Grand Prix': 'Austria',
      'Bahrain Grand Prix': 'Bahrain',
      'Saudi Arabian Grand Prix': 'Saudi Arabia',
      'Australian Grand Prix': 'Australia',
      'Chinese Grand Prix': 'China',
      'Spanish Grand Prix': 'Spain',
      'Italian Grand Prix': 'Italy',
      'Azerbaijan Grand Prix': 'Baku',
      'Monaco Grand Prix': 'Monaco',
      'United States Grand Prix': 'Austin'
    }[c.race_name] ?? c.race_name,
    pos = c.dnf ? 'DNF' : `P${c.fp}`,
    posts = [];
  const add = (kind, text, reply_to = null) => {
    posts.push({
      kind,
      text,
      reply_to
    });
    return posts.length - 1;
  };
  const bucket = c.dnf ? p.mechanical ? 'mechanical' : p.mistake ? 'mistake' : 'retired' : p.mistake ? 'mistake' : p.lateWin ? 'late' : c.grand_slam ? 'dominant' : p.gain >= 8 ? 'comeback' : p.poleLost && c.fp >= 6 ? 'pole' : p.poor ? 'slide' : c.fp === 1 ? 'win' : c.fp <= 3 ? 'podium' : c.points > 0 ? 'points' : 'outside';
  const incident = incidentConversation(c);
  const pools = incident ? [...incident.pairs] : [...THREADS[bucket]];
  if (!incident && p.gain >= 5 && bucket !== 'comeback') pools.push(...THREADS.comeback);
  if (!incident && c.points > 0 && !c.dnf && !p.poor && !p.exceptional && bucket !== 'points') pools.push(...THREADS.points);
  if (!incident && p.wet && !c.dnf) pools.push(['The weather added enough stress. Following ' + n + ' supplied the rest.', 'I have been watching from a perfectly dry sofa and still need a lie down.'], ['Can we have sunshine next time. For my sake specifically.', 'Dry weather does not cure being emotionally attached to a racing driver.']);
  if (!incident && c.mate && !c.dnf && !c.mate.dnf) pools.push(c.fp < c.mate.fp ? ['“What about his teammate?” Well, ' + n + ' finished ahead this time.', 'Fair. A single race still does not settle the whole argument.'] : ['Seeing ' + c.mate.name.split(' ')[0] + ' ahead makes this one a bit harder to enjoy.', 'Supporting teammates is an emotionally complicated hobby.']);
  if (!incident && p.notes.length) pools.unshift([p.lateWin ? `${n} really waited until the final turn of the last lap. I cannot believe that was the ending.` : `“${p.notes[0]}”\nThis is the bit I keep coming back to.`, p.lateWin ? 'I would still be staring at the television.' : 'Same. That changes how the whole afternoon feels.']);
  const uniqueSeed = hash([c.driver_id, c.wid, c.race_notes]),
    offset = (c.round_number * 7 + c.driver_id * 3 + uniqueSeed) % pools.length;
  const picked = [];
  for (let i = 0; i < pools.length; i++) picked.push(pools[(offset + i) % pools.length]);
  if (!incident && p.notes.length) {
    const at = picked.indexOf(pools[0]);
    picked.splice(at, 1);
    picked.unshift(pools[0]);
  }
  const driverText = incident?.driver ?? (c.dnf ? `${place} hurt. ${c.dnf_reason ? c.dnf_reason + '. ' : ''}Thanks for sticking with us.` : p.lateWin ? `Still haven't found the words, ${place}. That last corner. ❤️` : c.grand_slam ? `Couldn't have asked for more this weekend. Thank you, ${c.team}. Going to enjoy this one.` : p.gain >= 8 ? `Started P${c.gp}, brought it home ${pos}. Absolutely spent. Thank you for all the messages.` : p.poor ? `A tough one to take. I know you wanted more. So did I.` : c.fp === 1 ? `YES ${place}!! This one's for everyone who keeps showing up for us. 🏆` : `${pos} in ${place}. ${c.points > 0 ? 'Something to bring home.' : 'Wanted more than that.'} Appreciate you all.`);
  add('driver', driverText);
  const pair = i => {
    const [root, reply] = picked[i % picked.length],
      idx = add('fan', root);
    add('fan', reply, idx);
  };
  pair(0);
  pair(1);
  const analysis = incident?.analysis ?? (p.lateWin ? `${n} and ${c.mate?.name.split(' ')[0] ?? 'the runner-up'} were separated by that final-corner move. Imagine preparing your winner's interview and having to give the other one.` : c.grand_slam ? `A Grand Slam for ${n}. No need to dress that up: pole, win, fastest lap, every lap led.` : p.poleLost ? `${n}'s qualifying promised more than ${pos}. ${p.mechanical ? 'The mechanical retirement ended that opportunity.' : c.fp <= 3 ? 'Still a podium, but I can understand feeling disappointed.' : 'That is a missed opportunity worth discussing.'}` : c.dnf ? `Until we have the full explanation, the sensible response to ${n}'s retirement is sympathy. ${p.mechanical ? 'This was a mechanical failure.' : ''}` : c.mate ? `${n} ${pos}, ${c.mate.name.split(' ')[0]} ${c.mate.dnf ? 'DNF' : `P${c.mate.fp}`}. ${c.mate.dnf ? 'The retirement makes it a difficult comparison.' : c.fp < c.mate.fp ? 'A good afternoon to be on this side of the garage.' : 'The teammate comparison will make the result harder to ignore.'}` : `${n} leaves ${place} with ${c.points} points. ${c.points > 0 ? 'Worth something even without the big celebration.' : 'A difficult afternoon to find a reward in.'}`);
  add('pundit', analysis);
  if (p.postCount === 10) {
    add('fan', picked[2][0]);
    add('team', incident?.team ?? (c.dnf ? `${c.name}, we're sorry this one ended without a finish. Thank you to everyone cheering us on.` : c.fp === 1 ? `That's our driver. That's our team. ${place}, thank you 🏆` : p.poor ? `A difficult Sunday for ${n}. We'll take the feedback and get back to work.` : `Thank you for every message for ${n} this weekend. We see you.`));
    pair(3);
  } else {
    pair(2);
    pair(3);
    add('team', incident?.team ?? (c.dnf ? `All our support to ${n} after a difficult afternoon.` : p.poor ? `${n} and the whole garage know this wasn't the result we came for. Thank you for the support.` : `This is why we do it. Proud of you, ${n}. Proud of this team.`));
    pair(4);
    pair(5);
    add('pundit', incident?.followup ?? (c.before.length ? `${n}'s last race ended ${c.before[0].dnf ? 'with a retirement' : `P${c.before[0].fp}`}. ${p.poor ? 'This will be a difficult conversation to take into the next weekend.' : 'The people following him every week will have their own reasons to enjoy this one.'}` : `A lot of people will remember this ${place} weekend for ${n}.`));
    pair(6);
    pair(7);
  }
  return posts;
}
export function baseHumanResponse(db, driverId, weekendId) {
  const races = socialRaceList(db, driverId),
    selected = weekendId == null ? races[0] : races.find(r => r.weekend_id === Number(weekendId));
  if (!selected) return {
    feed: [],
    races,
    selected_race: null,
    signature: earnedSignature(db, driverId)
  };
  const c = raceContext(db, driverId, selected.weekend_id);
  return {
    feed: decorate(c, localConversation(c)),
    races,
    selected_race: {
      ...selected,
      qualifying: c.qp,
      grid: c.gp,
      points: c.points,
      team_color: c.team_color
    },
    performance: c.performance,
    audience: c.audience ?? null,
    signature: earnedSignature(db, driverId),
    note_facts: c.performance.notes,
    note_flags: c.note_flags ?? [],
    generated_by: 'Local fan conversations',
    post_count: c.performance.postCount,
    _context: c
  };
}
export function driverSocialResponse(db, id, wid) {
  const r = baseHumanResponse(db, id, wid);
  delete r._context;
  return r;
}
export function generateDriverSocialFeed(db, id, _limit = 20, wid) {
  return driverSocialResponse(db, id, wid).feed;
}
export function generateGridSocialFeed(db, limit = 24) {
  const year = db.prepare('SELECT year FROM seasons WHERE is_current=1').get()?.year;
  return db.prepare('SELECT driver_id FROM driver_team_history WHERE season=? ORDER BY driver_id').all(year).flatMap(d => generateDriverSocialFeed(db, d.driver_id).slice(0, 1)).slice(0, limit);
}
