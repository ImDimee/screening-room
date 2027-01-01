// Off until an offline Chrome test proves that a supplied audio track works without a microphone.
export const LOCAL_SPEECH_ENABLED = false;
const language = 'en-US';

function chromeSpeech(host) {
  const brands = host.navigator?.userAgentData?.brands;
  if (!host.isSecureContext || !Array.isArray(brands) ||
      !brands.some(b => b.brand === 'Google Chrome' && Number(b.version) >= 139) ||
      brands.some(b => /Edge|Opera/i.test(b.brand)) ||
      !['Windows','macOS','Linux'].includes(host.navigator.userAgentData.platform)) return null;
  const Speech = host.SpeechRecognition ?? host.webkitSpeechRecognition;
  if (!host.AudioContext || typeof Speech !== 'function' || typeof Speech.available !== 'function' ||
      !('processLocally' in Speech.prototype)) return null;
  return Speech;
}

export async function hasLocalSpeech(host=globalThis) {
  try {
    const Speech = chromeSpeech(host);
    if (!Speech) return false;
    const status = await Speech.available({langs:[language],processLocally:true});
    return status === 'available';
  } catch { return false; }
}

// Never request a language download, a microphone or a remote fallback. No connection to speakers.
export async function recognizeTrack(track,play,signal,host=globalThis) {
  const Speech = chromeSpeech(host);
  if (!Speech || !(await hasLocalSpeech(host))) throw Error('Offline English recognition is unavailable.');
  signal?.throwIfAborted();
  if (track?.kind !== 'audio' || track.readyState !== 'live') throw Error('Choose a clip with live sound.');
  const recognition = new Speech();
  recognition.lang = language;
  recognition.processLocally = true;
  if (recognition.processLocally !== true) throw Error('Offline speech is required.');
  recognition.continuous = true;
  recognition.interimResults = false;
  return new Promise((resolve,reject) => {
    const text = new Map();
    let ended = false, played = false, started = false;
    const timeout = setTimeout(() => fail(Error('The local speech check timed out.')),90000);
    function finish(error) {
      if (ended) return;
      ended = true;
      clearTimeout(timeout);
      signal?.removeEventListener('abort',abort);
      recognition.onstart = recognition.onresult = recognition.onend = recognition.onerror = null;
      if (error) {
        try { recognition.abort(); } catch {}
        reject(error);
      } else resolve([...text.entries()].sort((a,b) => a[0]-b[0]).map(x => x[1]).join(' '));
    }
    function fail(error) { finish(error); }
    function abort() { fail(signal.reason ?? Error('Stopped.')); }
    signal?.addEventListener('abort',abort,{once:true});
    recognition.onresult = e => {
      for (let i=e.resultIndex; i<e.results.length; i++) {
        const result = e.results[i], words = result[0]?.transcript?.trim();
        if (result.isFinal && words) text.set(i,words);
      }
    };
    recognition.onerror = () => fail(Error('Chrome could not recognize the clip locally.'));
    recognition.onend = () => {
      if (!played || !text.size) fail(Error('No complete local transcript. Try pasting the words.'));
      else finish();
    };
    recognition.onstart = async () => {
      if (started || ended) return;
      started = true;
      try {
        await play();
        if (ended) return;
        played = true;
        recognition.stop();
      } catch (error) { fail(error); }
    };
    try {
      if (track.readyState !== 'live' || recognition.processLocally !== true) throw Error('Offline speech is required.');
      recognition.start(track);
    } catch (error) { fail(error); }
  });
}

// An experimental run is deliberately limited to one short selection. The browser receives
// only the decoded samples for that selection, with no user media capture and no audible output.
export async function localTranscript(analyze,source,options) {
  if (!LOCAL_SPEECH_ENABLED) throw Error('Local speech is not enabled.');
  if (!(source.end-source.start > 0 && source.end-source.start <= 60)) throw Error('Choose up to a minute of speech.');
  const context = new AudioContext(), queue = [];
  let destination;
  try {
    await context.resume();
    if (!(await hasLocalSpeech())) throw Error('Offline English recognition is unavailable.');
    destination = context.createMediaStreamDestination();
    const track = destination.stream.getAudioTracks()[0];
    const measured = await analyze(source,{...options,minPause:0.1,keepPause:0.1,
      onProgress:p => options.onProgress?.(p*0.25),
      onSamples:(channels,rate) => {
        const buffer = context.createBuffer(1,channels[0].length,rate), mono = buffer.getChannelData(0);
        for (const channel of channels) for (let i=0;i<channel.length;i++) mono[i] += channel[i]/channels.length;
        queue.push(buffer);
      }});
    const transcript = await recognizeTrack(track,() => new Promise((resolve,reject) => {
      if (!queue.length) return reject(Error('No audio to play.'));
      let at = context.currentTime+0.1;
      for (let i=0;i<queue.length;i++) {
        const sourceNode = context.createBufferSource();
        sourceNode.buffer = queue[i];
        sourceNode.connect(destination);
        sourceNode.onended = () => {
          if (options.signal?.aborted) return;
          options.onProgress?.(0.25+0.75*(i+1)/queue.length);
          if (i === queue.length-1) resolve();
        };
        sourceNode.start(at);
        at += queue[i].duration;
      }
    }),options.signal);
    return {transcript,measured};
  } finally {
    for (const track of destination?.stream.getTracks() ?? []) track.stop();
    await context.close();
  }
}
