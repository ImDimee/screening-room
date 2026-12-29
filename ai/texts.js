// The same texts as the .txt files beside this one, for the version that is one single file. The .txt files are the ones to change:
// a test stops the build when the two are not alike.
// tested: true only after the format passed its own test on clips it had not seen (stage/own-editor-v2/brain/PROOF.md).

/** Untested formats are shown, with "not tested yet" beside them. Has to be false in a version for other people. */
export const SHOW_UNTESTED = false;

export const GUIDE = `WHAT MAKES A CLIP WORK

A clip is one small story. Somebody wants something, something stands in the way, and then we find out. Before you cut, say in one sentence what this clip is about. If you cannot, look for a better moment.

FIND THESE TWO FIRST
Payoff: the moment the clip exists for. The win, the fail, the surprise, the joke, the answer.
Setup: the least a stranger must see or hear to understand that payoff. Who, what they want, what could go wrong.
Everything else has to earn its place between them.

WHAT IS EXCITING
A question opens and we want the answer.
Something can be lost: a life, an item, a lead, a bet, some pride.
The situation changes: a new person, a new plan, a sound from behind.
What happens is not what was expected.
A real reaction: a shout, a laugh, sudden silence.
Quiet can be exciting too. Somebody holding their breath before the jump is tension, not a pause.

WHAT IS BORING
Nothing changes: walking, waiting, menus, loading, looking for something.
The same thing again: a second try that ends like the first, a thought said twice.
Words that only describe what we can already see.
Greetings, thanks, talk about something else.
Anything after the payoff that adds nothing.
Loud can be boring too. Shouting without a reason is noise.

NEVER CUT THESE
The setup the payoff needs, even when it is slow. Shorten around it.
The short breath right before the payoff.
A sentence in the middle. Cut before its first word or after its last one.
The last word, and the first real reaction to the payoff.
A fact that makes the ending fair. Without it people feel cheated.

HOW TO CUT
Start as late as you can. The first second already shows movement or says something that matters.
Do not give the payoff away early, in the picture or in words on the screen.
Take out whole boring stretches rather than many tiny bits. Many tiny cuts can feel nervous.
When something is needed but long, keep its start and its end.
After a cut, the viewer still has to know where we are.
Give a big moment room. Speed comes from cutting what is dull, not from rushing what is good.
End soon after the payoff, on the reaction or the last word.

HOW LONG
As long as it stays interesting, and no longer. If you have no idea yet, try 15 to 40 seconds. A longer one needs new turns on the way. One clear payoff is worth more than three weak ones.

WHEN YOU ARE NOT SURE
Say so, and mark that part "listen" so the person can decide. You may have only some pictures and words, not the whole video. Never make up what happens between two pictures.
If nothing in the video is worth a clip, say that. It is a useful answer.
What the person asks for, and their own taste below, comes before everything above.`;

