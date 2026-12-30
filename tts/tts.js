// KI-Stimme direkt auf dem Gerät (Piper/VITS über onnxruntime-web).
// Erzeugt eine WAV-Datei und spielt sie wie Musik ab – so kommt die Ansage auch über Bluetooth/CarPlay.
const BASE = new URL('./', import.meta.url).href;
const HF = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/';
export const VOICES = {
  de: [
    { id: 'de_DE-thorsten-medium', name: 'Thorsten (Mann, sehr natürlich)', mb: 63 },
    { id: 'de_DE-thorsten_emotional-medium', name: 'Thorsten emotional (Mann)', mb: 77 },
    { id: 'de_DE-kerstin-low', name: 'Kerstin (Frau)', mb: 63 },
    { id: 'de_DE-ramona-low', name: 'Ramona (Frau)', mb: 63 },
    { id: 'de_DE-eva_k-x_low', name: 'Eva (Frau, klein)', mb: 20 }
  ],
  en: [
    { id: 'en_GB-alba-medium', name: 'Alba (Frau, britisch)', mb: 63 },
    { id: 'en_GB-northern_english_male-medium', name: 'Northern (Mann, britisch)', mb: 63 },
    { id: 'en_GB-jenny_dioco-medium', name: 'Jenny (Frau, britisch)', mb: 63 },
    { id: 'en_GB-alan-medium', name: 'Alan (Mann, britisch)', mb: 63 }
  ],
  tr: [
    { id: 'tr_TR-dfki-medium', name: 'DFKI (Mann)', mb: 63 },
    { id: 'tr_TR-fahrettin-medium', name: 'Fahrettin (Mann)', mb: 63 },
    { id: 'tr_TR-fettah-medium', name: 'Fettah (Mann)', mb: 63 }
  ]
};
export const voiceUrl = id => {
  const [lc, name, q] = id.split('-'), lang = lc.split('_')[0];
  return (self.NL_VOICE_BASE || HF) + `${lang}/${lc}/${name}/${q}/${id}.onnx`;
};
const CACHE = 'nl-voices-v1';

// Dateien einmal laden und im Gerät speichern (offline nutzbar)
async function cachedBuf(url, onProgress) {
  const c = await caches.open(CACHE);
  let r = await c.match(url);
  if (!r) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('Download fehlgeschlagen (' + res.status + ')');
    const total = +res.headers.get('Content-Length') || 0, rd = res.body.getReader(), parts = []; let got = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); got += value.length; onProgress?.(got, total); }
    const blob = new Blob(parts);
    await c.put(url, new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } }));
    return blob.arrayBuffer();
  }
  return r.arrayBuffer();
}
export async function isDownloaded(id) {
  const c = await caches.open(CACHE);
  return !!(await c.match(voiceUrl(id))) && !!(await c.match(voiceUrl(id) + '.json'));
}
export async function removeVoice(id) {
  const c = await caches.open(CACHE); await c.delete(voiceUrl(id)); await c.delete(voiceUrl(id) + '.json'); sessions.delete(id);
}

let ortP = null, phonP = null, phonWasm = null, phonData = null;
function loadOrt() {
  return ortP ??= new Promise((ok, bad) => {
    if (self.ort) return ok(self.ort);
    const s = document.createElement('script'); s.src = BASE + 'ort.wasm.min.js';
    s.onload = () => { const o = self.ort; o.env.wasm.wasmPaths = BASE; o.env.wasm.numThreads = 1; ok(o); };
    s.onerror = () => bad(new Error('ort laden fehlgeschlagen')); document.head.appendChild(s);
  });
}
async function loadPhon() {
  phonP ??= Promise.all([import(BASE + 'piper.js'), cachedBuf(BASE + 'piper_phonemize.wasm'), cachedBuf(BASE + 'piper_phonemize.data')])
    .then(([m, w, d]) => { phonWasm = w; phonData = d; return m.createPiperPhonemize; });
  return phonP;
}
async function phonemize(text, voice) {
  const create = await loadPhon();
  return new Promise((ok, bad) => {
    let done = false;
    create({
      wasmBinary: phonWasm,
      getPreloadedPackage: () => phonData.slice(0),
      print: l => { if (done) return; done = true; try { ok(JSON.parse(l)); } catch (e) { bad(e); } },
      printErr: () => {},
      locateFile: f => BASE + f
    }).then(m => m.callMain(['-l', voice, '--input', JSON.stringify([{ text }]), '--espeak_data', '/espeak-ng-data'])).catch(bad);
  });
}

const sessions = new Map();
export async function prepare(id, onProgress) {
  if (sessions.has(id)) return sessions.get(id);
  const p = (async () => {
    const ort = await loadOrt();
    const cfg = JSON.parse(new TextDecoder().decode(await cachedBuf(voiceUrl(id) + '.json')));
    const model = await cachedBuf(voiceUrl(id), onProgress);
    await loadPhon();
    const sess = await ort.InferenceSession.create(model, { executionProviders: ['wasm'] });
    return { ort, cfg, sess };
  })();
  sessions.set(id, p);
  p.catch(() => sessions.delete(id));
  return p;
}

function wav(f32, rate) {
  const n = f32.length, dv = new DataView(new ArrayBuffer(44 + n * 2));
  const w = (o, s) => [...s].forEach((c, i) => dv.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, n * 2, true);
  let peak = 0; for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(f32[i]));
  const g = peak > 0 ? Math.min(4, 0.95 / peak) : 1;                     // gleichmäßige Lautstärke
  for (let i = 0; i < n; i++) dv.setInt16(44 + i * 2, Math.max(-1, Math.min(1, f32[i] * g)) * 32767, true);
  return new Blob([dv.buffer], { type: 'audio/wav' });
}

// Text → WAV (rate: 1 = normal, >1 schneller)
export async function synth(id, text, rate = 1) {
  const { ort, cfg, sess } = await prepare(id);
  const ph = await phonemize(text, cfg.espeak.voice);
  // Laute über die Lautliste der Stimme in Zahlen umsetzen (wie Piper: ^ Laut _ Laut _ … $)
  let ids = ph.phoneme_ids;
  const M = cfg.phoneme_id_map, P = ph.phonemes;
  if (M && P) {
    const seq = Array.isArray(P) ? P.flat() : [...String(P)];
    ids = [...(M['^'] || [1]), ...(M['_'] || [0])];
    for (const c of seq) { const v = M[c]; if (v) ids.push(...v, ...(M['_'] || [0])); }
    ids.push(...(M['$'] || [2]));
  }
  const inf = cfg.inference || {};
  const feeds = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([BigInt(ids.length)]), [1]),
    scales: new ort.Tensor('float32', Float32Array.from([inf.noise_scale ?? 0.667, (inf.length_scale ?? 1) / rate, inf.noise_w ?? 0.8]), [3])
  };
  if (cfg.num_speakers > 1) feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0n]), [1]);
  const out = await sess.run(feeds);
  return wav(out.output.data, cfg.audio.sample_rate);
}
