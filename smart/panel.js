import { h, put, toast } from '../view/ui.js';
import { runSmart } from './actions.js';
import { hasLocalSpeech, LOCAL_SPEECH_ENABLED } from './local-speech.js';

function time(s) {
  const parts = s.replace(',','.').split(':').map(Number);
  return parts.reduce((n,x) => 60*n+x,0);
}

// Times in a file refer to the edited timeline. Validate before discarding the tail of a longer file.
export function readWords(text, duration = Infinity, fps = 30) {
  const json = /^[\[{]/.test(text.trimStart()), words = parseWords(text, json);
  let previous = 0;
  const kept = [];
  for (const {start, end, text} of words) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || typeof text !== 'string' || !text.trim()) throw Error('Check the timed words.');
    if (!json && start < previous) throw Error('Use non-overlapping subtitle times.');
    previous = end;
    if (start >= duration) continue;
    const stop = Math.min(end,duration);
    if (!json && stop-start < Math.max(0.02,1/fps)) throw Error('Each caption needs at least one frame. Check the subtitle times.');
    kept.push({start,end:stop,text:text.trim()});
  }
  if (!kept.length) throw Error('No timed words fall inside this video.');
  return kept;
}

function parseWords(text, json) {
  const s = text.trim();
  if (json) {
    const data = JSON.parse(s);
    const words = Array.isArray(data) ? data : data.words;
    if (!Array.isArray(words)) throw Error('Choose a list of timed words.');
    return words.map(w => Array.isArray(w) ? {start:w[0],text:w[1],end:w[2]} : {start:w?.start,text:w?.text,end:w?.end});
  }
  const words = [];
  for (const block of s.replace(/\r/g,'').split(/\n[ \t]*\n/)) {
    if (!block.trim() || /^(WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block) && !block.includes('-->')) continue;
    const lines = block.trim().split('\n'), i = lines.findIndex(line => line.includes('-->'));
    if (i < 0 || i > 1 || lines.slice(i+1).some(line => line.includes('-->'))) throw Error('Check the subtitle times.');
    const match = lines[i].match(/^\s*((?:\d+:)?[0-5]?\d:[0-5]\d[.,]\d{1,3})\s+-->\s+((?:\d+:)?[0-5]?\d:[0-5]\d[.,]\d{1,3})(?=\s|$)/);
    if (!match) throw Error('Check the subtitle times.');
    words.push({start:time(match[1]),end:time(match[2]),text:lines.slice(i+1).join('\n').trim()});
  }
  if (!words.length) throw Error('Choose SRT, VTT or timed JSON.');
  return words;
}

// Captions from typed words are made in the Captions tool (view/words.js).
export function mountSmart(element,editor) {
  let current, gone = false;
  const status = h('div',{role:'status','aria-live':'polite'});
  const stop = h('button',{type:'button',class:'btn',hidden:true,onclick:() => current?.abort()},'Stop');
  const length = h('input',{type:'number',value:0.6,min:0.1,max:60,step:0.05});
  const keep = h('input',{type:'number',value:0.24,min:0.2,max:60,step:0.02});
  const choice = (value,label) => h('option',{value},label);
  const role = h('select',null,choice('voice','Voice'),choice('music','Music'),choice('effect','Effect'));
  const buttons = [];
  function button(label,action) {
    const node = h('button',{type:'button',class:'btn',onclick:async () => {
      if (current || gone) return;
      current = new AbortController();
      const {signal} = current;
      for (const b of buttons) b.disabled = true;
      stop.hidden = false;
      status.textContent = 'Checking the selection…';
      try {
        const options = {signal,role:role.value,onProgress:f => {
          status.textContent = 'Checking sound '+Math.round(100*f)+'%';
        }};
        if (action === 'silences') {
          options.minPause = length.valueAsNumber; options.keepPause = keep.valueAsNumber;
          if (options.keepPause < 0.2) throw Error('Keep at least 0.2 seconds to protect speech.');
        }
        if (action === 'local') options.localSpeech = true;
        signal.throwIfAborted();
        const result = await runSmart(editor,action === 'local' ? 'captions' : action,options);
        if (!gone) status.textContent = signal.aborted ? 'Stopped.' : result.ok ?
          [result.label+'.',result.summary,'Undo is available.'].filter(Boolean).join(' ') : result.error;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        for (const b of buttons) b.disabled = false;
        stop.hidden = true; current = null;
      }
    }},label);
    buttons.push(node);
    return node;
  }
  const label = (title,control) => h('label',null,title,control);
  const local = h('div',{hidden:true});
  if (LOCAL_SPEECH_ENABLED) hasLocalSpeech().then(available => {
    if (gone || !available) return;
    put(local,button('Caption in English on this device','local'),h('small',null,'One clip up to 60 seconds. Runs silently at playback speed.'));
    local.hidden = false;
  });
  put(element,h('div',{class:'smart-tools'},
    h('small',null,'Select a clip or use the main video row. Pauses follow the sound and timed words. Cuts close the gap on every row.'),
    h('div',null,status,stop),
    h('div',{class:'group'},label('Shorten pauses longer than (seconds)',length),label('Leave per pause (seconds)',keep),button('Cut the quiet parts','silences')),
    local,
    h('div',{class:'group'},button('Zoom on loud moments','zooms')),
    h('div',{class:'group'},label('Selected sound',role),button('Set sound levels','levels'),
      h('small',null,'Adjusts each clip separately. Listen to the mix before exporting.'))
  ));
  return {destroy() {
    gone = true;
    if (current) toast('The check stopped because you opened another tool. Nothing was changed.');
    current?.abort(); element.replaceChildren();
  }};
}