export const FORMAT_TEXTS = [
  { id: 'white-bar', tested: false, text: `Name: White bar
About: Face on top, game below, one line between them
Layout: white-bar
Length: 12 to 30 (a starting point)
Needs: a face camera in the picture

WHICH MOMENT FITS
One moment where the player expects one thing and gets another, and the face shows it. If the face does nothing, take another moment.

SETUP AND PAYOFF
The line in the bar is the setup, in at most eight words. It says what the player believes or plans, never what happens. The payoff is the turn in the game together with the face.

THE FIRST SECOND
Something already moves in the game, and the line can be read at once. No greeting, no walking up to it.

PACE
Few cuts. The face and the game have to stay together in time, so take out whole dull stretches and leave the main moment in one piece.

CAPTIONS
Two or three words at a time, white, close to the bar, in time with the voice. The line in the bar stays the same for the whole clip.

MUSIC AND EFFECTS
None needed. If there is music, it stays well under the voice. One closer look at the turn is enough.

THE END
Right after the reaction, on its last word.

NEVER
Give the ending away in the bar. Cover the eyes, the mouth or the thing that matters in the game. Change the line halfway.

A MADE-UP EXAMPLE
Raw: 70 seconds. A player digs down, talks about lunch, finds a chest, is sure it is a trap, opens it from far away, and a chicken walks out.
The line: "She knew it was a trap"
Keep 31 to 38: she finds the chest and says it is a trap. Take out 38 to 52: she walks around it and nothing changes. Keep 52 to 63: she opens it from far away, the chicken comes out, she stares at it and laughs.` },
  { id: 'camera-on-top', tested: false, text: `Name: Camera on top
About: Face camera above, the game below, words where they meet
Layout: moving-line
Length: 15 to 45 (a starting point)
Needs: a face camera in the picture

WHICH MOMENT FITS
A stretch where the player talks and plays at the same time and both matter: a fight they comment on, a plan that goes wrong while they explain it.

SETUP AND PAYOFF
The player's own words are the setup. Start on the sentence that says what they are trying to do. The payoff is when it works, fails or turns around.

THE FIRST SECOND
Start on the first word of a strong sentence, with the game already moving below.

PACE
Cut what does not lead to the payoff. Every cut takes the face and the game together. Leave a fight or a chase whole when it stays clear.

CAPTIONS
Three to six words at a time, white, where the two pictures meet. They follow the voice and never cover the face or the crosshair.

MUSIC AND EFFECTS
The voice comes first. Quiet music under it is fine. Go closer on the game for a detail that is hard to see on a phone.

THE END
On the last word that belongs to the payoff.

NEVER
Show a face from another moment than the game below it. Keep a long stretch where the player neither speaks nor does anything.

A MADE-UP EXAMPLE
Raw: 95 seconds. A player bets he can cross a lava lake with four blocks, checks his bag, crosses, drops one block, and makes it with half a heart.
Keep 12 to 17: "I have four blocks. Watch this." Take out 17 to 41: he looks through his bag. Keep 41 to 66: the crossing, the dropped block, the last jump. Take out 66 to 95: he talks about dinner.` },
  { id: 'question-on-top', tested: false, text: `Name: Question on top
About: One question stays on the screen until the video answers it
Layout: none
Length: 10 to 35 (a starting point)
Needs: nothing special

WHICH MOMENT FITS
Something with a clear yes or no, a number, or a who. Will it hold? How many are left? Who did it? The video has to show the answer, not only talk about it.

SETUP AND PAYOFF
The question is the setup: short, honest, and something a stranger would ask too. The payoff is the answer, seen in the picture.

THE FIRST SECOND
The question is there at once, and we already see what it is about.

PACE
Every piece either brings us closer to the answer or makes us doubt it. Take out all else. Go a little slower right before the answer.

CAPTIONS
The question stands at the top, white, one or two lines. It goes away when the answer comes. What is said can stand lower down, smaller than the question.

MUSIC AND EFFECTS
Music that builds can help. Take it down just before the answer.

THE END
A moment after the answer, just long enough to understand it.

NEVER
Ask something the clip does not answer. Answer it in the words on the screen before the picture does. Use a question everybody already knows the answer to.

A MADE-UP EXAMPLE
Raw: 60 seconds. Two friends stack boats to reach a roof. Five are not enough, six wobble, and with seven one of them gets up and falls off the other side.
The question: "How many boats does it take?"
Keep 4 to 9: the first boats and the roof above. Take out 9 to 24: they get more wood. Keep 24 to 33: five are not enough, six wobble. Keep 41 to 50: seven, he is up, and he falls.` },
  { id: 'story-cut', tested: false, text: `Name: Story cut
About: A longer stretch told as a short story, every word on the screen
Layout: none
Length: 25 to 58 (a starting point)
Needs: somebody who talks

WHICH MOMENT FITS
Something with at least two turns: a plan, a problem, a second problem, an end. The talking alone should make sense with the eyes closed.

SETUP AND PAYOFF
The setup is one sentence that says what is wanted or what went wrong. Take it from the recording. The payoff answers exactly that sentence.

THE FIRST SECOND
Start in the middle of something, on a sentence that makes people ask what happened. Leave out how the day began.

PACE
Keep the sentences that move the story. Take out repeats, side stories and long searches. Join sentences close together, and let one important silence stay.

CAPTIONS
Every spoken word, a few at a time, white, in the lower middle, exactly with the voice. Spell names the way the game shows them.

MUSIC AND EFFECTS
Quiet music that fits the mood. It may change when the story turns. Effects only where something really happens.

THE END
On the sentence or the picture that answers the beginning.

NEVER
Change the order so that something untrue seems to happen. Cut inside a sentence. Leave out the step that makes the end believable.

A MADE-UP EXAMPLE
Raw: 6 minutes. A player's horse is gone. He blames his neighbor, searches the neighbor's barn, finds only sheep, goes home, and the horse is standing in his kitchen.
Keep "My horse is gone, and I know who has it." Take out two minutes of walking. Keep the barn: "There are only sheep in here." Take out the second search, because it ends like the first. Keep the way through his front door and the moment he sees the horse. End on "Oh."` },
  { id: 'fast-montage', tested: false, text: `Name: Fast montage
About: Many strong moments, one after another, the best one last
Layout: none
Length: 12 to 30 (a starting point)
Needs: several good moments, five or more to start with

WHICH MOMENT FITS
Moments of one kind that work without words: hits, jumps, close calls, funny falls. Each is understood at a glance.

SETUP AND PAYOFF
The first moment shows what kind of clip this is. Each one after it is a little better or a little different. The strongest comes last.

THE FIRST SECOND
Already in the middle of a movement. A good way to start is the second best moment.

PACE
Try half a second to two seconds for each. Cut while things move. Let one longer moment in the middle breathe, so the end feels fast again.

CAPTIONS
None, or a few words at the start that say what it is. No spoken words to read.

MUSIC AND EFFECTS
Music carries it. Put the cuts on the beat and the best moment on the strongest beat. The person has to add a song of their own, so say where its strong beat should fall. Keep the game's own hit sounds.

THE END
Right after the last moment lands. No slow fade.

NEVER
Use the same moment twice. Fill up with weak ones to make it longer. Flash the screen or shake the picture all the time.

A MADE-UP EXAMPLE
Raw: 8 minutes of parkour. Five clean jumps, three falls, one jump that is saved with the very last block.
Start with a fall in midair, 1 second. Four clean jumps, less than a second each. One long jump with its landing, 2 seconds. Two more falls, quick. Last the saved jump, 2.5 seconds, and end when both feet stand.` },
];
