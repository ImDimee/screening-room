// Plain requests the editor understands by itself. This is no AI: fixed words, times and rules.
// It never guesses at a deletion. What it is not sure of goes into `asks`, and the box shows it and asks with one button.
import { clock } from './changes.js';

const UNIT = '(?:minutes?|mins?|seconds?|secs?|s|m)', END = '(?![\\w:%])';
const T = `(?:\\d+:\\d{1,2}(?::\\d{1,2})?(?:\\.\\d+)?|\\d+(?:\\.\\d+)?\\s*${UNIT}?)${END}`;            // a time, also a bare number
const TU = `(?:\\d+:\\d{1,2}(?:\\.\\d+)?|\\d+(?:\\.\\d+)?\\s*${UNIT})${END}`;                          // a time that says it is one
export function seconds(text) {
  const s = String(text).trim().toLowerCase();
  if (s.includes(':')) return s.split(':').reduce((n, p) => n * 60 + parseFloat(p), 0);
  const v = parseFloat(s); return /\d\s*m(?:in|ins|inutes?)?$/.test(s) ? v * 60 : v;
}
const find = (re, s) => { const m = new RegExp(re, 'i').exec(s); return m && m.slice(1); };
const r2 = v => Math.round(v * 100) / 100;

const TAKE = '(?:cut|remove|delete|take|trim|get rid of|clean|clear|strip|skip|chop|erase|snip|crop|ditch|shave|drop|slice|throw|lose)';
const QUIET = '(?:boring|silences?|silent|pauses?|dead ?(?:air|space|spots?)|quiet|gaps?|empty|awkward|nothing happens|jump ?cuts?|dull)';
/** Words that need somebody who judges. This page only hears loud and quiet, so it says so and asks first. */
const JUDGE = '(?:boring|dull|nothing happens)', CLEAR = '(?:silences?|silent|pauses?|dead ?(?:air|space|spots?)|quiet|gaps?|empty|awkward|jump ?cuts?)';
const COLOR = '(?:red|blue|green|yellow|white|black|orange|pink|purple|cyan|gold|gray)';

const TYPOS = { vid: 'video', vids: 'video', vedio: 'video', viedo: 'video', vidoe: 'video', captoins: 'captions', capitons: 'captions', captons: 'captions', cpations: 'captions', captians: 'captions', captian: 'caption', captoin: 'caption', subtitels: 'subtitles', subtitls: 'subtitles', subs: 'subtitles',
  silense: 'silence', silances: 'silences', silance: 'silence', scilence: 'silence', silents: 'silences', pasues: 'pauses', puases: 'pauses', puase: 'pause', secons: 'seconds', secnds: 'seconds', secodns: 'seconds', seconts: 'seconds', secounds: 'seconds', secound: 'second', seccond: 'second', scond: 'second', sconds: 'seconds', secend: 'second', secends: 'seconds', minuets: 'minutes', mintues: 'minutes',
  zom: 'zoom', zomm: 'zoom', zoon: 'zoom', remvoe: 'remove', romove: 'remove', remov: 'remove', rmove: 'remove', reomve: 'remove', delte: 'delete', deleet: 'delete', dlete: 'delete', delet: 'delete', frist: 'first', fisrt: 'first', firts: 'first', lats: 'last', squre: 'square', sqaure: 'square', verticle: 'vertical', vertial: 'vertical', virtical: 'vertical',
  muisc: 'music', msuic: 'music', musci: 'music', lowder: 'louder', quiter: 'quieter', quietter: 'quieter', biger: 'bigger', smaler: 'smaller', slwo: 'slow', solw: 'slow', spped: 'speed', sped: 'speed', borring: 'boring', boreing: 'boring', borin: 'boring', teh: 'the', adn: 'and', nad: 'and', mak: 'make', amke: 'make', mkae: 'make', ad: 'add', tiktoc: 'tiktok', splt: 'split', beggining: 'beginning', begining: 'beginning', evrything: 'everything', brigther: 'brighter', grey: 'gray', colour: 'color', colours: 'colors', center: 'middle', centre: 'middle', plz: 'please', pls: 'please', u: 'you', ur: 'your', thru: 'to', cant: "can't", dont: "don't", wanna: 'want to', gimme: 'give me', lemme: 'let me', gonna: 'going to' };
const KEY = 'remove delete silence silences pauses boring caption captions subtitles second seconds minute minutes vertical square louder quieter volume music faster slower bigger smaller first split brighter darker'.split(' ');
const NUMBERS = { zero: 0, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const TENS = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, ninety: 90 };
/** Words that change nothing about what is meant, and the words the rules below know. Any other word makes the box ask first. */
const KNOWN = new Set((`a an the of from to until till through at my this that these those it its it's in on out for me us we i i'd i'm you your can could would will want like need just all any every everything only so please pls ok okay hey hi yo bro now here there then and also too with is are be do does did get got make made give let lets let's put have has go going into onto over by if think mean because someone guys dude thanks instead hear can't cannot nice cool
 video clip clips part parts piece pieces section sections bit bits thing stuff spot spots moment moments scene footage recording whole entire full long length total max exactly about around roughly under time times off up away down back again more less much lot little really very super way kind sort some one ones him them actually maybe basically right mark point line screen picture frame
 start starts beginning front end ends ending last first second third half before after middle top bottom left big bigger large larger huge small smaller tiny higher lower high low text texts word words caption captions subtitle subtitles title letters say says add show write turn set change speed fast faster slow slower slowly motion slowmo mo double triple twice normal regular original zoom zooms zoomed closer close loud louder loudest quiet quieter softer volume sound sounds audio music song beat voice voices mic talking game gameplay mute unmute silence silent boost raise increase decrease reduce fade fades fading startend transition transitions crossfade smooh smooth black white blackwhite color colors colorful colorless bright brighter lighter brightness brighten dark darker darken contrast saturated saturation blur blurry pop vertical upright portrait tall horizontal landscape wide widescreen square shape format tiktok tik tok short shorts reel reels youtube instagram phone phones
 no fit fits fitting write type insert bar moving split cut cuts cutting remove removing delete deleting take taking trim rid clean clear strip skip chop erase snip crop ditch shave drop slice throw lose keep leave use tighten boring silences pause pauses dead air space gap gaps empty awkward nothing happens jump dull selected picked highlighted best hype funny exciting highlight highlights action good reaction reactions scream screaming screams shorter shorten longer minute minutes min mins seconds sec secs s m x db percent between onward onwards how when where each per as same than generate create red blue green yellow orange pink purple cyan gold gray`).split(/\s+/));

