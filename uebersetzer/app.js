/* Sprach-Dolmetscher: Deutsch ⇄ Englisch, Deutsch ⇄ Türkisch
   Spracherkennung und Vorlesen vom Gerät (Safari/Siri), Übersetzung über MyMemory. */
{
'use strict';
const $ = id => document.getElementById(id);
const load = (k, d) => { try { const v = localStorage.getItem('dm.' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('dm.' + k, JSON.stringify(v)); } catch {} };

const LANGS = {
  de: { name: 'Deutsch', rec: 'de-DE', tts: 'de-DE', hint: 'tippen & sprechen', label: 'DE' },
  en: { name: 'English', rec: 'en-GB', tts: 'en-GB', hint: 'tap & speak', label: 'EN' },
  tr: { name: 'Türkçe', rec: 'tr-TR', tts: 'tr-TR', hint: 'dokun ve konuş', label: 'TR' }
};
let pair = load('pair', 'en');          // 'en' oder 'tr' = Partnersprache
let history = load('history', []);      // [{from,to,orig,tr,t}]

/* ---------- Sprachpaar ---------- */
function setPair(p) {
  pair = p; save('pair', p);
  document.querySelectorAll('#pairs button').forEach(b => b.classList.toggle('on', b.dataset.pair === p));
  $('otherName').textContent = LANGS[p].name;
  $('otherHint').textContent = LANGS[p].hint;
  $('sendDe').textContent = 'DE → ' + LANGS[p].label;
  $('sendOther').textContent = LANGS[p].label + ' → DE';
}
document.querySelectorAll('#pairs button').forEach(b => b.addEventListener('click', () => setPair(b.dataset.pair)));

/* ---------- Übersetzen (MyMemory, Text in Stücke bis 450 Zeichen) ---------- */
function chunks(text) {
  const parts = text.match(/[^.!?…]+[.!?…]*\s*/g) || [text], out = [];
  let cur = '';
  for (const p of parts) { if ((cur + p).length > 450 && cur) { out.push(cur); cur = ''; } cur += p; }
  if (cur.trim()) out.push(cur);
  return out;
}
async function translate(text, from, to) {
  const res = [];
  for (const c of chunks(text)) {
    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(c.trim())}&langpair=${from}|${to}`;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    let j;
    try { j = await (await fetch(url, { signal: ctl.signal })).json(); }
    finally { clearTimeout(timer); }
    const t = j?.responseData?.translatedText || '';
    if (j?.responseStatus == 429 || /MYMEMORY WARNING|QUOTA/i.test(t)) throw new Error('Tageslimit des kostenlosen Übersetzungsdienstes erreicht. Morgen geht es wieder.');
    if (!t || (j.responseStatus && j.responseStatus != 200)) throw new Error(j?.responseDetails || 'Übersetzung fehlgeschlagen');
    res.push(t.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
  }
  return res.join(' ');
}

/* ---------- Vorlesen ---------- */
let voices = [];
const loadVoices = () => { voices = speechSynthesis?.getVoices?.() || []; };
if ('speechSynthesis' in window) { loadVoices(); speechSynthesis.onvoiceschanged = loadVoices; }
function speak(text, lang) {
  if (!('speechSynthesis' in window)) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = LANGS[lang].tts; u.rate = 0.95;
    const v = voices.find(v => v.lang === u.lang) || voices.find(v => v.lang.startsWith(lang));
    if (v) u.voice = v;
    speechSynthesis.cancel(); speechSynthesis.speak(u);
  } catch {}
}

/* ---------- Verlauf ---------- */
function bubble(m, i) {
  const el = document.createElement('div');
  el.className = 'msg ' + (m.from === 'de' ? 'de' : 'other') + (m.pending ? ' pending' : '') + (m.err ? ' err' : '');
  const o = document.createElement('div'); o.className = 'orig'; o.textContent = LANGS[m.from].label + ': ' + m.orig;
  const t = document.createElement('div'); t.className = 'tr'; t.textContent = m.pending ? 'übersetze …' : m.err ? m.err : m.tr;
  el.append(o, t);
  if (!m.pending && !m.err) {
    const a = document.createElement('div'); a.className = 'acts';
    a.innerHTML = `<button data-act="say" data-i="${i}">Nochmal vorlesen</button><button data-act="show" data-i="${i}">Groß zeigen</button><button data-act="copy" data-i="${i}">Kopieren</button>`;
    el.append(a);
  }
  return el;
}
function render() {
  const chat = $('chat');
  chat.querySelectorAll('.msg').forEach(e => e.remove());
  $('empty').hidden = history.length > 0;
  history.forEach((m, i) => chat.append(bubble(m, i)));
  chat.scrollTop = chat.scrollHeight;
}
$('chat').addEventListener('click', async e => {
  const b = e.target.closest('[data-act]'); if (!b) return;
  const m = history[+b.dataset.i]; if (!m) return;
  if (b.dataset.act === 'say') speak(m.tr, m.to);
  if (b.dataset.act === 'show') { $('showText').textContent = m.tr; $('showOrig').textContent = m.orig; $('show').hidden = false; }
  if (b.dataset.act === 'copy') { try { await navigator.clipboard.writeText(m.tr); b.textContent = 'Kopiert'; } catch { b.textContent = 'Nicht möglich'; } }
});
$('showClose').addEventListener('click', () => { $('show').hidden = true; });
$('clear').addEventListener('click', () => {
  if ($('clear').dataset.arm) { history = []; save('history', history); render(); delete $('clear').dataset.arm; $('clear').textContent = 'Verlauf löschen'; }
  else { $('clear').dataset.arm = 1; $('clear').textContent = 'Wirklich löschen?'; setTimeout(() => { delete $('clear').dataset.arm; $('clear').textContent = 'Verlauf löschen'; }, 3000); }
});
$('autoSpeak').checked = load('autoSpeak', true);
$('autoSpeak').addEventListener('change', () => save('autoSpeak', $('autoSpeak').checked));

async function handle(text, from) {
  text = text.trim(); if (!text) return;
  const to = from === 'de' ? pair : 'de';
  const m = { from, to, orig: text, tr: '', t: Date.now(), pending: true };
  history.push(m); render();
  try {
    m.tr = await translate(text, from, to);
    delete m.pending;
    if ($('autoSpeak').checked) speak(m.tr, to);
  } catch (e) {
    delete m.pending; m.err = e.name === 'AbortError' ? 'Keine Antwort vom Übersetzungsdienst. Internet prüfen.' : e.message;
  }
  history = history.slice(-60); save('history', history.filter(x => !x.err)); render();
}

/* ---------- Spracherkennung ---------- */
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
let rec = null, recLang = null, finalText = '';
function stopRec() { try { rec?.stop(); } catch {} }
function listen(lang, btn) {
  if (rec) { stopRec(); return; }              // zweites Tippen beendet
  if (!SR) {
    $('typed').focus();
    $('typed').placeholder = 'Spracheingabe hier nicht verfügbar: Tippe ins Feld und nutze das Mikrofon der Tastatur.';
    return;
  }
  try { speechSynthesis?.cancel(); } catch {}
  rec = new SR(); recLang = lang; finalText = '';
  rec.lang = LANGS[lang].rec; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
  btn.classList.add('listening'); btn.querySelector('.hint').textContent = lang === 'de' ? 'höre zu … (tippen = fertig)' : 'listening … (tap = done)';
  $('live').hidden = false; $('liveLang').textContent = LANGS[lang].label; $('liveText').textContent = '…';
  rec.onresult = ev => {
    let interim = ''; finalText = '';
    for (const r of ev.results) { if (r.isFinal) finalText += r[0].transcript; else interim += r[0].transcript; }
    $('liveText').textContent = finalText + interim || '…';
    if (!finalText) finalText = interim;      // falls kein "final" kommt
  };
  rec.onerror = ev => {
    const msg = { 'not-allowed': 'Mikrofon nicht erlaubt. iPhone: Einstellungen → Safari → Mikrofon → Erlauben. Außerdem Einstellungen → Siri → „Diktierfunktion“ einschalten.', 'service-not-allowed': 'Spracherkennung nicht erlaubt. iPhone: Einstellungen → Allgemein → Tastatur → Diktierfunktion einschalten.', 'no-speech': 'Nichts gehört. Nochmal tippen und sprechen.', 'network': 'Spracherkennung braucht Internet.', 'audio-capture': 'Kein Mikrofon gefunden.' }[ev.error];
    if (msg) { $('liveText').textContent = msg; setTimeout(() => { if (!rec) $('live').hidden = true; }, 6000); }
  };
  rec.onend = () => {
    btn.classList.remove('listening'); btn.querySelector('.hint').textContent = LANGS[recLang === 'de' ? 'de' : pair].hint;
    const txt = finalText.trim(), l = recLang;
    rec = null;
    if (txt) { $('live').hidden = true; handle(txt, l); }
  };
  try { rec.start(); } catch (e) { rec = null; btn.classList.remove('listening'); $('liveText').textContent = 'Start fehlgeschlagen: ' + e.message; }
}
$('micDe').addEventListener('click', () => listen('de', $('micDe')));
$('micOther').addEventListener('click', () => listen(pair, $('micOther')));

/* ---------- Tippen / Tastatur-Diktat ---------- */
const typed = $('typed');
typed.addEventListener('input', () => { typed.style.height = 'auto'; typed.style.height = Math.min(120, typed.scrollHeight) + 'px'; });
function sendTyped(from) { const t = typed.value; typed.value = ''; typed.style.height = ''; handle(t, from); }
$('sendDe').addEventListener('click', () => sendTyped('de'));
$('sendOther').addEventListener('click', () => sendTyped(pair));

setPair(pair); render();
window.__dm = { handle, translate, history: () => history };
}
