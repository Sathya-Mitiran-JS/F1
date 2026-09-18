import { createHash } from 'node:crypto';
import { raceContext, socialRaceList, earnedSignature, short } from './race-reaction-context.js';
const hash = text => parseInt(createHash('sha256').update(String(text)).digest('hex').slice(0, 8), 16);
const fmt = n => n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n);
const handle = name => name.toLowerCase().replace(/[^a-z0-9]/g, '');
const fans = ['apexafterhours', 'lastlapclub', 'sector3therapy', 'gridreceipt', 'brakingnews', 'outlapopinion', 'theovercut', 'pitlanepoet', 'sundaysector', 'tyredebate', 'grandstandrow9', 'finishlinefables', 'latebrakeletters', 'gridnotebook', 'purpleflag', 'turnoneview'];
const desks = [['The Parc Fermé Edit', 'parcfermeedit'], ['Sunday Debrief', 'sundaydebrief'], ['Grid Notebook', 'gridnotebookdesk'], ['The Racing Ledger', 'racingledger']];
const result = r => r.dnf ? 'DNF' : `P${r.fp}`;
function writeRace(c) {
  const p = c.performance,
    n = short(c.name),
    f = c.name.split(' ')[0],
    place = `${c.race_name.replace(' Grand Prix', '')} ${c.year}`,
    out = result(c),
    grid = c.gp > 0 ? `P${c.gp}` : 'an unrecorded grid slot',
    q = c.qp > 0 ? `P${c.qp}` : 'unrecorded';
  const seed = hash(`${c.wid}:${c.driver_id}:${JSON.stringify([c.fp, c.gp, c.qp, c.dnf, c.race_notes, c.points])}`),
    pick = (a, k) => a[hash(seed + ':' + k) % a.length],
    texts = [];
  const add = (kind, angle, text) => texts.push({
    kind,
    angle,
    text
  });
  const arc = {
    'last-gasp': [`The last corner had one more answer in it. ${grid} to P1 at ${place}. I will be replaying that finish long after the trophy is packed.`, `${place}, you kept the ending until the very last page. Started ${grid}, finished first. That is one finish I am never going to get tired of watching.`],
    comeback: [`${grid} was the address. ${out} was the destination. ${p.gain} places later, I am very glad we did not let qualifying write the whole weekend.`, `We brought a recovery drive to ${place}: ${grid} → ${out}. Every place moved the result somewhere better. ${p.gain} of them adds up to a Sunday worth keeping.`],
    win: [`P1 at ${place}. The photos will show one driver holding the trophy; ${c.team} knows how many people belong in that picture.`, `The ${place} trophy is coming with us. Started ${grid}, finished first, banked ${c.points} points. The garage gets the first thank-you.`],
    'grand-slam': [`Pole, the win, every lap led and the fastest lap. ${place} gave us the complete set. ${c.points} points; the rest is something for the scrapbook.`, `Four boxes ticked at ${place}: pole, P1, fastest lap, every lap led. A Grand Slam is a very good reason to keep the grid sheet.`],
    podium: [`${out} at ${place}. A trophy and ${c.points} points make good luggage. There is still a higher step, and yes, I noticed it.`, `Leaving ${place} with silverware. ${grid} to ${out}; ${c.points} points for the work. Proud of the result, still hungry for the next one.`],
    points: [`${out}, ${c.points} points. ${place} will not be the largest photograph on the wall, but those points still have our name on them.`, `Banked ${c.points} at ${place}. ${grid} → ${out}. Some weekends are measured by what you bring home, not how loudly you celebrate it.`],
    recovery: [`No points at ${place}, but ${grid} → ${out} is ${p.gain} places in the right direction. I want the reward to catch up with the progress.`, `We climbed ${p.gain} places and finished ${out}. ${place} gave us a better Sunday than Saturday; now it needs to give us points.`],
    'pole-collapse': [`Qualifying P1. Race ${out}. That is a difficult pair of numbers to put next to each other. ${place} deserves an honest debrief.`, `The pole photo looked a lot happier than the ${place} result sheet. ${out} is not what we came to do from the front.`],
    slide: [`${grid} → ${out} at ${place}. ${-p.gain} places lost. There is no caption that makes that feel better, so the next part is the work.`, `That ${place} result hurts: ${out} after starting ${grid}. We owe ourselves a much better Sunday than this.`],
    mistake: [`A difficult ${place} to own: ${out}. The recorded mistakes belong in the debrief, and the responsibility belongs with them.`, `${place}: ${out}. I would rather put the hard facts on the table than hide behind a polished caption.`],
    reliability: [`A ${c.dnf_reason || 'mechanical problem'} ended ${place}. The result says DNF; it does not say what the rest of that race might have been.`, `No chequered flag at ${place}. ${c.dnf_reason || 'Mechanical retirement'}. The garage has a repair job and I have an unfinished afternoon.`],
    retirement: [`DNF at ${place}. ${c.dnf_reason ? `Recorded reason: ${c.dnf_reason}.` : 'There is no confirmed cause in the result yet.'} A short result line can leave a long weekend behind it.`, `Started ${grid}; left ${place} without a finish. ${c.dnf_reason || 'The cause has not been recorded.'} We will take the facts before the excuses.`],
    outside: [`${out} at ${place}. No points to dress it up with. Thank you to everyone who sticks around for these Sundays too.`, `The ${place} result is ${out}. The points column is empty, and that is the part I want to change next.`]
  };
  add('driver', 'From the cockpit', pick(arc[p.category] ?? arc.outside, 'opening'));
  add('fan', 'First reaction', p.exceptional && p.gain < 5 ? c.grand_slam ? `${n} has taken pole, the win, the purple lap and every lap led at ${place}. Leave something for the rest of the grid, please.` : `${n} wins at ${place} in ${c.weather.replaceAll('_', ' ')}. The forecast supplied the uncertainty; the result supplied the answer.` : p.exceptional ? pick([`I set my expectations at ${grid}. ${n} apparently put them in a different postcode. ${out} at ${place}.`, `The ${place} grid sheet and finish sheet are now evidence in the case of ${n} versus reasonable expectations. ${grid} → ${out}.`, `Someone frame ${n}'s ${place} result before the internet uses up all the adjectives. ${grid} to ${out}.`], 'fan') : p.poor ? pick([`${n}'s ${place} qualifying-to-race comparison needs its own uncomfortable silence. ${q} → ${out}.`, `I opened the ${place} result, checked ${n}'s starting place, then opened it again. ${grid} → ${out}. That is rough.`], 'fan') : `${n} leaves ${place} with ${out}. ${c.points > 0 ? `${c.points} points is a real contribution, even when the cameras point elsewhere.` : 'The points table will not show the whole afternoon, but it will show the missing reward.'}`);
  add('pundit', 'Saturday versus Sunday', p.poleLost ? `${c.name}: pole in qualifying, ${out} in the race. ${p.mechanical ? 'Reliability stopped the conversion; that is not the same as losing it on pace.' : c.fp <= 3 && !c.dnf ? 'A podium still pays, but the best starting opportunity did not become a win.' : 'The size of the missed opportunity is the story of this weekend.'}` : `${n}'s ${place} weekend in three entries: qualifying ${q}, starting grid ${grid}, race ${out}. ${c.qp !== c.gp && c.qp && c.gp ? 'Qualifying and grid differ; the recorded grid is the right starting point for judging positions gained.' : p.gain > 0 ? `Sunday improved on the starting position by ${p.gain} places.` : p.gain < 0 ? `The finish sits ${-p.gain} place${p.gain === -1 ? '' : 's'} below the starting position.` : c.fp === 1 && !c.dnf ? c.grand_slam ? 'Pole became a Grand Slam. There is no higher finishing position to reach, so the statement is in the complete set.' : 'The front of the grid became the top step. Converting the best starting place is its own job.' : 'The grid position held through to the finish; the points and teammate result put that in perspective.'}`);
  add('team', 'Garage view', c.mate ? `${c.team} at ${place}: ${f} ${out}, ${short(c.mate.name)} ${result(c.mate)}. ${c.points + c.mate.points} Grand Prix points between the two cars. ${!c.dnf && !c.mate.dnf && c.fp <= 2 && c.mate.fp <= 2 ? 'Two cars, the first two places. That is a result for the factory wall.' : c.dnf && c.mate.dnf ? 'Both races ended early. The debrief begins with that.' : p.poor ? 'There is plenty to answer for in that first result.' : 'Every result belongs in the same debrief.'}` : `${c.team}: ${c.name} brings ${out} home from ${place}. ${c.points} points recorded. ${p.mechanical ? 'The failure comes before the performance discussion.' : p.exceptional ? 'Keep this result sheet. It deserves a place in the garage.' : 'The next weekend starts with what we learn from this one.'}`);
  add('fan', 'The result-sheet accountant', c.dnf ? `${n}'s ${grid} grid photo is going to be the happier half of this weekend's album. A DNF leaves a lot of empty space where the finish should have been.` : p.gain > 0 ? `${n} entered the race at ${grid} and left it at ${out}. ${p.gain} places gained. I would like to nominate this result sheet for a before-and-after exhibition.` : p.gain < 0 ? `${n} started ${grid}, finished ${out}. ${-p.gain} places went the wrong way. The spreadsheet is not accepting "vibes" as an adjustment.` : `${n}: ${grid} in, ${out} out at ${place}. A zero in the position-change column does not mean nothing happened for an entire Grand Prix.`);
  const previous = c.before[0];
  add('pundit', 'Recent form', previous ? `${n}'s previous Grand Prix was ${previous.race_name}: ${result(previous)}. Today at ${place}: ${out}. ${previous.dnf && !c.dnf ? 'Getting to the flag changes the conversation after a retirement.' : !previous.dnf && c.dnf ? 'A finish last time, an early exit today: momentum is not a straight line.' : !c.dnf && c.fp < previous.fp ? `An improvement of ${previous.fp - c.fp} finishing places, with the different circuits kept in mind.` : !c.dnf && c.fp === previous.fp ? 'The same finishing position, a different weekend to explain.' : 'There is a comparison to make here, not a verdict on an entire career.'}` : `${place} opens ${n}'s recorded Grand Prix story. ${out}, ${c.points} points. There is no earlier result in this archive to pretend we predicted it from.`);
  add('fan', 'Race notebook', p.notes.length ? `The ${n} detail I am keeping from ${place}: “${p.notes[0]}” ${p.lateWin ? 'That is not a footnote. That is the ending.' : p.mistake ? 'That belongs in the discussion before anyone invents a different cause.' : 'Numbers give the result; this gives the moment attached to it.'}` : `${n}, ${grid} → ${out} at ${place}. ${p.gain > 0 ? "The starting order has officially filed a complaint." : p.gain < 0 ? "The pre-race optimism and the final classification are currently not speaking." : c.points > 0 ? "Same place, fresh points. The championship accountant approves." : "An entire Sunday spent staring at the points door from the wrong side."}`);
  add('pundit', 'What the points reward', c.fastest_lap ? `${n} set the fastest lap at ${place} and recorded ${c.points} race points. ${c.year >= 2025 ? 'The purple lap earns recognition, not an extra championship point under these rules.' : 'The points shown here follow this season’s scoring rules.'}` : c.driver_of_day ? `${n} has Driver of the Day beside ${out} at ${place}. The fan vote and the ${c.points}-point result measure different parts of the same afternoon.` : `${c.points} Grand Prix points for ${n} at ${place}. ${p.gain >= 5 ? 'The comeback can impress more than the points column suggests.' : p.poleLost ? 'The grid opportunity makes that total feel very different from an ordinary points finish.' : c.points > 0 ? 'They count in exactly the same column as the spectacular ones.' : 'That blank column is where the next improvement needs to land.'}`);
  add('fan', 'Grandstand take', p.mechanical ? `${n}'s car retired with ${c.dnf_reason}. Somehow the timeline has already decided this was a personality flaw. Can we at least diagnose the right machine?` : p.wet ? `${place} was recorded as ${c.weather.replaceAll('_', ' ')}. ${n}: ${out}. ${p.gain > 0 ? `Moving forward ${p.gain} places in those conditions earns a second look.` : c.points > 0 ? 'Points in the bag, weather in the rear-view mirror. That is a decent way to leave.' : 'The forecast was unsettled. So is the mood in this fan club.'}` : p.poor ? `The ${n} fan club's ${place} meeting has been moved from the celebration room to the spreadsheet room.` : pick([`${n}'s ${place} weekend: ${out}. I reserve the right to be emotionally invested in a result that is not the race winner.`, `There are entire arguments hiding inside ${n}'s ${out} at ${place}. That is why a result sheet takes five seconds to read and a weekend takes all night to discuss.`], 'grandstand'));
  add('driver', 'After the noise', p.exceptional ? `${place} is one for the collection. ${grid} → ${out}. Tonight I am keeping the result; tomorrow I want to understand how to earn another one.` : p.poor ? `${out} at ${place} stays on the record. The response has to go on the next result sheet, not in a promise underneath this post.` : `Leaving ${place} with ${out}. ${c.points > 0 ? `${c.points} points banked.` : 'No points banked.'} Thanks for following the whole story, including the chapters that do not end on a podium.`);
  if (p.postCount === 20) {
    add('fan', 'The screenshot', p.exceptional && p.gain < 5 ? c.grand_slam ? `The ${place} screenshot for ${n}: pole, victory, fastest lap, every lap led. Four reasons this one is staying in the camera roll.` : `Saved the ${place} forecast next to ${n}'s P1 result. The second picture has a much clearer outlook.` : p.exceptional ? `I have saved ${n}'s ${grid} → ${out} at ${place} for the next time somebody declares a weekend over after qualifying.` : `The ${place} screenshots of ${n}'s qualifying ${q} and race ${out} are travelling together now. That is a brutal double feature.`);
    add('pundit', 'The scale of it', p.exceptional ? `${n}'s ${place} stands out because ${p.lateWin ? 'the race note places the winning move at the very end' : p.gain >= 10 ? `${p.gain} places separate the grid slot and the finish` : p.wet ? 'the win came in wet or changing conditions' : c.grand_slam ? 'pole, victory, fastest lap and every lap led all belong to the same driver' : `a P${c.gp} start became a podium`}. That is a specific reason for the attention, not just a loud adjective.` : `Why the scrutiny on ${n}? ${p.mistake ? 'A recorded error is part of the weekend' : p.poleLost ? `Pole became ${out}` : `${-p.gain} positions were lost from grid to flag`}. The result calls for an explanation; it does not establish one by itself.`);
    add('team', 'Factory wall', p.exceptional ? `${place}. ${f}: ${grid} → ${out}. The factory wall has room for this one. The people who helped put it there deserve the view.` : `${c.team}'s ${place} review starts with ${f}'s ${grid} → ${out}. The gap between those two entries is work we need to account for.`);
    add('fan', 'Expectation check', p.exceptional ? `Me before ${place}: "Keep an eye on ${n}." Me after ${out}: apparently I should have cleared my entire afternoon.` : `Me after ${n}'s qualifying ${q}: cautiously optimistic. Me after ${out}: opening the race notes like they are a detective novel.`);
    add('pundit', 'Teammate lens', c.mate ? `${n} ${out}; ${short(c.mate.name)} ${result(c.mate)} at ${place}. ${c.dnf || c.mate.dnf ? 'A retirement makes this a poor basis for a pure pace comparison.' : 'Same team, different result. That is useful context, although the classifications alone cannot identify strategy or traffic.'}` : `${n}'s ${place} result has no recorded teammate comparison in this feed. ${grid} → ${out} is enough evidence to discuss without constructing a fictional garage battle.`);
    add('fan', 'A different audience', p.exceptional && p.gain < 5 ? `${n}'s ${place} has won over this neutral. ${c.grand_slam ? 'Sweeping the complete set is a fairly convincing introduction.' : 'Winning when the weather is doing that earns a follow.'}` : p.exceptional ? `${n} has gained at least one neutral in this grandstand. A ${grid} → ${out} at ${place} is how you get people to learn your name properly.` : `I can be a ${n} fan and say ${place} was poor. Supporting a driver does not require reclassifying ${out} as a secret victory.`);
    add('pundit', 'The weekend in focus', p.lateWin ? `The saved note says ${n}'s pass came in the final turn of the last lap. The classification confirms the win. Exact timing and the lead-up still need recorded telemetry; the finish does not need embellishment.` : `For ${n} at ${place}, we have qualifying ${q}, grid ${grid}, ${out} and ${c.points} points. ${p.notes[1] ? `The notebook adds: “${p.notes[1]}”` : p.mechanical ? `The retirement was recorded as ${c.dnf_reason}.` : p.exceptional ? 'The result belongs on the season highlight reel.' : 'The next weekend now comes with a very specific question: can the Sunday result improve?'}`);
    add('fan', 'The debrief mood', p.exceptional ? `The ${n} debrief after ${place}: first the serious questions, then somebody quietly asks for a copy of the ${out} result sheet.` : `The ${n} debrief after ${place} probably does not need a motivational poster. It needs a clear account of how ${grid} became ${out}.`);
    add('pundit', 'What carries forward', `${n} leaves ${place} with ${c.points} points and ${p.exceptional ? 'a performance people will use as a reference point' : 'a result people will ask about at the next race'}. ${c.before.length ? `The previous ${c.before.length} recorded appearances produced ${c.before.reduce((s, r) => s + r.points, 0)} points.` : 'There is no prior run of results in this archive.'} One weekend belongs in that sequence, not above it.`);
    add('fan', 'Last word', p.exceptional ? `${place} is over, but the ${n} ${grid} → ${out} group chat clearly is not. Somebody has posted the result again. It might have been me.` : `Closing the ${place} tab. ${n}: ${out}. Leaving the support tab open. Those are allowed to be different decisions.`);
  }
  return texts.map((post, i) => {
    if (!post.text.includes(place)) post.text = place + ': ' + post.text;
    if (post.kind === 'driver') post.text += ' — ' + f;
    const desk = desks[(hash(seed + ':desk') + i) % desks.length],
      fh = fans[(hash(seed + ':fan') + i) % fans.length];
    const author = post.kind === 'driver' ? c.name : post.kind === 'team' ? c.team : post.kind === 'pundit' ? desk[0] : '@' + fh;
    const h = post.kind === 'driver' ? handle(c.name) : post.kind === 'team' ? handle(c.team) : post.kind === 'pundit' ? desk[1] : fh;
    const audience = c.audience?.followers ?? 500000,
      scale = post.kind === 'fan' ? .006 : post.kind === 'team' ? .055 : post.kind === 'pundit' ? .02 : .10;
    const likes = Math.max(20, Math.round(audience * scale * (.4 + hash(seed + ':' + i) % 70 / 100) * (p.postCount === 20 ? 1.7 : 1))),
      reposts = Math.round(likes * .16),
      replies = Math.round(likes * .075);
    return {
      ...post,
      id: `social-v2-${c.wid}-${c.driver_id}-${i}`,
      driver_id: c.driver_id,
      weekend_id: c.wid,
      author,
      handle: h,
      verified: post.kind === 'driver' || post.kind === 'team',
      avatar: post.kind === 'pundit' ? 'media' : post.kind,
      time: `Post-race · ${i + 1}`,
      context: `R${c.round_number} · ${place} · ${out}`,
      likes,
      reposts,
      replies,
      likes_fmt: fmt(likes),
      reposts_fmt: fmt(reposts),
      replies_fmt: fmt(replies)
    };
  });
}
export function driverSocialResponse(db, driverId, weekendId) {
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
    feed: writeRace(c),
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
    generated_by: 'Race-aware local social engine',
    post_count: c.performance.postCount
  };
}
export function generateDriverSocialFeed(db, id, _limit = 20, weekendId) {
  return driverSocialResponse(db, id, weekendId).feed;
}
export function generateGridSocialFeed(db, limit = 24) {
  const year = db.prepare('SELECT year FROM seasons WHERE is_current=1').get()?.year;
  const drivers = db.prepare('SELECT driver_id FROM driver_team_history WHERE season=? ORDER BY driver_id').all(year);
  return drivers.flatMap(d => generateDriverSocialFeed(db, d.driver_id).filter(p => p.kind === 'driver').slice(0, 1)).sort((a, b) => b.weekend_id - a.weekend_id || b.likes - a.likes).slice(0, limit);
}