/** Numbers in words, typing mistakes, "here", "the end" and the like become plain times. */
function tidy(text, now, out) {
  let s = ` ${text.toLowerCase().replace(/[’‘`]/g, "'").replace(/[–—]/g, '-').replace(/&/g, ' and ')} `;
  s = s.replace(/([a-z])\1{2,}/g, '$1$1').replace(/\b(first|last|at|for|to)(\d)/g, '$1 $2');
  s = s.replace(/[a-z']+/g, w => (Object.hasOwn(TYPOS, w) ? TYPOS[w] : w));
  s = s.replace(/(?:the )?(?:parts?|bits?|moments?|times?|places?|spots?|stuff|sections?|everything|anything)?\s*(?:where|when|whenever)\s+nothing\b[^,;.]*?(?:happen\w*|going on)(?: at all)?/g, ' the boring parts ');
  s = s.replace(/(?:the )?(?:parts?|bits?|moments?|times?|places?|spots?|stuff|sections?|everything|anything)?\s*(?:where|when|whenever)\s+(?=[^,;.]*\b(?:nobody|no ?one|nothing|not|\w+n'?t|no|quiet|silent)\b)[^,;.]*?(?:talk\w*|speak\w*|say\w*|happen\w*|sound|quiet|silent|going on)(?: anything| at all| on)*/g, ' the silences ')
    .replace(/(?:parts?|bits?) (?:with no|without)(?: any)? (?:sound|talking|audio|voice)/g, 'silences');
  s = s.replace(/\b(twenty|thirty|forty|fifty|sixty|ninety)(?:[- ](one|two|three|four|five|six|seven|eight|nine))?\b/g, (_, a, b) => TENS[a] + (b === 'one' ? 1 : b ? NUMBERS[b] : 0))
    .replace(/\b(zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen)\b/g, w => NUMBERS[w])
    .replace(new RegExp(`\\bone (?=${UNIT}\\b|to \\d|x\\b|times\\b|and a half)`, 'g'), '1 ');
  s = s.replace(/\b(\d+) and a half\b/g, '$1.5').replace(/\ba second and a half\b/g, '1.5 seconds').replace(/\bhalf (?:a |an )?(second|sec|minute|min)\b/g, '0.5 $1').replace(/\ba couple (?:of )?(?=second|sec|minute|min)/g, '2 ')
    .replace(/\b(first|last) (second|sec|minute|min)\b(?! (?:clip|piece|part))/g, '$1 1 $2').replace(/\b(?:a|an) (second|sec|minute|min)\b/g, '1 $1');
  s = s.replace(/\b(?:first|1st) half\b/g, `first ${r2(now.total / 2)} seconds`).replace(/\b(?:second|2nd|last|other) half\b/g, `last ${r2(now.total / 2)} seconds`);
  s = s.replace(/\b(?:a )?few (seconds|secs|minutes|mins)\b/g, (_, u) => { out.asks.push('You said “a few”. I would take 3.'); return `3 ${u}`; });
  s = s.replace(/(\d)-(?=(?:second|sec|minute|min)s?\b)/g, '$1 ');
  s = s.replace(/\b(\d+)\s*(?:minutes?|mins?|m)\s*(?:and\s*)?(\d{1,2})\s*(?:seconds?|secs?|s)\b/g, (_, a, b) => `${a}:${b.padStart(2, '0')}`).replace(/\b(\d+)\s*(?:minutes?|mins?|m) (\d{1,2})\b(?!\s*(?:x|to|-|:))/g, (_, a, b) => `${a}:${b.padStart(2, '0')}`);
  const here = r2(now.time), all = r2(now.total), spot = '(?:here|now|this point|this spot|the white line|the line|the playhead|where i am)';
  s = s.replace(new RegExp(`\\b(?:from )?${spot} (?:on|onwards?|forward)\\b`, 'g'), `from ${here} to ${all}`).replace(new RegExp(`\\b(from|to|until|till|after|before|past) ${spot}\\b(?! (?:clip|piece))`, 'g'), `$1 ${here}`)
    .replace(/\bfrom (?:the )?(?:very )?(?:start|beginning|front)(?= (?:to|until|till|-))/g, 'from 0').replace(/\b(?:to|until|till) (?:the )?(?:very )?end\b(?: of (?:the|this|my)? ?(?:video|clip))?/g, `to ${all}`).replace(new RegExp(`(${T}) (?:on|onwards?|forward)\\b`, 'g'), `$1 to ${all}`)
    .replace(new RegExp(`\\b(?:(?:everything|anything|all|stuff|the rest|whatever)(?: that(?: is|'s| comes)?)? )(?:after|past) (${T})`, 'g'), `from $1 to ${all}`).replace(new RegExp(`\\b(?:(?:everything|anything|all|stuff|whatever)(?: that(?: is|'s| comes)?)? )before (${T})`, 'g'), 'from 0 to $1')
    .replace(new RegExp(`between\\s+(${T})\\s+and\\s+(${T})`, 'g'), 'from $1 to $2').replace(/\bhalfway(?: through| point)?\b/g, `${r2(all / 2)} seconds`);
  if (/\bfad(?:e|es|ing)\b/.test(s)) s = s.replace(/\b(?:both )?(?:the )?(?:(?:picture|video|image) and (?:the )?(?:sound|audio)|(?:sound|audio) and (?:the )?(?:picture|video|image))\b/g, 'everything');
  s = s.replace(/black and white/g, 'blackwhite').replace(/fade in and (?:fade )?out/g, 'fade in out').replace(new RegExp(`\\bfirst (?:(${T}) )?and (?:the )?last (${T})`, 'g'), (_, a, b) => `first ${a || b} and cut the last ${b}`).replace(/\bstart and (?:the )?end\b/g, 'startend')
    .replace(new RegExp(`\\b(bigger|big|smaller|small|huge|${COLOR}) and (?=(?:${COLOR}|bigger|big|smaller|small|huge|(?:at|in|on|to) the (?:top|bottom|middle))\\b)`, 'g'), '$1 ');
  return s.replace(/\s+/g, ' ').trim();
}

/** Two times with something like "to" in between. "5 to 8 minutes" means minutes for both. */
function rangeOf(s) {
  const m = find(`(${T})\\s*(?:to|until|till|-|through)\\s*(${T})`, s); if (!m) return null;
  let a = seconds(m[0]); const b = seconds(m[1]);
  if (!/[:a-z]/i.test(m[0]) && /\d\s*m/i.test(m[1])) a *= 60;
  return [Math.min(a, b), Math.max(a, b)];
}
const amount = (s, small, mid, much) => (/\b(?:a )?(?:little|bit|slightly|tiny)\b/.test(s) ? small : /\b(?:a lot|much|way|super|really|very)\b/.test(s) ? much : mid);

function one(s, quote, now, out) {
  const { total, time } = now, has = re => new RegExp(`\\b(?:${re})\\b`).test(s), takes = has(TAKE), all = /\b(?:all|every|everything)\b/.test(s) ? { clip: 'all' } : {};
  const say = t => { out.says.push(t); return []; }, ask = t => { out.asks.push(t); };
  let m;
  if (has("don'?t|do not|never|without|except|unless|not|apart from|instead of|louder than|quieter than")) return null;

  // ---- words on the screen ----
  if (has('white ?bar|bar') && !has('progress|health|hot|loading')) {
    if (takes) return null;
    if (now.bar && (quote || !has('make|turn|clip|format'))) return quote ? [{ do: 'bar text', text: quote }] : say('Put the new line in quotes, like: make the bar say "Fighting an iron golem".');
    return [{ do: 'format', format: 'white-bar', setup: quote || '' }];
  }
  if (has('moving ?line')) return takes ? null : [{ do: 'format', format: 'moving-line', setup: '' }];
  if (quote || has('captions?|subtitles?|texts?|words?|title')) {
    const style = {};
    if (has('bigger|larger')) style.size = 'bigger'; else if (has('big|huge|large')) style.size = 'big'; else if (has('smaller')) style.size = 'smaller'; else if (has('small|tiny')) style.size = 'small';
    if (has('top|higher')) style.place = 'top'; else if (has('middle')) style.place = 'middle'; else if (has('bottom|lower')) style.place = 'bottom';
    m = find(`\\b(${COLOR})\\b`, s); if (m) style.color = m[0];
    const some = Object.keys(style).length > 0, range = rangeOf(s);
    if (takes && has('captions?|subtitles?') && !quote) return some || range ? null : [{ do: 'delete', clip: 'captions' }];
    if (takes) return null;
    if (quote) {
      m = find(`\\b(?:at|on|around)\\s+(${T})`, s); const len = find(`\\bfor\\s+(${T})`, s), at = m ? seconds(m[0]) : has('start|beginning') ? 0 : has('at the (?:very )?end') ? total - (len ? seconds(len[0]) : 3) : time, whole = has('whole|entire|all|full');
      if (range) return [{ do: 'caption', text: quote, from: range[0], to: range[1], ...style }];
      const from = whole ? 0 : Math.max(0, Math.min(at, total - 0.5));
      return [{ do: 'caption', text: quote, from, to: whole ? total : from + (len ? seconds(len[0]) : 3), ...style }];
    }
    if (has('font|language|translate|spanish|sync|fix|edit|style|animate|animated')) return null;
    const make = has('add|put|give|want|need|generate|create|have|show|write|type|insert');
    if (some && !(make && !now.captions)) return [{ do: 'caption style', ...style }];
    if (has('captions?|subtitles?')) return [{ do: 'captions' }, ...(some ? [{ do: 'caption style', ...style }] : [])];
    if (make) return say('Put the words in quotes, like: add text "wait for it" at 0:03.');
  }

  // ---- zoom ----
  if (has('zoom\\w*|closer|close ?up')) {
    if (has('zoom(?:ed)? (?:it |this )?out|unzoom') || takes) return null;
    const x = find('(\\d(?:\\.\\d+)?)\\s*(?:x|times)\\b', s), extra = x ? { scale: +x[0] } : has('a lot|way|really|super|close') ? { scale: 1.7 } : has('little|bit|slightly') ? { scale: 1.15 } : {}, len = find(`\\bfor\\s+(${T})`, s), d = len ? seconds(len[0]) : 1.5, r = rangeOf(s);
    if (r) return [{ do: 'zoom', from: r[0], to: r[1], ...extra }];
    if ((m = find(`\\b(?:at|on|around)\\s+(?:the\\s+)?(${T})`, s))) return [{ do: 'zoom', from: seconds(m[0]), to: seconds(m[0]) + d, ...extra }];
    if (has('loud\\w*|scream\\w*|hype|funny|reactions?|best|action|exciting|moments|highlights?|good|kills?|big') && !has('here|now')) { if (!has('loud\\w*|scream\\w*')) out.says.push('I cannot see what is funny or exciting. I go by the loud moments.'); return [{ do: 'zoom loud' }]; }
    if (has('zooms')) return [{ do: 'zoom loud' }];
    return [{ do: 'zoom', from: Math.min(time, Math.max(0, total - 0.3)), to: time + d, ...extra }];
  }

  // ---- shape of the picture ----
  const upright = /\b9\s*[:x]\s*16\b/.test(s) || has('vertical|upright|portrait|tik ?tok|reels?|phones?|tall|(?:a |for |youtube )shorts?'), wide = /\b16\s*[:x]\s*9\b/.test(s) || has('horizontal|landscape|widescreen|wide');
  if ((upright || wide || /\b(?:1\s*[:x]\s*1|4\s*:\s*5|3\s*:\s*4)\b/.test(s) || has('square')) && (!takes || has('crop'))) return [{ do: 'shape', shape: upright ? '9:16' : wide ? '16:9' : /4\s*:\s*5/.test(s) ? '4:5' : /3\s*:\s*4/.test(s) ? '3:4' : '1:1' }];

  // ---- sound ----
  const what = has('music|song|beat|soundtrack') ? 'music' : has('voice|voices|mic|microphone|talking') ? 'voice' : has('game|gameplay|minecraft') ? 'game' : null, sound = what || has('sounds?|audio|volume');
  const mixed = verb => { if ((what === 'game' || what === 'voice') && !now.voice) ask(`Your game and your voice are one sound in this video, so this ${verb} both.`); };
  const aim = what ? { clip: what } : has('this|here') && !has('this video') ? { clip: 'this' } : all;
  // A fade belongs to the start or the end of the whole row. Every clip only when the person says so.
  if (has('fades?|fading') && !has('transitions?|cross')) {
    if (has('remove|delete|get rid of|no|white|captions?|subtitles?|texts?|words?|title') || (has('first|second|third|last') && has('clips?|pieces?|parts?'))) return null;
    if (find(`\\b(?:at|from|around)\\s+(${T})`, s) || rangeOf(s)) return say('I can fade the start or the end of a clip. Cut there first, click the piece, and say "fade this out".');
    const len = find(`(${TU})`, s), v = len ? seconds(len[0]) : 0.5, i = has('in|start|beginning|startend|from black'), o = has('out|end|startend|away|to black|down');
    const clip = what || (has('every|each') || /\ball (?:of )?(?:the |my |these )?(?:clips|pieces|parts|cuts|videos)\b/.test(s) ? 'all' : has('this|here|selected|picked') && !has('this video|this whole') || (now.picked && !has('start|beginning|startend|end|video')) ? 'this' : null);
    if (what && what !== 'music') mixed('fades');
    return [{ do: 'fade', ...(i || !o ? { in: v } : {}), ...(o || !i ? { out: v } : {}), ...(sound ? { what: 'sound' } : has('picture|image|screen') ? { what: 'picture' } : {}), ...(clip ? { clip } : {}) }];
  }
  if (has('add|put|get|find|play') && what === 'music' && !has('quieter|louder|fade')) return say('I have no music of my own. Add a sound file to your project first. Then I can make it louder, quieter or fade it.');
  if (has('unmute') || (has('turn|sound|audio') && has('back on'))) return [{ do: 'volume', db: 0, ...aim }];
  if (has('mute|muted') || (sound && has(`no|off|kill|silence|shut|${TAKE}`) && !has('first|last|parts?|lower|down') && !rangeOf(s))) {
    if (rangeOf(s)) return null;
    if (what === 'music' && takes) return [{ do: 'delete', clip: 'music' }];
    mixed('mutes'); return [{ do: 'volume', db: -60, ...aim }];
  }
  const up = has('louder|boost|raise|increase|too quiet|cannot hear|can\'?t hear') || (sound && has('up')) || has('turn (?:it |this )?up'), down = has('quieter|too loud|softer|reduce|decrease|lower') || (sound && has('down')) || has('turn (?:it |this )?down');
  if ((up || down) && !has('speed|slow|slower|slowly|fast|faster') && (sound || has('louder|quieter|softer|turn|too loud|too quiet|boost|hear'))) {
    if (rangeOf(s)) return null;
    const db = find('(\\d+(?:\\.\\d+)?)\\s*db', s), pct = find('\\bto\\s+(\\d+)\\s*(?:%|percent)', s); mixed('changes');
    if (pct) return [{ do: 'volume', db: +pct[0] > 0 ? Math.round(200 * Math.log10(+pct[0] / 100)) / 10 : -60, ...aim }];
    return [{ do: 'volume', change: (up && !has('too loud') ? 1 : -1) * (db ? +db[0] : amount(s, 3, 6, 10)), ...aim }];
  }
  if (sound && (m = find('(\\d+)\\s*(?:%|percent)', s))) { mixed('changes'); return [{ do: 'volume', db: +m[0] > 0 ? Math.round(200 * Math.log10(+m[0] / 100)) / 10 : -60, ...aim }]; }

  // ---- speed ----
  if (has('speed|faster|slow\\w*') && has(QUIET) && !takes) return say('I can take the quiet parts out, but not play only those faster. Say "cut the quiet parts", or a time, like: speed up 0:05 to 0:10.');
  const x = find('(\\d+(?:\\.\\d+)?)\\s*(?:x|times)(?![\\w:])', s), slow = has('slow\\w*|half (?:the )?speed|half as fast'), fast = has('faster|fast|speed|double|triple|twice');
  if ((x || slow || fast) && !has('fades?|transitions?|cuts?|length|long') && (rangeOf(s) || !find(`(?:to|be|it) (${TU})$`, s))) {
    const r = rangeOf(s), at = find(`\\b(?:at|around)\\s+(${T})`, s), v = x ? +x[0] : null, scope = r ? { from: r[0], to: r[1] } : at && !/^\s*\d+(?:\.\d+)?\s*x/.test(s.slice(s.indexOf(at[0]))) ? { from: seconds(at[0]), to: seconds(at[0]) + 2 } : has('this|here') && !has('this video|this whole') ? { clip: 'this' } : all;
    const speed = has('normal|regular|original') ? 1 : v ? (slow && v > 1 ? Math.round(1000 / v) / 1000 : v) : slow ? (has('half') ? 0.5 : amount(s, 0.75, 0.5, 0.25)) : has('triple') ? 3 : has('double|twice') ? 2 : has('faster|fast|up') ? amount(s, 1.25, 1.5, 2) : null;
    if (speed) return [{ do: 'speed', speed, ...scope }];
    if (has('speed')) return say('Say how fast, like: speed it up 2x, or slow it down.');
  }

  // ---- transitions, colors ----
  if (has('transitions?|crossfade|cross fade')) return now.pieces.length > 1 ? [{ do: 'transition', clip: 'joins', type: 'fade' }] : say('A transition goes between two pieces, and your video is one piece. Cut it first, or say "fade in and out".');
  const look = {};
  if (has('blackwhite|colorless|no color|gray ?scale')) look.saturate = 0; else if (has('more color|more saturat\\w+|colorful|saturated|colors? pop')) look.saturate = amount(s, 1.2, 1.35, 1.7);
  if (has('brighter|brighten|too dark|lighter')) look.bright = amount(s, 1.12, 1.25, 1.5); else if (has('darker|darken|too bright')) look.bright = amount(s, 0.9, 0.8, 0.6);
  if (has('more contrast')) look.contrast = 1.2; if (has('blur|blurry')) look.blur = 8;
  if (Object.keys(look).length) return takes || rangeOf(s) ? null : [{ do: 'look', ...look, ...(has('this clip|this part|this piece') ? { clip: 'this' } : {}) }];

  // ---- keep, length ----
  const r = rangeOf(s), first = find(`\\bfirst\\s+(${T})`, s), last = find(`\\blast\\s+(${T})`, s), quiet = has(QUIET);
  if ((has('keep|leave|only|just') && has('keep|leave|use|want|need|show|only') && !quiet && !(takes && !r)) || (r && has('(?:trim|cut|crop|shorten) (?:it |this |the video |the clip |my video )?(?:down )?to'))) {
    if (r && !(takes && has('only|just') && !has('keep'))) return [{ do: 'keep', from: r[0], to: r[1] }];
    if (first && !last) return [{ do: 'keep', from: 0, to: seconds(first[0]) }];
    if (last && !first) return [{ do: 'keep', from: Math.max(0, total - seconds(last[0])), to: total }];
    if (has('keep|leave') && !find(`(${TU})`, s)) return null;
  }
  const tail = s.replace(/ (?:from the (?:end|back)|by cutting the end|please|keep(?:ing)? the .*|by speeding.*)$/, '');
  const len = find(`(${TU}) (?:long|total|max|or less|video|clip|version|in total)`, s) || (!first && !last && !r && !has('at|after|before|off') && !/\bfrom (?!the (?:end|back|start|beginning))/.test(s) && find(`\\b(?:to|into|under|be|it|this|video|clip|only|just|about|exactly)\\s+(${TU})$`, tail)), less = find(`(${TU}) shorter`, s) || find(`shorter by (${TU})`, s);
  if ((len || less) && !first && !last && !has('split')) {
    const goal = r2(less ? total - seconds(less[0]) : seconds(len[0]));
    if (goal >= total - 0.05) return say(`Your video is ${clock(total)} long, so there is nothing to shorten. I cannot make it longer.`);
    if (goal <= 0) return say(`Your video is only ${clock(total)} long.`);
    if (has('speed\\w*|faster')) return [{ do: 'speed', speed: Math.round(total / goal * 100) / 100, clip: 'all' }];
    const how = has('loud\\w*|best|hype|exciting|highlights?|action|good') ? 'loud' : has('from the (?:end|back)|the end|the back|keep the (?:start|beginning)') ? 'end' : null;
    if (how === 'loud' && !has('loud\\w*')) { ask('I only hear loud and quiet, so I cannot tell which part is best. I can keep the loudest. Your own AI can look for the best one.'); out.judge = true; }
    if (!how) out.choice = [['end', `Keep the first ${clock(goal)}`], ['loud', `Keep the loudest ${clock(goal)}`]];
    return [{ do: 'length', seconds: goal, how: how || 'end' }];
  }
  if (/\bhalf\b/.test(s) && takes && !has('in half') && !r) return null;
  if (has('shorter|shorten') && !quiet) return say('How long should it be? Say "make it 20 seconds long", or "cut the quiet parts".');

  // ---- cutting ----
  if (quiet && (takes || has('no|tighten') || s.split(' ').length <= 3)) { if (r || first || last) ask('I can take out quiet parts of the whole video, not of one stretch.');
    if (has(JUDGE) && !has(CLEAR)) { ask('I only hear loud and quiet, so I cannot tell what is boring. I can take out the quiet parts. Your own AI can look for the boring ones.'); out.judge = true; }
    return [{ do: 'silences' }]; }
  if ((m = find('\\b(first|second|third|1st|2nd|3rd|last) (?:clip|piece|part|section|bit)\\b', s)) && takes) {
    const list = now.pieces, p = m[0] === 'last' ? list.at(-1) : list[{ first: 0, '1st': 0, second: 1, '2nd': 1, third: 2, '3rd': 2 }[m[0]]];
    if (list.length < 2) return say('Your video is one piece. Say how many seconds, like: cut the first 3 seconds.');
    return p ? [{ do: 'cut', from: p[0], to: p[1] }] : say(`Your video has ${list.length} pieces.`);
  }
  if (takes || has('split')) {
    if (has('split') || (has('cut|slice') && (/\bhere$/.test(s) || has('in half|in two|in 2') || (!r && !first && !last && find(`\\bat\\s+(?:the\\s+)?(${T})`, s))))) {
      if (has('in half|in two|in 2')) return [{ do: 'split', at: r2(total / 2) }];
      m = find(`\\bat\\s+(?:the\\s+)?(${T})`, s) || (has('split') && find(`(${T})`, s)); return [{ do: 'split', at: m ? seconds(m[0]) : time }];
    }
    if (first && last) return [{ do: 'cut', from: 0, to: seconds(first[0]) }, { do: 'cut', from: Math.max(0, total - seconds(last[0])), to: total }];
    if (first) return [{ do: 'cut', from: 0, to: seconds(first[0]) }];
    if (last) return [{ do: 'cut', from: Math.max(0, total - seconds(last[0])), to: total }];
    if (r) return [{ do: 'cut', from: r[0], to: r[1] }];
    if ((m = find(`(${TU})`, s))) {
      const v = seconds(m[0]);
      if (has('startend')) return [{ do: 'cut', from: 0, to: v }, { do: 'cut', from: Math.max(0, total - v), to: total }];
      if (has('before')) return [{ do: 'cut', from: 0, to: v }];
      if (has('start|beginning|front')) return [{ do: 'cut', from: 0, to: v }];
      if (has('end|ending|back')) return [{ do: 'cut', from: Math.max(0, total - v), to: total }];
      if (has('after')) return [{ do: 'cut', from: v, to: total }];
      if (/\bfrom \d/.test(s)) { ask('You gave only one time, so I would go to the end.'); return [{ do: 'cut', from: v, to: total }]; }
      if (/:/.test(m[0]) && has('cut|slice')) return [{ do: 'split', at: v }];
      return say(`Where? Say "cut the first ${m[0]}", "cut the last ${m[0]}", or "cut 0:05 to 0:08".`);
    }
    if (has('start|beginning|front|end|ending|startend|intro|outro') && s.split(' ').length <= 6) return say('How much of it? Say it with a time, like: cut the first 3 seconds.');
    if (has('this|it|that|selected|picked|highlighted') && !has('off') && !sound) {
      if (now.picked) { if (has('cut') && !has('out|part|piece|clip|section|bit')) ask('“Cut” can also mean splitting it.'); return [{ do: 'delete', clip: 'picked' }]; }
      if (now.pieces.length < 2) return say('Nothing is picked, and your video is one piece. Say which part, like: cut 0:05 to 0:08.');
      const p = now.pieces.find(q => time >= q[0] - 1e-3 && time < q[1]); if (!p) return say('Click the clip first. Then say "delete this".');
      ask('Nothing is picked, so I would take the piece at the white line.'); return [{ do: 'cut', from: p[0], to: p[1] }];
    }
  }
  return null;
}

/** What a change would do, in plain words, before it is done. */
export function tell(c, total = 0) {
  const of = { music: 'the music', voice: 'your voice', game: 'the game sound', this: 'this clip' }[c.clip] || 'the video';
  switch (c.do) {
    case 'cut': return `Take out ${clock(c.from)} to ${clock(Math.min(c.to, total || c.to))}`;
    case 'keep': return `Keep only ${clock(c.from)} to ${clock(Math.min(c.to, total || c.to))} and take out the rest`;
    case 'length': return c.how === 'loud' ? `Keep the loudest ${clock(c.seconds)} and take out the rest` : `Keep the first ${clock(c.seconds)} and take out the rest`;
    case 'silences': return 'Take out every quiet part of the video';
    case 'delete': return c.clip === 'captions' ? 'Delete all captions' : c.clip === 'music' ? 'Delete the music' : 'Delete what is picked';
    case 'split': return `Cut in two at ${clock(c.at)}`;
    case 'caption': return `Add the text “${c.text}” at ${clock(c.from)}`;
    case 'captions': return 'Add captions';
    case 'caption style': return `Make the captions ${[c.size, c.color, c.place && `go to the ${c.place}`].filter(Boolean).join(', ')}`;
    case 'bar text': return `Make the bar say “${c.text}”`;
    case 'zoom': return `Zoom in at ${clock(c.from)}`;
    case 'zoom loud': return 'Zoom in on the loud moments';
    case 'fade': return `Fade ${[c.in && 'in at the start', c.out && 'out at the end'].filter(Boolean).join(' and ')}${c.what === 'sound' ? `, only the sound${c.clip === 'music' ? ' of the music' : ''}` : c.what === 'picture' ? ', only the picture' : ''}${c.clip === 'all' ? ', on every clip' : ''}`;
    case 'transition': return 'Add a transition between the pieces';
    case 'speed': return `Play ${c.from != null ? `${clock(c.from)} to ${clock(c.to)}` : of} at ${c.speed}x speed`;
    case 'volume': return c.db <= -60 ? `Mute ${of}` : c.db != null ? `Set the volume of ${of} to ${c.db} dB` : `Make ${of} ${c.change > 0 ? 'louder' : 'quieter'}`;
    case 'look': return c.saturate === 0 ? 'Make it black and white' : 'Change how the picture looks';
    case 'shape': return `Make the picture ${{ '9:16': 'upright, 9:16', '16:9': 'wide, 16:9', '1:1': 'square' }[c.shape] || c.shape}`;
    case 'format': return `Make a ${c.format === 'white-bar' ? 'White bar' : 'Moving line'} clip`;
    default: return String(c.do);
  }
}

const PLACE = '(?:at|in|on|to) the (?:very )?(?:top|bottom|middle|center|centre)\\b';
const STOP = '(?=\\s+(?:at|from|for)\\s+(?:\\d|(?:one|two|three|four|five|six|seven|eight|nine|ten|a few|a couple of)\\s+(?:seconds?|secs?|minutes?)\\b)|\\s+' + PLACE + '|\\s+(?:up|on) top\\b|\\s+at the (?:very )?(?:start|end|beginning)\\b|\\s+(?:for|on|over|during|through|throughout) the (?:whole|entire|full)\\b|\\s+(?:please|pls|plz)\\s*[.!]?\\s*$|\\s+(?:here|on (?:the )?screen)\\b|\\s+in (?:red|blue|green|yellow|white|black|orange|pink|purple|gold|big|small)\\b|(?:\\s*,\\s*(?:(?:and then|and|then)\\s+)?|\\s+(?:and then|and|then)\\s+)(?:cut|make|remove|zoom|add|delete|speed|slow|mute|turn|put|split|fade|trim)\\b|\\s*[;\\n]|[.,]?\\s*$)';
/** Words for the screen that were typed without quotes: add text wait for it at 0:03. */
function unquoted(text, out) {
  const a = new RegExp(`(\\b(?:bar|text|caption|title|it)\\b[^"]*?\\b(?:say|says|saying|read|reads)\\s+)(?!it\\b|something\\b)(\\S.*?)${STOP}`, 'i'), b = new RegExp(`(\\b(?:add|put|write|type|insert)\\s+(?:a |an |the |some |my )?(?:big |small )?(?:text|caption|title|words?):?\\s+)(?!(?:at|here|on|to|in|for|from|and|that|with|please|saying|says?|over|under|every|then|bigger|smaller)\\b)(\\S.*?)${STOP}`, 'i');
  // Right after "write": write He really did that at the top.
  const c = new RegExp(`((?:^|[,;]|\\b(?:and|then|please|you|also|just|to|now))\\s*\\b(?:write|type)\\s+)(?!(?:at|on|in|for|something|down)\\b|what (?:i|he|she|they|we|people|is said|is being said)\\b|(?:the |my |some |a |an )?(?:captions?|subtitles?|words?|texts?|title|lyrics|script)\\b|(?:it|this|that|them)(?:\\s+(?:down|at|here|on|in)\\b|\\s*[.,]?\\s*$))(\\S.*?)${STOP}`, 'i');
  for (const re of [a, b, c]) if (re.test(text)) return text.replace(re, (_, x, y) => `${x}"${y}"`);
  // After "put" or "add" it could also be a thing, so that one asks first.
  const d = new RegExp(`((?:^|[,;]|\\b(?:and|then|please|you|also|just|to|now))\\s*\\b(?:put|add)\\s+)(?!(?:a|an|the|my|some|it|this|that|them|me|more|captions?|subtitles?)\\b)(\\S.*?)(?=\\s+${PLACE})`, 'i'), m = d.exec(text);
  if (m && !/\b(?:videos?|clips?|captions?|subtitles?|cam|camera|facecam|webcam|face|zooms?|music|sound|audio|song|bar|line|picture|image|photo|logo|emojis?|stickers?|game|gameplay|fades?|transitions?|effects?|texts?|words?|title|filter|border|timer|counter|arrow|circle|chat)$/i.test(m[2])) { out.asks.push('I read that as words for the screen.'); return text.replace(d, (_, x, y) => `${x}"${y}"`); }
  return text;
}

/**
 * now: { total, time, pieces: [[from, to]], picked, voice, captions, bar } of the project.
 * -> { changes, judge: true when somebody has to judge what is good or boring, rest: [parts it did not understand], asks: [why it wants a yes first], says: [things to know], choice: null | [[how, label]], action: null | 'undo' | 'redo' | 'help' }
 */
export function understand(text, now = {}) {
  now = { total: 0, time: 0, picked: 0, voice: false, captions: false, bar: false, ...now }; now.pieces ??= now.total ? [[0, now.total]] : [];
  const out = { changes: [], rest: [], asks: [], says: [], choice: null, action: null }, quotes = [];
  let raw = String(text || '').slice(0, 2000);
  const bare = raw.toLowerCase().replace(/[^a-z' ]+/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:please|can you|could you|ok|okay|no|wait|oh|nvm|never mind|actually) /, '').replace(/ (?:please|pls|now)$/, '');
  if (/^(?:undo|take (?:it|that|this) back|go back|revert|put (?:it|that) back|undo (?:it|that|this|all|all of it|everything|the last (?:one|change|thing|step)|last|what you did)|revert (?:it|that)|change it back)$/.test(bare)) return { ...out, action: 'undo' };
  if (/^(?:redo|redo (?:it|that)|do it again)$/.test(bare)) return { ...out, action: 'redo' };
  if (/what (?:else )?(?:can|do) (?:you|this|it|i) (?:do|know|say|ask|type|understand)|^help(?: me)?$|^commands?$|how does (?:this|it) work|what are you|^(?:hi|hello|hey|yo|sup)$/.test(bare)) return { ...out, action: 'help' };
  if (/^(?:thanks?|thank you|thx|ty|cool|nice|good|great|perfect|awesome|ok|okay)(?: (?:you|man|bro|so much|a lot|job))*$/.test(bare)) return { ...out, says: ['Good. Say what is next.'] };

  raw = raw.replace(/["“”„]([^"“”„]{1,300})["“”„]/g, '"$1"').replace(/(^|\s)['‘](\S[^"]{0,298}?)['’](?=\s*$|[.,!?;]|\s+(?:at|in|on|for|from|to|up|and|then|here|with|over)\b)/g, '$1"$2"').replace(/(^|\s)['‘]([^'‘’]{2,300})['’](?=\s|$|[.,!?;])/g, '$1"$2"');
  if (!raw.includes('"')) raw = unquoted(raw, out);
  raw = raw.replace(/"([^"]{1,300})"/g, (_, q) => ` «${quotes.push(q.trim()) - 1}» `);
  const s = tidy(raw, now, out), shown = p => p.replace(/«(\d+)»/g, (_, i) => `“${quotes[+i]}”`).replace(/\bblackwhite\b/g, 'black and white').replace(/\bstartend\b/g, 'start and end').trim();
  const parts = s.split(/\s*(?:[,;\n]|[.!?]+(?!\d)|\band then\b|\bafter that\b|\bthen\b|\band also\b|\band\b|\balso\b|\bplus\b|\bfinally\b)\s*/).map(p => p.trim()).filter(p => p && !/^(?:please|thanks?|thank you|ok|okay|hey|hi|yo|bro|so|next|first|now|dude|lol|um+|uh+)$/.test(p));
  let verb = '', open = false;
  for (const p of parts) {
    const q = /«(\d+)»/.exec(p), plain = p.replace(/«\d+»/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:please|hey|yo|bro|ok|okay|so|now|just|maybe) /, ''), quote = q ? quotes[+q[1]] : '';
    const read = w => { const mine = { asks: [], says: [], choice: null }, got = one(w, quote, now, mine); return got && { got, mine }; };
    // One wrong letter in a word the rules need: read it that way, but ask first.
    const near = [], fixed = plain.replace(/[a-z]{5,}/g, w => { if (KNOWN.has(w)) return w; const k = KEY.find(x => x.length > 4 && close(w, x)); if (k) near.push([w, k]); return k || w; });
    const m = new RegExp(`\\b(?:${TAKE}(?: out)?|mute|zoom(?: in)?(?: at)?|add|fade(?: in out| in| out)?|split(?: at)?|keep)\\b`).exec(fixed);
    let hit = read(fixed);
    if (!hit && verb && !m) hit = read(`${verb} ${fixed}`);
    if (m) verb = m[0];
    if (!hit) { out.rest.push(shown(p)); continue; }
    out.says.push(...hit.mine.says); out.choice = hit.mine.choice || out.choice; if (hit.mine.judge) out.judge = true;
    if (!hit.got.length) { open = true; continue; }
    out.asks.push(...hit.mine.asks, ...near.map(([a, b]) => `I read “${a}” as “${b}”.`));
    const odd = [...new Set((fixed.match(/[a-z][a-z']+/g) || []).filter(w => !KNOWN.has(w)))];
    if (odd.length) out.asks.push(`I do not know “${odd.slice(0, 3).join('”, “')}”.`);
    for (const g of hit.got) if (!out.changes.some(c => JSON.stringify(c) === JSON.stringify(g))) out.changes.push(g);
  }
  // One part needs an answer first: then the rest waits for a yes too.
  if (open && out.changes.length) { out.asks.unshift(...out.says); out.says = []; }
  out.says = [...new Set(out.says)]; out.asks = out.changes.length ? [...new Set(out.asks)] : [];
  return out;
}
/** One letter wrong, missing, too many, or two swapped. */
function close(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a[0] !== b[0]) return false;
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  const x = a.slice(i), y = b.slice(i);
  return x.slice(1) === y || x === y.slice(1) || x.slice(1) === y.slice(1) || (x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2));
}
