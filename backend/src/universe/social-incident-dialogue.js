import { finishConversation, crashConversation } from './social-finish-dialogue.js';
export function incidentConversation(c) {
  const p = c.performance,
    base = primaryIncidentConversation(c) ?? (p.positionChange ? crashConversation(c) : p.finishGap ? finishConversation(c) : null);
  if (!base) return null;
  if (p.finishGap && (p.penalty || p.penaltyNotice || p.positionChange)) {
    const e = p.finishGap,
      fact = e.summary;
    base.analysis += ' ' + fact + '.';
    base.driver += ' ' + fact + '.';
    base.pairs.unshift([c.name.split(' ')[0] + ': ' + fact + '.', 'Keep the on-track gap separate from the official result. Both belong in this discussion.']);
  }
  if (p.positionChange && (p.penalty || p.penaltyNotice)) {
    base.analysis += ' ' + p.positionChange.summary + '.';
    base.pairs.unshift([p.positionChange.summary + '. That was before we even got to the penalty.', 'A result with several chapters, unfortunately.']);
  }
  return base;
}
function primaryIncidentConversation(c) {
  const p = c.performance,
    n = c.name.split(' ')[0],
    r = p.retirement,
    e = p.penalty;
  if (p.penaltyNotice) {
    const amount = p.penaltyNotice.seconds ? `${p.penaltyNotice.seconds}s` : 'a time';
    return {
      pairs: [[`${n} has a penalty and I can already feel the argument arriving.`, `I am going to need more than a screenshot of the result before joining in.`], [`Can we establish what actually happened before the verdicts start.`, `A reasonable request on the internet. Brave.`], [`${amount} penalty. That is the bit making this result harder to read.`, `Yes. The classification alone does not tell us what changed.`], [`I want to enjoy the bits that went well without pretending the penalty isn't there.`, `Supporting a driver is mostly holding those two thoughts at once.`], [`The group chat has gone into full steward mode.`, `Nobody there has the explanation. Everyone has a ruling.`], [`Checking the final result before I post anything celebratory. Learning, slowly.`, `Personal growth, motorsport edition.`], [`Still here for ${n}. Still allowed to be frustrated.`, `That is pretty much the fan contract.`], [`I am not going to invent a lost win from a penalty notice.`, `Thank you. We do not even have his position before it.`], [`Sunday was supposed to be my relaxing day.`, `And yet you chose racing again.`], [`Taking a minute before reading the replies.`, `Probably the best strategy any of us has had today.`]],
      driver: `P${c.fp} in the classification, with ${amount} penalty. Thanks for the support this weekend.`,
      analysis: `${n} was classified P${c.fp} with ${amount} penalty recorded. The on-track finishing position is not supplied, so a specific demotion cannot be claimed.`,
      followup: `The penalty belongs in the discussion. Its exact effect on ${n}'s finishing position still needs context.`,
      team: `A penalty is part of ${n}'s result today. Thank you for staying with us through the weekend.`
    };
  }
  if (e) {
    const amount = e.seconds ? `${e.seconds} seconds` : 'the time penalty',
      lost = e.classified_finish - e.on_track_finish;
    const pairs = [[`Refreshed the timing and actually thought the app had broken.`, `It was ${amount}. The finishing order on track was different.`], [`Please stop describing ${n}'s classified result as if that was where he spent the race.`, `Both things matter though. The points are paid on the classification.`], [`${amount} and ${lost} places. That is such a horrible conversion rate.`, `I was prepared for a drop. I was not prepared for THAT drop.`], [e.on_track_finish === 1 ? `First to the flag and no win. I do not have the emotional equipment for this.` : e.on_track_finish <= 3 && e.classified_finish > 3 ? `I had already mentally put ${n} on the podium. Apparently there was a second ending.` : `I had already made my peace with the finish. Apparently there was a second ending.`, `Being a fan really should come with an undo button.`], [`You can rate ${n}'s driving today and still accept the penalty. We are allowed two thoughts.`, `Thank you. Every discussion is turning into pick a side and shout.`], [`This result is going to get reposted all week with absolutely no context.`, `At least put “penalty” in the caption. That is doing quite a lot of work here.`], [`I need ten minutes before anyone asks me how ${n}'s race went.`, `An extremely reasonable request. I need until next weekend.`], [`The flag used to feel like the point where I could relax. Very naive of me.`, `Checking the final classification is now part of the cooldown routine.`], [`Pretending the drive before the penalty never happened is not analysis either.`, `Nor does a decent drive erase the sanction. This is why this one is so frustrating.`], [`Trying to explain this result to someone who only saw the finish is going to take a while.`, `Start with the penalty. Save your emotional damage for the second paragraph.`]];
    if (/crash/i.test(e.text)) pairs[8] = [`The crash had already cost ${n}. Then the penalty arrived. What an afternoon.`, `One thing going wrong would apparently have been too straightforward.`];
    return {
      pairs,
      driver: `Crossed the line P${e.on_track_finish}, classified P${e.classified_finish} after ${e.seconds ? `the ${e.seconds}s penalty` : 'the penalty'}. Difficult to take. Thank you for staying with me through all of it.`,
      analysis: `${n} finished P${e.on_track_finish} on track and P${e.classified_finish} after ${amount}. That is a classification change, not ${lost} cars passing him. The disappointment is real; the distinction matters.`,
      followup: `The conversation around ${n} will split between the drive and the sanction. The notes establish the demotion; they do not establish why the penalty was issued.`,
      team: `The penalty changes our result for ${n}. A difficult ending to the weekend. Thank you for all your support.`
    };
  }
  if (r && c.dnf) {
    const when = r.final_lap ? 'the final lap' : r.lap ? `lap ${r.lap}` : 'the retirement',
      cause = r.cause?.toLowerCase() ?? 'the retirement',
      pos = r.position ? `P${r.position}` : null;
    const first = r.final_lap ? `The FINAL LAP. I have just been sitting here.` : `${n} out${r.lap ? ` on lap ${r.lap}` : ''}. That is a hard one to switch off from.`;
    const pairs = [[first, r.mechanical ? `The ${cause} makes it so much worse. How are you supposed to process that ending?` : `I keep thinking about everything that happened before the retirement.`], [r.mechanical ? `Calling that a “bottle” after a ${cause}. Did we follow the same race?` : `The DNF is the result. It is not a description of every lap ${n} drove.`, r.mechanical ? `A failed part is not a driver forgetting how to drive. Please.` : `Exactly. There is a whole race before those three letters.`], [pos ? `${pos} at one point. No finish. Those two facts next to each other are miserable.` : `Watching that race and getting nothing at the flag is a grim way to spend a Sunday.`, `I came here to watch cars and somehow acquired a personal problem.`], [r.final_lap ? `One lap. ONE. I cannot even be normal about this right now.` : `I was not ready for ${when} to be the end of his race.`, `The group chat has gone very quiet.`], [r.mechanical ? `I hope ${n} knows people can tell the difference between a bad drive and a broken car.` : `I hope the whole weekend does not get reduced to a single screenshot.`, `The messages tonight are going to be mostly people trying to say exactly that.`], [pos ? `Someone is going to see “DNF” tomorrow and never know how far up he got. That bothers me more than it should.` : `The classified results are going to make this afternoon look much simpler than it felt.`, `That is why I read the race discussion before deciding what kind of day someone had.`], [`Please do not ask me for a balanced take on ${n} yet.`, `Hydrate first. Balanced take on Tuesday at the earliest.`], [r.final_lap ? `I had mentally survived the race already. That was my mistake.` : `I kept looking for a reason this might not be the end of his afternoon.`, `The denial stage of following a racing driver is surprisingly long.`], [r.mechanical ? `The crash clip is going to travel further than the explanation about the ${cause}, isn't it.` : `I am dreading the instant verdicts on this one.`, `Then keep putting the explanation underneath it. Context is worth repeating.`], [`I want to say “onto the next one” but honestly I am still stuck in this one.`, `Same. Next weekend can wait a minute.`]];
    return {
      pairs,
      driver: `${r.final_lap ? 'The last lap.' : r.lap ? `Lap ${r.lap}.` : 'A retirement.'} ${pos ? `We reached ${pos} before it ended. ` : ''}${r.mechanical ? `The ${cause} is hard to take. ` : ''}Still processing this one. I see your messages. Thank you.`,
      analysis: `${n}${pos ? ` reached ${pos}` : ' was still in the race'} before ${r.mechanical ? `the ${cause}` : 'the retirement'}${r.final_lap ? ' on the final lap' : r.lap ? ` on lap ${r.lap}` : ''}. ${r.mechanical ? 'That is a reliability story, not evidence of a driving mistake.' : 'The recorded position and incident matter more than a glance at the DNF column.'}`,
      followup: pos ? `The absence of a finish does not erase ${n}'s work before the retirement. ${r.final_lap ? 'Losing it on the last lap is why this one will stay with people.' : 'The result alone leaves out the most interesting part of the drive.'}` : `For ${n}'s supporters, the frustration is about the race that was interrupted. A retirement does not make every preceding lap worthless.`,
      team: `${r.final_lap ? 'A final-lap retirement' : r.lap ? `Retirement on lap ${r.lap}` : 'A retirement'} for ${n}${r.mechanical ? ` following ${cause}` : ''}. All our support to our driver. We know how much this one hurts.`
    };
  }
  return null;
}
