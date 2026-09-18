function hash(n) {
  let h = Math.imul((n | 0) ^ 0x9e3779b9, 2654435761) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13;
  return h >>> 0;
}
const pick = (arr, seed) => arr[hash(seed) % arr.length];
const surname = name => (name || '').split(' ').pop();
const cap = s => s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
const NATION = {
  British: 'British',
  Dutch: 'Dutch',
  Spanish: 'Spanish',
  Monegasque: 'Monegasque',
  German: 'German',
  French: 'French',
  Italian: 'Italian',
  Australian: 'Australian',
  Mexican: 'Mexican',
  Finnish: 'Finnish',
  Canadian: 'Canadian',
  Thai: 'Thai',
  Japanese: 'Japanese',
  Brazilian: 'Brazilian',
  Argentine: 'Argentine',
  Indian: 'Indian',
  American: 'American',
  'New Zealander': 'New Zealand'
};
const natAdj = nat => NATION[nat] || '';
export function driverEpithet(driver, ctx) {
  const seed = driver.id * 17 + (ctx.epithetSalt || 0);
  const arch = ctx.archetype || 'Dark Horse';
  const POOLS = {
    Champion: ['The Standard-Bearer', 'The Benchmark', 'The Untouchable', 'The Emperor', 'The Kingpin'],
    'Comeback Specialist': ['The Comeback King', 'Sunday\'s Executioner', 'The Great Escape Artist', 'The Recovery Man', 'The Backmarker\'s Nightmare'],
    'Rain Master': ['The Rain God', 'The Storm Chaser', 'The Aquaplane Artist', 'The Monsoon Maestro', 'The Puddle Prince'],
    'Qualifying Beast': ['The Saturday Specialist', 'The Pole Hunter', 'The One-Lap Assassin', 'Mr Saturday', 'The Grid Sniper'],
    'Tyre Whisperer': ['The Tyre Whisperer', 'The Long-Run Sorcerer', 'The Rubber Alchemist', 'The Stint King', 'The Deg Slayer'],
    Aggressor: ['The Enforcer', 'The Streetfighter', 'The Bulldozer', 'The Wrecking Ball', 'El Toro'],
    Metronome: ['The Metronome', 'The Silent Killer', 'The Machine', 'Old Reliable', 'The Assassin in Plain Sight'],
    Racer: ['The Overtaker', 'The Sunday Punisher', 'The Duelist', 'The Wheel-to-Wheel King', 'The Closer'],
    'Dark Horse': ['The Dark Horse', 'The Joker in the Pack', 'The Wildcard', 'The Ambusher', 'The Sleeper']
  };
  const base = pick(POOLS[arch] || POOLS['Dark Horse'], seed);
  if (natAdj(ctx.nationality) && hash(seed + 3) % 3 === 0) {
    return pick([base, `${natAdj(ctx.nationality)}'s Finest`, `The Flying ${natAdj(ctx.nationality)}man`], seed + 5);
  }
  return base;
}
export function seasonEpithet(driver, facts, ctx) {
  const seed = driver.id * 29 + ctx.year;
  const wins = Number(facts.wins),
    poles = Number(facts.poles),
    pods = Number(facts.podiums);
  const crashes = Number(facts.crashes),
    dnfs = Number(facts.dnfs),
    wet = Number(facts.wet_wins),
    races = Number(facts.races);
  if (ctx.firstTitle && ctx.runnerUps >= 1) return pick(['The Vindicated', 'King at Last', 'The Shadow-Slayer'], seed);
  if (ctx.wonTitleThisSeason && ctx.titles >= 3) return pick(['The Immortal', 'The Emperor', 'The GOAT-in-Waiting'], seed);
  if (ctx.wonTitleThisSeason && ctx.titles === 2) return pick(['The Dynasty Builder', 'Back-to-Back King', 'The Serial Champion'], seed);
  if (ctx.firstTitle) return pick(['The New King', 'Champion of the World', 'The Coronation'], seed);
  if (ctx.lostCrown) return pick(['The Fallen King', 'The Dethroned', 'Yesterday\'s Champion'], seed);
  if (facts.championship_position === 2 && ctx.gapToTitle <= 35) return pick(['The Nearly-Man', 'So Close, So Far', 'The Eternal Runner-Up'], seed);
  if (wet >= 2) return pick(['The Rain God', 'Master of the Storm', 'The Monsoon King'], seed);
  if (wins >= 8) return pick(['The Dominator', 'The Bulldozer', 'The Relentless'], seed);
  if (crashes >= 3) return pick(['The Crash Merchant', 'The Wrecking Ball', 'Mr Fragile'], seed);
  if ((ctx.bigComebacks ?? 0) >= 3) return pick(['The Comeback King', 'Sunday\'s Executioner', 'The Great Escape Artist'], seed);
  if (poles >= 6) return pick(['Mr Saturday', 'The Pole Hunter', 'The Qualifying Ace'], seed);
  if ((ctx.phase === 'Rookie' || ctx.phase === 'Rising Star') && (wins >= 1 || pods >= 2)) return pick(['The Wonderkid', 'The Prodigy', 'The Future'], seed);
  if (dnfs === 0 && races >= 15 && pods >= 1) return pick(['The Machine', 'Old Reliable', 'The Ironman'], seed);
  if (pods === 0 && facts.championship_position > 12) return pick(['The Journeyman', 'The Grinder', 'The Battler'], seed);
  if (wins >= 3) return pick(['The Winner', 'Sunday\'s Star', 'The Closer'], seed);
  if (pods >= 4) return pick(['The Podium Regular', 'The Consistent One', 'Mr Reliable'], seed);
  return driverEpithet(driver, ctx);
}
export function careerChapterText(driver, facts, ctx) {
  const seed = driver.id * 7 + ctx.year;
  const sn = surname(driver.name);
  const nat = natAdj(ctx.nationality);
  const w = ctx.careerWins,
    t = ctx.titles;
  const epithet = driverEpithet(driver, ctx);
  const paras = [];
  if (ctx.firstTitle && ctx.runnerUps >= 1) {
    paras.push(pick([`For years ${sn} was cast as the great nearly-man — ${ctx.runnerUps} time${ctx.runnerUps > 1 ? 's' : ''} a runner-up, forever a fraction short, the talent nobody doubted and the title nobody thought he'd win. In ${ctx.year} the story finally turned. ${sn} is a World Champion, and the paddock has run out of ways to call him second best.`, `The shadow lifted in ${ctx.year}. After ${ctx.runnerUps} season${ctx.runnerUps > 1 ? 's' : ''} of finishing behind, of hearing that he was the best driver never to win it, ${sn} answered the only way that ever mattered — by taking the World Championship for himself. They can call him ${epithet} now; they can't call him a runner-up.`, `Every great champion has a season of vindication, and ${ctx.year} was ${sn}'s. The runner-up finishes, the near-misses, the whispers that he didn't quite have the killer instinct — all of it was buried under a title that was ${w} wins and a lifetime of doubt in the making.`], seed));
  } else if (ctx.firstTitle) {
    paras.push(pick([`${sn} is a World Champion. The ${ctx.year} title is the culmination of everything the ${nat ? nat + ' ' : ''}driver has been building toward, ${w} career wins deep, and it announces ${epithet} as a force the grid will now measure itself against.`, `In ${ctx.year}, ${sn} took the crown for the first time — the moment a fast driver becomes a great one. The championship confirms what the stopwatch had been hinting at for seasons: this is a driver built for the very top.`], seed + 1));
  } else if (t >= 2 && ctx.wonTitleThisSeason) {
    paras.push(pick([`A ${t}-time World Champion, and no longer merely a great driver but the architect of something like a dynasty. ${sn} defended the crown in ${ctx.year} with the settled menace of a man who has decided the championship belongs to him by default.`, `${t} titles. ${w} wins. In ${ctx.year} ${sn} did not so much win the championship as reclaim what everyone assumed was already his. ${epithet} is now a name spoken in the same breath as the immortals.`], seed + 2));
  } else if (ctx.lostCrown) {
    paras.push(pick([`The crown slipped in ${ctx.year}. The defending champion could only watch as the title he had held was carried off by another, finishing P${facts.championship_position} in a season that asked hard questions of a driver used to answering them. ${sn} has been dethroned — and a dethroned champion is the most dangerous animal in the paddock.`, `${ctx.year} was the year ${sn} learned how quickly a kingdom can be lost. The reigning World Champion surrendered the title and finished P${facts.championship_position}, and the winter that follows will be about one thing only: how a champion responds to being beaten.`], seed + 3));
  } else if (facts.championship_position === 2 && ctx.gapToTitle <= 35) {
    paras.push(pick([`So close it must have hurt. ${sn} carried the fight to the final rounds of ${ctx.year} and came up ${ctx.gapToTitle} points short — runner-up again, the eternal bridesmaid of a career that keeps arriving at the door of greatness without ever quite walking through it.`, `Another year, another near-miss. ${ctx.year} saw ${sn} push the champion all the way and still fall ${ctx.gapToTitle} points short. The talent is beyond question; the title, maddeningly, remains just out of reach.`], seed + 4));
  } else if (ctx.phase === 'Rookie') {
    paras.push(pick([`Formula 1 has a new name to reckon with. ${sn} arrived in ${ctx.year} carrying the weight of enormous expectation, and if the rough edges are still visible, so is a ceiling that has scouts and rivals alike sitting up. This is the beginning of something.`, `Every legend starts somewhere, and ${sn}'s story opened in ${ctx.year}. Raw, fearless, and quicker than a debutant has any right to be — the ${nat ? nat + ' ' : ''}rookie is a work in progress with the outline of a star.`], seed + 5));
  } else if (ctx.phase === 'Rising Star') {
    paras.push(pick([`${sn} is no longer a prospect but a genuine threat. Season by season the ${nat ? nat + ' ' : ''}driver has closed the gap to the front, and ${ctx.year} — ${w} career wins and climbing — was the year the paddock stopped talking about potential and started talking about titles.`, `The apprenticeship is over. ${sn} has grown into one of the most watchable drivers on the grid, ${epithet} in the making, and the only question left is not whether he can win a championship but when.`], seed + 6));
  } else if (ctx.phase === 'Veteran' || ctx.phase === 'Legend') {
    paras.push(pick([`${w} wins${t ? `, ${t} world title${t > 1 ? 's' : ''}` : ''}, and a place in the history of the sport already secured — ${sn} races now in the long, golden evening of a great career. Age has traded a fraction of the raw speed for a wealth of guile, and ${epithet} remains a name that lifts a grandstand.`, `They don't make many like ${sn} any more. ${w} career victories deep${t ? ` and a ${t}-time champion` : ''}, the ${nat ? nat + ' ' : ''}veteran has nothing left to prove and races on for the purest reason of all — because nobody has yet found a way to make him stop.`], seed + 7));
  } else if (ctx.phase === 'Journeyman') {
    paras.push(pick([`Not every career is measured in trophies. ${sn} has become one of the paddock's honest grafters — the driver who wrings every point from unforgiving machinery and earns the quiet respect of a garage that knows exactly what it has. A cult hero in the making, ${epithet} to the faithful.`, `${sn} is the beating heart of the midfield, a driver whose value never shows up on a podium but is felt every single Sunday. The wins may not come, but the fight always does.`], seed + 8));
  } else {
    paras.push(pick([`${sn} has settled into the role of established front-runner — ${w} career wins${t ? ` and a world title` : ''} to his name, and a reputation as ${epithet}, a driver the grid takes very seriously indeed.`, `Consistent, quick, and quietly formidable, ${sn} has spent ${ctx.year} reminding everyone that greatness is often built not in fireworks but in the relentless accumulation of good days.`], seed + 9));
  }
  const bits = [];
  if (Number(facts.wins) > 0) bits.push(`${facts.wins} win${facts.wins > 1 ? 's' : ''}`);
  if (Number(facts.poles) > 0) bits.push(`${facts.poles} pole${facts.poles > 1 ? 's' : ''}`);
  if (Number(facts.podiums) > 0) bits.push(`${facts.podiums} podium${facts.podiums > 1 ? 's' : ''}`);
  const season2 = [];
  if (bits.length) season2.push(`The ledger for ${ctx.year} reads ${bits.join(', ')} across ${facts.races} starts`);else season2.push(`${ctx.year} was a lean campaign across ${facts.races} starts`);
  if (Number(facts.wet_wins) >= 1) season2.push(pick([`and it was in the rain that he truly came alive, ${facts.wet_wins} of those victories arriving in conditions that separate the brave from the rest`, `with ${facts.wet_wins} of them stolen from a soaking track, cementing a reputation as a driver reborn when the clouds gather`], seed + 11));
  if (Number(facts.crashes) >= 3) season2.push(pick([`— but ${facts.crashes} crashes told the other half of the story, the fine line between fearless and reckless crossed one too many times`, `, though ${facts.crashes} trips into the barriers left a season of what-might-have-beens and a winter of hard questions`], seed + 12));else if (Number(facts.dnfs) === 0 && Number(facts.races) >= 15) season2.push(pick([`, and he brought the car home every single time — a full season without a mechanical or a mistake, the mark of a complete operator`, `, finishing every race he started, the kind of metronomic reliability that wins championships as surely as raw pace`], seed + 13));
  if (ctx.teammate && ctx.teammateGap >= 100) season2.push(ctx.beatTeammate ? pick([`. Across the garage, ${surname(ctx.teammate)} was left ${ctx.teammateGap} points adrift — a mismatch that settled any debate about the team's pecking order`, `. ${surname(ctx.teammate)}, in the other car, finished ${ctx.teammateGap} points behind: the internal contest was over before it began`], seed + 14) : pick([`. On the wrong side of the garage all year, he trailed ${surname(ctx.teammate)} by ${ctx.teammateGap} points and the whispers about his future grew louder with every round`], seed + 15));
  paras.push(season2.join(' ').replace(/\s+—/g, ' —').replace(/\s+,/g, ',').trim() + '.');
  return paras.join('\n\n');
}
export function careerArcText(driver, seasons, ctx) {
  if (!seasons.length) return null;
  const sn = surname(driver.name);
  const nat = natAdj(ctx.nationality);
  const seed = driver.id * 3;
  const paras = [];
  const first = seasons[0];
  paras.push(pick([`The story of ${driver.name} began in ${first.year}, when ${nat ? `the ${nat} driver` : 'he'} arrived at ${first.team} carrying the kind of expectation that either makes a career or breaks it.`, `Every legend has a first chapter. ${sn}'s opened in ${first.year} at ${first.team}, a debut watched by a paddock that sensed something was coming.`, `${driver.name} rolled into Formula 1 in ${first.year} with ${first.team}, and the sport has not been quite the same since.`], seed));
  const beats = seasons.map((s, i) => {
    const s2 = driver.id * 41 + s.year;
    const parts = [];
    if (s.champion) {
      parts.push(pick([`${s.year} was the summit: ${s.wins} wins and the World Championship, the season that turned a fast driver into a great one`, `In ${s.year} he took it all — ${s.wins} victories and the title, the crown he had been chasing since the first day`, `${s.year} belonged to ${sn}: ${s.wins} wins, the championship, and a place in the history books secured`], s2));
    } else if (s.runnerUp) {
      parts.push(pick([`${s.year} brought heartbreak — runner-up by ${s.gap} points, so close he could taste it`, `In ${s.year} he came up agonisingly short, second in the standings and left to wonder what might have been`, `${s.year} was the year that got away: title runner-up, ${s.wins} wins, and a winter of hard questions`], s2));
    } else if (s.position <= 3) {
      parts.push(pick([`${s.year} saw him fighting at the sharp end, P${s.position} in the championship with ${s.wins} win${s.wins === 1 ? '' : 's'}`, `A genuine title threat in ${s.year}, finishing P${s.position} and announcing himself as one to fear`], s2));
    } else if (s.wins > 0) {
      parts.push(pick([`${s.year} delivered ${s.wins} win${s.wins === 1 ? '' : 's'} and P${s.position} overall — flashes of brilliance in a season of building`, `He tasted victory ${s.wins} time${s.wins === 1 ? '' : 's'} in ${s.year}, finishing P${s.position} as the pieces came together`], s2));
    } else if (s.crashes >= 3) {
      parts.push(`${s.year} was a bruising campaign — ${s.crashes} crashes and P${s.position}, the fine line between fearless and reckless crossed too often`);
    } else {
      parts.push(pick([`${s.year} was a season of graft, P${s.position} in the standings and every point hard-earned`, `${s.year} passed quietly, P${s.position} overall, the kind of year that tests a driver's resolve`], s2));
    }
    let line = parts.join(', ');
    if (s.keyVictory) line += pick([`. The highlight: ${s.keyVictory.replace(/^\d{4}\s/, '')}`, `. Unforgettable that year — ${s.keyVictory.replace(/^\d{4}\s/, '')}`], s2 + 1);else if (s.keyHeartbreak) line += `, though ${s.keyHeartbreak.replace(/^\d{4}\s/, '')}`;
    return line + '.';
  });
  const mid = Math.ceil(beats.length / 2);
  if (beats.length <= 3) paras.push(cap(beats.join(' ')));else {
    paras.push(cap(beats.slice(0, mid).join(' ')));
    paras.push(cap(beats.slice(mid).join(' ')));
  }
  paras.push(pick([`Which brings us to now, ${ctx.year} — ${ctx.titles ? `${ctx.titles}-time champion` : `${ctx.careerWins} wins deep`}, and a story still being written one weekend at a time.`, `And so the story continues into ${ctx.year}, ${ctx.careerWins} career wins and counting, the next chapter still unwritten.`], seed + 9));
  return paras.join('\n\n');
}
const ARCH_PERSONA = {
  Champion: ['carries himself with the unhurried calm of a man who has already conquered the mountain', 'radiates the quiet authority of a driver with nothing left to prove and everything still to win', 'wears success not as a comfort but as a challenge to do it all again'],
  'Comeback Specialist': ['seems to feed on adversity, growing calmer the worse the situation looks', 'treats a compromised weekend as a personal invitation to produce something unforgettable', 'is at his most dangerous when the odds are stacked against him'],
  'Rain Master': ['comes alive when the skies darken and lesser drivers start counting the laps to the flag', 'has an almost supernatural serenity in conditions that reduce the rest of the field to passengers', 'welcomes the chaos of a wet race the way others welcome a dry, predictable one'],
  'Qualifying Beast': ['lives for the single, savage lap on which everything hangs', 'chases the perfect qualifying lap with an obsession that borders on the monastic', 'treats Saturday afternoon as the purest examination a driver can face'],
  'Tyre Whisperer': ['plays a patient, calculating long game while the field burns itself out', 'trusts the numbers and his own uncanny feel where others trust only aggression', 'has the poker player\'s gift for winning the pot everyone else folds on'],
  Aggressor: ['races with his elbows out, his visor down, and not a single apology to offer', 'is happiest in the one place most drivers fear — side by side into a braking zone', 'gives no quarter, asks for none, and lights up a race the instant the lights go out'],
  Metronome: ['is unnervingly calm, mistake-free, and utterly relentless', 'grinds out results with a machine\'s consistency and a cardsharp\'s patience', 'lets the drama happen to other people while he quietly banks the points'],
  Racer: ['is a pure racer to his marrow, only truly alive when there is a car to hunt down', 'would rather race for tenth than cruise to fifth, every single time', 'treats every wheel-to-wheel moment as the reason he took up the sport'],
  'Dark Horse': ['operates in the shadows, dangerous precisely because nobody is watching', 'flies under the radar until, suddenly and inconveniently, he is on the podium', 'has made a career of being underestimated and quietly making people pay for it']
};
export function personalityText(driver, facts, ctx) {
  const seed = driver.id * 31 + ctx.year;
  const sn = surname(driver.name);
  const core = pick(ARCH_PERSONA[ctx.archetype] || ARCH_PERSONA['Dark Horse'], seed);
  const sentences = [`${cap(sn)} ${core}.`];
  if (facts.championship_position === 1) sentences.push(pick(['This season the pressure of favouritism sat on his shoulders like a familiar coat, and never once did the radio betray a flicker of doubt.', 'Winning has sharpened rather than softened him; the hunger that drove him to the top still burns behind the composed exterior.', 'Rivals pore over his onboards searching for weakness and keep coming away empty-handed.'], seed + 1));else if (ctx.lostCrown) sentences.push(pick(['Losing the crown has stripped away the serenity and left something harder and hungrier in its place.', 'There is a new edge to him now, the specific fury of a champion who has been reminded that nothing is owed.'], seed + 2));else if (facts.championship_position === 2 && ctx.gapToTitle <= 35) sentences.push(pick(['You can read the title that got away in the set of his jaw; this is a man carrying an ache that only a championship will cure.', 'The near-miss has left a visible edge — a driver with a point to prove and a growing impatience to prove it.'], seed + 3));
  if (Number(facts.crashes) >= 3) sentences.push(pick(['The same fearlessness that makes him thrilling to watch tipped, too often this year, into the barriers.', 'When the red mist descends the speed is otherworldly and the consequences, occasionally, are expensive.'], seed + 4));
  if (ctx.phase === 'Rookie' || ctx.phase === 'Rising Star') sentences.push(pick(['There is a fearlessness here that only youth allows, and a learning rate that has the whole paddock recalibrating its expectations.', 'The rough edges are obvious, but so is a ceiling that keeps rising every time he climbs into the car.'], seed + 5));else if (ctx.phase === 'Veteran' || ctx.phase === 'Legend') sentences.push(pick(['The years have layered a strategist\'s patience over the racer\'s instinct, and the combination is quietly devastating.', 'He races now with the wisdom of a man who has seen every kind of afternoon a circuit can throw at him.'], seed + 6));
  return sentences.slice(0, 3).join(' ');
}
const ARCH_STYLE = {
  Champion: ['leaves a rival not a single weakness to exploit', 'manages a grand prix like a chess grandmaster, three moves ahead of the field', 'wins in whatever manner the afternoon demands — from the front, through the pack, in the dry, in the wet'],
  'Comeback Specialist': ['charges relentlessly, turning a bad grid slot into a highlight reel', 'saves his very best driving for the moments when there is ground to be made up', 'slices through traffic with a decisiveness that makes the impossible look routine'],
  'Rain Master': ['finds grip in the wet where rivals find only guardrail', 'dances an evil, sliding car through standing water as if it were bone dry', 'turns a soaked circuit into a private playground while the rest survive'],
  'Qualifying Beast': ['extracts a qualifying lap that has no business being that quick', 'commits to corners on a single lap that make his own engineers wince', 'lights up the timing screens when it is one lap, one chance, everything on the line'],
  'Tyre Whisperer': ['makes a one-stop strategy work on a day the field swears it can\'t be done', 'nurses a set of tyres to the flag and pounces in the closing laps', 'wins with feel and patience where others reach only for aggression'],
  Aggressor: ['overtakes fearlessly, conjuring moves the rest of the grid only dream about', 'attacks from lights to flag, with subtlety very much optional', 'turns every braking zone into a duel and most of those duels into passes'],
  Metronome: ['never puts a wheel wrong across a full race distance', 'delivers the same lap time, lap after lap after lap, until the race comes to him', 'has turned pure consistency into a genuine, points-hoovering weapon'],
  Racer: ['makes the overtakes on Sunday that more cautious drivers spend the race avoiding', 'thrives in a scrap and reads a defensive move a full lap before it happens', 'turns midfield chaos into points through sheer, bloody-minded racecraft'],
  'Dark Horse': ['picks his moment with a poacher\'s patience and strikes when least expected', 'over-delivers relative to the machinery beneath him, weekend after weekend', 'has a gift for being exactly where the opportunity lands']
};
const ATTR_STRENGTH = {
  qualifying_pace: 'blistering one-lap pace',
  race_pace: 'devastating long-run speed',
  tyre_management: 'exceptional tyre management',
  wet_weather: 'world-class wet-weather craft',
  aggression: 'fearless aggression',
  consistency: 'metronomic consistency',
  adaptability: 'rare adaptability to any car',
  starts: 'explosive getaways off the line',
  defending: 'an impregnable defence',
  overtaking: 'ruthless overtaking',
  racecraft: 'complete racecraft',
  pressure_handling: 'ice-cold nerve under pressure',
  clutch_factor: 'a habit of delivering exactly when it matters most',
  mechanical_sympathy: 'a mechanic\'s intuitive feel for the car'
};
const ATTR_WEAKNESS = {
  qualifying_pace: 'a nagging one-lap deficit on Saturdays',
  race_pace: 'a shortfall in outright race pace',
  tyre_management: 'a tendency to chew through his tyres',
  wet_weather: 'visible discomfort once the rain arrives',
  aggression: 'a passivity in the moments that demand a killer instinct',
  consistency: 'a costly streak of inconsistency',
  adaptability: 'a struggle to adapt when the car shifts beneath him',
  starts: 'a persistent weakness off the line',
  defending: 'a vulnerability under late braking',
  overtaking: 'a reluctance to commit to the decisive move',
  racecraft: 'racecraft that is still being polished',
  pressure_handling: 'nerves that surface when the stakes peak',
  clutch_factor: 'a habit of fading in the decisive moments',
  mechanical_sympathy: 'a heavy touch that punishes the machinery'
};
const ATTR_KEYS = Object.keys(ATTR_STRENGTH);
const topAttrs = (attrs, n) => ATTR_KEYS.filter(k => attrs[k] != null).sort((a, b) => Number(attrs[b]) - Number(attrs[a])).slice(0, n);
const bottomAttrs = (attrs, n) => ATTR_KEYS.filter(k => attrs[k] != null).sort((a, b) => Number(attrs[a]) - Number(attrs[b])).slice(0, n);
export function drivingStyleText(driver, facts, ctx) {
  const seed = driver.id * 53 + ctx.year;
  const base = pick(ARCH_STYLE[ctx.archetype] || ARCH_STYLE['Dark Horse'], seed);
  const top = topAttrs(ctx.attrs || {}, 2);
  const sentences = [`On track, he ${base}.`];
  if (top.length) sentences.push(`His game is built on ${ATTR_STRENGTH[top[0]]}${top[1] ? ` and ${ATTR_STRENGTH[top[1]]}` : ''}, weapons he has spent a career sharpening.`);
  if (Number(facts.wet_wins) >= 1) sentences.push(pick(['This season added another chapter to a growing wet-weather legend.', `${facts.wet_wins} win${facts.wet_wins > 1 ? 's' : ''} in the rain this year only deepened the mystique.`], seed + 1));else if (Number(facts.poles) >= 5) sentences.push(`With ${facts.poles} poles, the Saturday speed reached a new and frightening peak.`);else if (ctx.phase === 'Veteran') sentences.push('The style has mellowed with the years into something more calculated, more economical, no less effective.');
  return sentences.slice(0, 3).join(' ');
}
export function strengthsText(driver, facts, ctx) {
  const seed = driver.id * 71 + ctx.year;
  const top = topAttrs(ctx.attrs || {}, 3);
  const lead = top.map(k => ATTR_STRENGTH[k]);
  let text = `At his best he brings ${lead.slice(0, 2).join(', ')}${lead[2] ? `, and ${lead[2]}` : ''} to bear`;
  const extras = [];
  if (Number(facts.wins) >= 5) extras.push(`${facts.wins} victories this year underlined a driver who has made winning a habit`);
  if (Number(facts.wet_wins) >= 2) extras.push('the rain is where he becomes untouchable');
  if (Number(facts.dnfs) === 0 && Number(facts.races) >= 15) extras.push('and he pairs that speed with bankable, race-every-lap reliability');
  if (extras.length) text += `. ${cap(extras.join('; '))}`;
  return text.replace(/\.\.$/, '.') + '.';
}
export function weaknessesText(driver, facts, ctx) {
  const seed = driver.id * 97 + ctx.year;
  const bottom = bottomAttrs(ctx.attrs || {}, 2).map(k => ATTR_WEAKNESS[k]);
  const parts = [];
  if (bottom.length) parts.push(`The book on him points to ${bottom.join(' and ')}`);
  if (Number(facts.crashes) >= 3) parts.push(`${facts.crashes} crashes this season handed his critics all the ammunition they needed`);else if (Number(facts.podiums) === 0 && facts.championship_position > 10) parts.push('a campaign that never once caught fire at the front');
  if (ctx.age != null && ctx.age >= 37) parts.push('and there are the first, faint signs that the physical peak is now behind him');
  if (!parts.length) return 'Few obvious flaws remain in a strikingly rounded package — the search for weakness has become a search for hairline cracks.';
  return cap(parts.join('; ')) + '.';
}
export function teamRelationshipText(driver, facts, ctx) {
  const seed = driver.id * 131 + ctx.year;
  const t = facts.team,
    sn = surname(driver.name);
  if (ctx.teammate) {
    const mate = surname(ctx.teammate),
      gap = ctx.teammateGap;
    if (ctx.beatTeammate && gap >= 100) return pick([`Inside ${t}, there is no debate about the number one. ${sn} left ${mate} ${gap} points adrift, and the garage — the strategists, the engineers, the upgrade priorities — has quietly reorganised itself around him.`, `${t} is ${sn}'s team in all but the paperwork. A ${gap}-point demolition of ${mate} across the season settled the internal pecking order in the most emphatic terms imaginable.`], seed);
    if (!ctx.beatTeammate && gap >= 100) return pick([`A bruising year on the wrong side of the ${t} garage: comprehensively outscored by ${mate} to the tune of ${gap} points, with the uncomfortable questions about his future growing louder by the round.`, `The ${t} garage tilted decisively toward the other side of it this year. Beaten by ${mate} by ${gap} points, ${sn} spent the season fighting as much for his seat as for silverware.`], seed + 1);
    return pick([`A close, respectful and occasionally spiky rivalry with ${mate} kept the ${t} garage humming with tension all year — only ${gap} points split them at the flag, and neither gave an inch.`, `${sn} and ${mate} pushed each other to the edge and dragged ${t} along for the ride, an internal contest so tight (${gap} points) that it became the team's own private championship.`], seed + 2);
  }
  return pick([`${sn} carries ${t}'s hopes as its undisputed leader, the reference point around which the whole project is built.`, `The relationship with ${t} is settled and total — ${sn} is the driver the team leans on when it matters.`], seed + 3);
}
export function championshipLegacyText(driver, ctx) {
  const seed = driver.id * 197 + ctx.year,
    sn = surname(driver.name);
  const t = ctx.titles,
    w = ctx.careerWins;
  if (t >= 3) return pick([`${t} World Championships place ${sn} beyond mere greatness and into the rarefied company of the sport's true immortals — a name that will headline the record books for as long as they are kept.`, `With ${t} titles and ${w} wins, ${sn} is no longer chasing a legacy but curating one; the debate has moved on from whether he belongs among the all-time greats to exactly where on that list he sits.`], seed);
  if (t === 2) return pick([`Two World Championships confirm ${sn} as a genuine great of the era, ${w} wins deep and with the aura of a driver who has learned how to win the biggest prize and rather likes the feeling.`, `A two-time World Champion, ${sn} has crossed the line that separates the very good from the historically significant. The only question now is how high the ceiling really goes.`], seed + 1);
  if (t === 1) return pick([`A World Champion with ${w} career wins — the crown secured, the doubters silenced, and the whole of the sport now watching to see whether one title becomes a collection.`, `${sn} has the one thing every driver chases and most never touch: a World Championship. ${w} wins and counting, this is a legacy that has found its foundation stone.`], seed + 2);
  if (ctx.runnerUps >= 2) return `${ctx.runnerUps} times a championship runner-up, ${sn} is the great unfulfilled talent of his era — brilliant, cursed, and still chasing the crown his ability has long deserved.`;
  if (w >= 15) return `${w} grand prix victories and a shelf of near-misses; ${sn} has everything a legacy needs except the one line that would complete it — a World Championship.`;
  if (w >= 1) return `${w} career win${w > 1 ? 's' : ''} banked and a reputation growing — the early chapters of a legacy still very much being written.`;
  return 'A legacy yet to be built — every point a brick, every weekend a page in a story still finding its shape.';
}
export function seasonNarratives(driver, facts, ctx) {
  const seed = driver.id * 211 + ctx.year;
  const tags = [];
  if (ctx.firstTitle && ctx.runnerUps >= 1) tags.push(pick(['The Shadow Lifts', 'Vindication at Last', 'From Nearly-Man to Champion'], seed));else if (ctx.firstTitle) tags.push(pick(['Champion of the World', 'The New King', 'Crowned at Last'], seed + 1));else if (ctx.wonTitleThisSeason && ctx.titles >= 2) tags.push(pick(['Dynasty in the Making', 'The Serial Champion', 'Untouchable at the Top'], seed + 2));
  if (ctx.lostCrown) tags.push(pick(['The Fall of a Champion', 'Dethroned', 'Uneasy Lies the Crown'], seed + 3));
  if (facts.championship_position === 2 && ctx.gapToTitle <= 35) tags.push(pick(['So Near, So Far', 'The Nearly-Man', 'Heartbreak by a Whisker'], seed + 4));
  if (Number(facts.wet_wins) >= 2) tags.push(pick(['Rain God', 'Master of the Storm', 'Born for the Wet'], seed + 5));
  if (ctx.archetype === 'Comeback Specialist' || ctx.bigComebacks >= 2) tags.push(pick(['The Comeback King', 'No Grid Slot Is Safe', 'Sunday\'s Executioner'], seed + 6));
  if (Number(facts.crashes) >= 3) tags.push(pick(['Living on the Edge', 'The Crash Merchant', 'All or Nothing'], seed + 7));
  if (ctx.phase === 'Rookie' || ctx.phase === 'Rising Star') tags.push(pick(['The Teenage Sensation', 'Wonderkid', 'The Next Big Thing'], seed + 8));
  if (ctx.phase === 'Veteran') tags.push(pick(['The Old Guard', 'Evergreen', 'The Wise Head'], seed + 9));
  if (Number(facts.poles) >= 6) tags.push(pick(['Saturday\'s King', 'The Pole Machine', 'One-Lap Wonder'], seed + 10));
  if (ctx.phase === 'Journeyman') tags.push(pick(['The Underdog', 'Cult Hero', 'The Midfield Warrior'], seed + 11));
  if (!tags.length) tags.push(pick(['Quietly Building', 'The Steady Hand', 'Under the Radar'], seed + 12));
  return [...new Set(tags)].slice(0, 4);
}
export function collectSeasonMemories(db, driverId, year) {
  const races = db.prepare(`
    SELECT rw.race_name, rw.weather, sr.grid_position gp, sr.finishing_position fp,
           sr.dnf, sr.dnf_reason, sr.grand_slam gs
    FROM session_results sr
    JOIN race_weekends rw ON rw.id = sr.race_weekend_id
    JOIN seasons s ON s.id = rw.season_id
    WHERE sr.driver_id = ? AND s.year = ? AND sr.session_type = 'race'
    ORDER BY rw.round_number
  `).all(driverId, year);
  const wet = w => ['wet', 'heavy_rain', 'mixed', 'changing', 'extreme', 'light_rain'].includes(w);
  const victories = [],
    heartbreaks = [];
  for (const r of races) {
    if (r.fp === 1 && !r.dnf) {
      if (r.gs) victories.push(`${year} ${r.race_name} — a perfect Grand Slam: pole, win, fastest lap, every lap led`);else if (r.gp != null && r.gp >= 15) victories.push(`${year} ${r.race_name} — an astonishing victory from P${r.gp} on the grid`);else if (r.gp != null && r.gp >= 8) victories.push(`${year} ${r.race_name} — a charge to victory from P${r.gp}`);else if (wet(r.weather)) victories.push(`${year} ${r.race_name} — a masterclass win in treacherous ${r.weather.replace('_', ' ')} conditions`);
    }
    if (r.dnf && /rash|ollision|ccident/i.test(r.dnf_reason ?? '') && r.gp != null && r.gp <= 4) {
      heartbreaks.push(`${year} ${r.race_name} — crashed out from P${r.gp} on the grid, throwing away a certain podium`);
    }
    if (r.dnf && !/rash|ollision|ccident/i.test(r.dnf_reason ?? '') && r.gp != null && r.gp <= 3) {
      heartbreaks.push(`${year} ${r.race_name} — retired from P${r.gp} with ${(r.dnf_reason || 'a failure').toLowerCase()}, heartbreak through no fault of his own`);
    }
  }
  return {
    victories: victories.slice(0, 3),
    heartbreaks: heartbreaks.slice(0, 3)
  };
}
export function raceMediaLine(driver, ctx) {
  const s = ctx.stats;
  const seed = driver.id * 999 + (ctx.weekendId || 0);
  const sn = surname(driver.name);
  const ep = driverEpithet(driver, {
    archetype: ctx.archetype,
    nationality: ctx.nationality,
    epithetSalt: 0
  });
  const P = {
    streak3: [`They are calling him ${ep} now, and who could argue — ${s.streak} straight wins and a paddock out of superlatives.`, `${s.streak} on the bounce. ${sn} isn't racing the field any more; the field is racing for the right to be beaten by him.`, `A ${s.streak}-win streak has turned ${sn} from contender into phenomenon. Somebody, anybody, is asked each weekend how you stop ${ep}. Nobody has an answer.`, `${sn} is rewriting the record books in real time — ${s.streak} in a row, imperious, untouchable, terrifying.`],
    hotWins: [`${s.wins} wins in five races has made ${sn} the only story in the sport. ${cap(ep)} is in the form of his life.`, `The form guide reads like a misprint: ${sn} is winning almost everything he touches, and the nickname ${ep} has never felt more earned.`, `${sn} has found a gear nobody else can reach — ${s.wins} wins from five and a growing sense of inevitability.`],
    crashes: [`The knives are out for ${sn}. ${s.crashes} self-inflicted retirements in five races, and the pundits who once purred about ${ep} are now sharpening their columns.`, `${sn}'s all-or-nothing streak has become all-nothing — ${s.crashes} shunts in five weekends and a reputation taking as much damage as the cars.`, `Questions, and not the polite kind, are being asked about ${sn}'s judgement after ${s.crashes} avoidable crashes in five races.`, `From ${ep} to liability in a month — ${s.crashes} crashes in five races and a paddock wondering aloud where the composure went.`],
    cursed: [`${sn} cannot catch a break — ${s.dnfs} retirements in five weekends, and the sympathy is curdling, unfairly, into scrutiny.`, `A cursed run for ${ep}: ${s.dnfs} DNFs in five races through little fault of his own, a championship quietly haemorrhaging away with each one.`, `The gremlins have moved into ${sn}'s garage — ${s.dnfs} retirements in five races and a title slipping through his fingers in real time.`],
    momentum: [`${sn} is the momentum driver of the moment, ${ep} back to his devastating best — a win backed by relentless podiums.`, `Everything ${sn} touches is turning to silverware; ${ep} is riding a wave and the confidence is written all over him.`, `${sn} has the bit firmly between his teeth — winning, and rarely off the rostrum when he isn't.`],
    podiumWall: [`${sn} is on the podium almost every weekend now, ${ep} quietly assembling a championship case brick by patient brick.`, `Metronomic brilliance from ${sn} — the rostrum has become a second home, and the title picture is bending his way.`, `${sn} keeps stacking podiums with the calm of ${ep}, and the paddock is finally paying the attention he deserves.`],
    comeback: [`The comeback stories write themselves around ${ep} — ${sn} is the most-watched charger on the grid, and the crowd knows it.`, `${sn} has made a habit of Sunday heroics, carving through the field like ${ep} and turning every recovery into must-watch drama.`, `Whatever the grid slot, ${sn} makes it appointment television by the flag. ${cap(ep)}, they call him, and the barriers agree.`],
    ironPoints: [`Points in five straight for ${sn} — ${ep} at his most quietly excellent, dependable to the last decimal.`, `${sn} just keeps banking points, unspectacular and utterly relentless — the ${ep} approach in its purest form.`, `No fireworks, just remorseless accumulation. ${sn} is proving that ${ep} wins championships too.`],
    barren: [`Five weekends without a point for ${sn}, and the questions have stopped being polite. The ${ep} nickname suddenly reads like a cruel joke.`, `${sn} is stuck in the mud — five races, zero points, and a spotlight turning uncomfortably hot.`, `The shine has come off ${sn} in a hurry: a pointless five-race spell and a growing sense that something needs to change.`],
    warming: [`${sn} is creeping into the front-running conversation, and the whispers of ${ep} are starting again.`, `A couple of sharp Sundays have the paddock reappraising ${sn} — the podiums are coming, and so is the attention.`, `${sn} is trending upward, ${ep} rediscovering the range, and rivals would do well to take note.`],
    scrappy: [`Flashes of the old ${ep} from ${sn}, buried under bad Sundays — a maddening watch for anyone who knows the ceiling.`, `${sn}'s talent keeps peeking through the mistakes; the potential is blinding, the results frustratingly not.`, `A scrappy stretch for ${sn} — devastating one weekend, invisible the next, and nobody quite sure which will show up.`],
    midfield: [`${sn} continues his honest, unglamorous work in the midfield, earning the quiet respect that ${ep} has always commanded from those who watch closely.`, `No headlines for ${sn}, just dependable, gritty racing in the pack — the sort that never trends but always counts.`, `${sn} remains the paddock's reliable midfield presence, ${ep} to a loyal few, wringing every ounce from the machinery he's given.`, `A steady, uncomplaining weekend for ${sn} — doing precisely the job the car allows, and doing it without fuss.`]
  };
  let key;
  if (s.streak >= 3) key = 'streak3';else if (s.wins >= 3) key = 'hotWins';else if (s.crashes >= 2) key = 'crashes';else if (s.dnfs >= 3) key = 'cursed';else if (s.streak >= 1 && s.podiums >= 3) key = 'momentum';else if (s.podiums >= 4) key = 'podiumWall';else if (s.comebacks >= 2) key = 'comeback';else if (s.points === 5) key = 'ironPoints';else if (s.points === 0) key = 'barren';else if (s.podiums >= 2) key = 'warming';else if (s.dnfs >= 1 && s.points <= 2) key = 'scrappy';else key = 'midfield';
  return pick(P[key], seed);
}
