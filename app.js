/* Nightliner Copilot – Begleit-App für Nightliner-/Busfahrer
   Karte, Blitzer & Meldungen, Durchfahrtshöhen, Autobahn-Verkehr, Lenkzeiten, Tourplan. */
{
'use strict';

/* ---------- Helfer ---------- */
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const load = (k, d) => { try { const v = localStorage.getItem('nl.' + k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem('nl.' + k, JSON.stringify(v)); } catch {} };
const H = 3600e3, MIN = 60e3;
const R_EARTH = 6371e3, rad = x => x * Math.PI / 180, deg = x => x * 180 / Math.PI;
function dist(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (deg(Math.atan2(y, x)) + 360) % 360;
}
const angDiff = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
const fmtDist = m => m >= 1000 ? (m / 1000).toFixed(m >= 10000 ? 0 : 1).replace('.', ',') + ' km' : Math.round(m / 50) * 50 + ' m';
const fmtDur = ms => { const neg = ms < 0; ms = Math.abs(ms); const h = Math.floor(ms / H), m = Math.floor(ms % H / MIN); return (neg ? '−' : '') + h + ':' + String(m).padStart(2, '0') + ' h'; };
const fmtTime = t => new Date(t).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
const fmtDay = t => new Date(t).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' });
const todayStr = () => { const d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const toLocalInput = t => { const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

/* ---------- Einstellungen ---------- */
const SET_IDS = { sCam: true, sMob: true, sPol: true, sHeight: true, sTraffic: true, sVoice: true, sBeep: true, sBusH: '4.00', sBusW: '19', sTtl: '4', sFont: '19' };
const set = Object.assign({}, SET_IDS, load('settings', {}));
for (const id in SET_IDS) {
  const el = $(id);
  if (el.type === 'checkbox') el.checked = !!set[id]; else el.value = set[id];
  el.addEventListener('change', () => {
    set[id] = el.type === 'checkbox' ? el.checked : el.value;
    save('settings', set);
    if (id === 'sBusH' || id === 'sBusW') renderRestrictions();
    if (id === 'sFont') applyFont();
  });
}
function applyFont() { document.documentElement.style.setProperty('--fs', (set.sFont || '19') + 'px'); try { map.invalidateSize(); } catch {} }
const busH = () => parseFloat(String(set.sBusH).replace(',', '.')) || 4;
const busW = () => parseFloat(String(set.sBusW).replace(',', '.')) || 19;

/* ---------- Tabs ---------- */
function showView(v) {
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  if (v === 'map') setTimeout(() => map.invalidateSize(), 50);
  if (v === 'drive') renderDrive();
  if (v === 'traffic') renderTraffic();
}
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => showView(b.dataset.v)));

/* ---------- Karte ---------- */
const startPos = load('lastPos', { lat: 51.16, lon: 10.45 });
const map = L.map('map', { zoomControl: false, attributionControl: true }).setView([startPos.lat, startPos.lon], startPos.z || 6);
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
  maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Autobahn GmbH'
}).addTo(map);
const icon = (cls, txt) => L.divIcon({ className: '', html: `<div class="mk ${cls}">${esc(txt)}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] });
const layers = { cam: L.layerGroup().addTo(map), restr: L.layerGroup().addTo(map), rep: L.layerGroup().addTo(map), traf: L.layerGroup().addTo(map) };
const meMarker = L.marker([startPos.lat, startPos.lon], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [22, 22], iconAnchor: [11, 11] }), zIndexOffset: 1000 });
let follow = true;
map.on('dragstart', () => { follow = false; });
$('centerBtn').addEventListener('click', () => { follow = true; if (me) map.setView([me.lat, me.lon], Math.max(map.getZoom(), 14)); });

/* ---------- Zustand ---------- */
let me = null;            // {lat, lon, speed (m/s), heading (°), t}
let cams = [];            // feste Blitzer aus OSM
let restr = [];           // Höhen-/Gewichtsbeschränkungen aus OSM
let reports = load('reports', []);
let traffic = load('traffic', { roads: [], items: [], t: 0 });
let lastOsmFetch = null, osmBusy = false;

/* ---------- Ton, Sprache, Display an ---------- */
let audio = null, wakeLock = null;
function beep(n = 2) {
  if (!set.sBeep || !audio) return;
  for (let i = 0; i < n; i++) {
    const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + i * 0.28;
    o.frequency.value = i % 2 ? 1320 : 880; o.type = 'square';
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.22);
    o.connect(g).connect(audio.destination); o.start(t0); o.stop(t0 + 0.25);
  }
}
function say(text) {
  if (!set.sVoice || !('speechSynthesis' in window)) return;
  try { const u = new SpeechSynthesisUtterance(text); u.lang = 'de-DE'; u.rate = 1.05; speechSynthesis.cancel(); speechSynthesis.speak(u); } catch {}
}
async function keepAwake() {
  try { if ('wakeLock' in navigator && document.visibilityState === 'visible') wakeLock = await navigator.wakeLock.request('screen'); } catch {}
}
document.addEventListener('visibilitychange', () => { if (watchId !== null && document.visibilityState === 'visible') keepAwake(); });

/* ---------- GPS ---------- */
let watchId = null, prev = null;
let startedAt = 0, lowWatch = null, waitTimer = null;
$('startBtn').addEventListener('click', () => {
  if (watchId !== null) {
    if (Date.now() - startedAt < 3000) return;     // versehentlichen Doppeltipp ignorieren
    stopTrip(); return;
  }
  $('gpsState').textContent = 'GPS sucht …';       // sofortige Rückmeldung
  info('Standort wird angefragt …');
  try {
    if (!('geolocation' in navigator)) { $('gpsState').textContent = 'GPS Fehler'; info('Dieses Gerät bietet keinen Standort im Browser.'); return; }
    startedAt = Date.now();
    // genaue Ortung (GPS) und zusätzlich ungenaue (WLAN/Mobilfunk) für drinnen
    watchId = navigator.geolocation.watchPosition(onPos, onPosErr, { enableHighAccuracy: true, maximumAge: 2000, timeout: 30000 });
    lowWatch = navigator.geolocation.watchPosition(p => { if (!me || me.acc > 150 || Date.now() - me.t > 15000) onPos(p); }, () => {}, { enableHighAccuracy: false, maximumAge: 30000, timeout: 60000 });
    $('startBtn').textContent = 'Beenden';
    clearTimeout(waitTimer);
    waitTimer = setTimeout(() => {
      if (watchId !== null && !me) info('Noch kein Standort. Drinnen kann das dauern. Prüfe: Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → „Beim Verwenden der App“.');
    }, 15000);
  } catch (err) {
    $('gpsState').textContent = 'GPS Fehler';
    info('Start fehlgeschlagen: ' + (err && err.message || err));
  }
  try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
  try { say('Fahrt gestartet. Gute Fahrt.'); } catch {}
  keepAwake();
});
function stopTrip() {
  try { navigator.geolocation.clearWatch(watchId); navigator.geolocation.clearWatch(lowWatch); } catch {}
  watchId = null; lowWatch = null; clearTimeout(waitTimer);
  try { wakeLock?.release(); } catch {}
  $('startBtn').textContent = 'Starten';
  $('gpsState').textContent = 'GPS aus'; $('gpsState').classList.remove('ok');
  $('speed').textContent = '– km/h'; hideAlert(); info('');
}
function onPosErr(e) {
  if (me && Date.now() - me.t < 30000) return;     // WLAN-Ortung liefert noch: kein Fehler anzeigen
  $('gpsState').textContent = 'GPS Fehler'; $('gpsState').classList.remove('ok');
  info(e.code === 1
    ? 'Standortzugriff verweigert. iPhone: Einstellungen → Datenschutz & Sicherheit → Ortungsdienste → Safari-Websites → „Beim Verwenden der App“. Danach App schließen und neu öffnen.'
    : e.code === 3 ? 'Noch kein Standort (Zeitüberschreitung). Die App sucht weiter. Drinnen kann es dauern, am Fenster geht es schneller.'
    : 'Standort nicht verfügbar: ' + e.message + ' (Fehler ' + e.code + ')');
}
// Unerwartete Fehler sichtbar machen statt still zu scheitern
addEventListener('error', e => info('Fehler: ' + e.message));
addEventListener('unhandledrejection', e => { const m = String(e.reason && e.reason.message || e.reason); if (!/wake|lock|play|audio/i.test(m)) info('Fehler: ' + m); });
function onPos(p) {
  const c = p.coords, now = { lat: c.latitude, lon: c.longitude, t: p.timestamp, acc: c.accuracy };
  let speed = c.speed, heading = c.heading;
  if (prev) {
    const d = dist(prev, now), dt = (now.t - prev.t) / 1000;
    if ((speed == null || isNaN(speed)) && dt > 0) speed = d / dt;
    if ((heading == null || isNaN(heading)) && d > 8) heading = bearing(prev, now);
  }
  if ((heading == null || isNaN(heading)) && me) heading = me.heading;
  me = { ...now, speed: speed || 0, heading: heading ?? null };
  if (!prev || dist(prev, now) > 8) prev = now;
  if (/Standort|GPS|Zeitüberschreitung/.test($('mapInfo').textContent)) info('');
  $('gpsState').textContent = (c.accuracy > 150 ? 'WLAN ±' : 'GPS ±') + Math.round(c.accuracy) + ' m'; $('gpsState').classList.add('ok');
  $('speed').textContent = Math.round(me.speed * 3.6) + ' km/h';
  meMarker.setLatLng([me.lat, me.lon]); if (!map.hasLayer(meMarker)) meMarker.addTo(map);
  if (follow) map.setView([me.lat, me.lon], map.getZoom() < 12 ? 15 : map.getZoom(), { animate: false });
  save('lastPos', { lat: me.lat, lon: me.lon, z: 13 });
  if (!lastOsmFetch || dist(lastOsmFetch, me) > 12000) fetchOsm(me);
  checkWarnings();
}
function info(t) { $('mapInfo').textContent = t; }

/* ---------- OSM: Blitzer + Durchfahrtshöhen/-gewichte ---------- */
const OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
function parseHeight(v) {
  if (!v) return null; v = String(v).trim();
  const ft = v.match(/^(\d+)\s*'\s*(?:(\d+)\s*")?$/);
  if (ft) return (+ft[1] * 12 + +(ft[2] || 0)) * 0.0254;
  const n = parseFloat(v.replace(',', '.'));
  return isNaN(n) ? null : n;
}
function parseWeight(v) {
  if (!v) return null; const n = parseFloat(String(v).replace(',', '.'));
  if (isNaN(n)) return null; return /lbs?|st\b/.test(v) ? null : n;
}
/* Zwei getrennte, leichte Abfragen: Blitzer (25 km) und Engstellen (10 km).
   Mehrere Server, Zeitlimit je Server, Ergebnis wird auf dem Gerät gespeichert. */
let osmStatus = load('osmStatus', 'Noch nicht geladen.');
function setOsmStatus(t) { osmStatus = t; save('osmStatus', t); const el = $('osmStatus'); if (el) el.textContent = t; }
async function overpass(q) {
  const errs = [];
  // private.coffee verteilt auf mehrere Rechner: bei Fehler gleich nochmal fragen
  for (const url of [OVERPASS[0], OVERPASS[1], OVERPASS[1], OVERPASS[1], OVERPASS[2], OVERPASS[3]]) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 25000);
    try {
      const r = await fetch(url, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const j = await r.json();
      if (j.remark && /runtime error|timed out/i.test(j.remark) && !(j.elements || []).length) throw new Error('Server überlastet');
      return { j, host: new URL(url).host };
    } catch (e) { errs.push(new URL(url).host + ': ' + (e.name === 'AbortError' ? 'Zeitüberschreitung' : e.message)); }
    finally { clearTimeout(timer); }
  }
  throw new Error(errs.join(' · '));
}
let camStore = load('cams', {});           // id -> live nachgeladene Blitzer
cams = Object.values(camStore);
async function fetchOsm(pos) {
  if (osmBusy) return; osmBusy = true;
  const ll = `${pos.lat.toFixed(5)},${pos.lon.toFixed(5)}`;
  if (!cams.length) info('Lade Blitzer …');
  let camOk = false;
  try {
    const { j, host } = await overpass(`[out:json][timeout:25];node["highway"="speed_camera"](around:25000,${ll});out;`);
    for (const e of j.elements || []) {
      const tg = e.tags || {};
      camStore['cam' + e.id] = { id: 'cam' + e.id, lat: e.lat, lon: e.lon, maxspeed: tg.maxspeed || '', dir: tg.direction || '' };
    }
    const keys = Object.keys(camStore);
    if (keys.length > 3000) for (const k of keys.slice(0, keys.length - 3000)) delete camStore[k];
    save('cams', camStore); mergeCams(); renderCams();
    camOk = true;
    const near = cams.filter(c => dist(pos, c) < 25000).length;
    setOsmStatus(`${fmtTime(Date.now())}: Live-Abgleich erfolgreich, ${near} feste Blitzer im Umkreis von 25 km (${host}).`);
    info(`${near} feste Blitzer im Umkreis von 25 km`);
    lastOsmFetch = { lat: pos.lat, lon: pos.lon };
  } catch (e) {
    setOsmStatus(`${fmtTime(Date.now())}: Live-Abgleich nicht möglich (Server überlastet). Die gespeicherten Blitzer werden weiter genutzt.`);
    if (!cams.length) info('Blitzer-Server nicht erreichbar. Neuer Versuch in 1 Minute.'); else info('');
  }
  try {
    const a = `(around:10000,${ll})`;
    const { j } = await overpass(`[out:json][timeout:25];(way["highway"]["maxheight"]${a};way["highway"]["maxweight"]${a};);out geom;`);
    restr = [];
    for (const e of j.elements || []) {
      const tg = e.tags || {};
      if (e.geometry) restr.push({ id: 'way' + e.id, pts: e.geometry.map(g => ({ lat: g.lat, lon: g.lon })), h: parseHeight(tg.maxheight), w: parseWeight(tg.maxweight), name: tg.name || tg.ref || '' });
    }
    renderRestrictions();
    if (restrictive().length) info(`${restrictive().length} Engstellen für deinen Bus im Umkreis von 10 km`);
  } catch { /* Engstellen beim nächsten Mal */ }
  setTimeout(() => { if (/^\d+ (feste|Engstellen)/.test($('mapInfo').textContent)) info(''); }, 8000);
  osmBusy = false;
  if (!camOk) { lastOsmFetch = null; setTimeout(() => { if (!lastOsmFetch) fetchOsm(me || pos); }, 60000); }
}
// Auch ohne GPS: Blitzer für den sichtbaren Kartenausschnitt laden, wenn man hineinzoomt
let areaTimer = null;
map.on('moveend', () => {
  clearTimeout(areaTimer);
  areaTimer = setTimeout(() => {
    if (map.getZoom() < 10) return;
    const c = map.getCenter(), pos = { lat: c.lat, lon: c.lng };
    if (watchId !== null && me) return;            // während der Fahrt lädt das GPS
    if (lastOsmFetch && dist(lastOsmFetch, pos) < 12000) return;
    fetchOsm(pos);
  }, 800);
});
function renderCams() {
  layers.cam.clearLayers();
  if (map.getZoom() < 10) return;                  // weit herausgezoomt: keine Einzelpunkte
  const bb = map.getBounds().pad(0.2); let n = 0;
  for (const c of cams) {
    if (!bb.contains([c.lat, c.lon])) continue;
    L.marker([c.lat, c.lon], { icon: icon('cam', c.maxspeed || 'B') }).bindPopup(`<b>Fester Blitzer</b>${c.maxspeed ? '<br>Limit ' + esc(c.maxspeed) : ''}`).addTo(layers.cam);
    if (++n >= 600) break;
  }
}
map.on('moveend', renderCams);
// Mitgelieferte Blitzerdaten (OpenStreetMap, 11 Länder) – funktionieren auch offline
let baseInfo = '';
function mergeCams() { const m = new Map(baseCams.map(c => [c.id, c])); for (const c of Object.values(camStore)) m.set(c.id, c); cams = [...m.values()]; }
let baseCams = [];
fetch('cams.json').then(r => r.json()).then(d => {
  baseCams = d.c.map(([id, lat, lon, ms]) => ({ id: 'cam' + id, lat, lon, maxspeed: ms || '', dir: '' }));
  mergeCams(); renderCams();
  baseInfo = `${baseCams.length.toLocaleString('de-DE')} Blitzer in der App gespeichert (Stand ${new Date(d.t + 'T12:00').toLocaleDateString('de-DE')}).`;
  if ($('osmBase')) $('osmBase').textContent = baseInfo;
  if (me) checkWarnings();
}).catch(() => { if ($('osmBase')) $('osmBase').textContent = 'Gespeicherte Blitzerdaten konnten nicht geladen werden.'; });
const restrictive = () => restr.filter(r => (r.h && r.h < busH() + 0.05) || (r.w && r.w < busW()));
function renderRestrictions() {
  layers.restr.clearLayers();
  for (const r of restrictive()) {
    const label = r.h && r.h < busH() + 0.05 ? r.h.toFixed(2).replace('.', ',') + 'm' : r.w + 't';
    L.polyline(r.pts.map(p => [p.lat, p.lon]), { color: '#ff4757', weight: 7, opacity: .85 }).addTo(layers.restr);
    const mid = r.pts[Math.floor(r.pts.length / 2)];
    L.marker([mid.lat, mid.lon], { icon: icon('height', label) }).bindPopup(`<b>${r.h && r.h < busH() + 0.05 ? 'Durchfahrtshöhe ' + esc(label) : 'Gewichtsgrenze ' + esc(label)}</b>${r.name ? '<br>' + esc(r.name) : ''}<br>Dein Bus: ${busH().toFixed(2).replace('.', ',')} m / ${busW()} t`).addTo(layers.restr);
  }
}

/* ---------- Eigene Meldungen ---------- */
const REP = {
  mobile: { label: 'Mobiler Blitzer', short: 'M', alert: 'cam', say: 'Gemeldeter mobiler Blitzer', set: 'sMob' },
  police: { label: 'Polizeikontrolle', short: 'P', alert: 'pol', say: 'Gemeldete Polizeikontrolle', set: 'sPol' },
  accident: { label: 'Unfall', short: '!', alert: 'traffic', say: 'Gemeldeter Unfall', set: 'sTraffic' },
  hazard: { label: 'Gefahr', short: '!', alert: 'traffic', say: 'Gemeldete Gefahr', set: 'sTraffic' },
  jam: { label: 'Stau', short: 'S', alert: 'traffic', say: 'Gemeldeter Stau', set: 'sTraffic' },
  parking: { label: 'Busparkplatz', short: 'P', alert: null, say: '', set: null }
};
function liveReports() {
  const ttl = (parseFloat(set.sTtl) || 4) * H, now = Date.now();
  return reports.filter(r => r.type === 'parking' || now - r.t < ttl);
}
function renderReports() {
  reports = liveReports(); save('reports', reports);
  layers.rep.clearLayers();
  for (const r of reports) {
    const d = REP[r.type];
    L.marker([r.lat, r.lon], { icon: icon(r.type, d.short) })
      .bindPopup(`<b>${esc(d.label)}</b><br>gemeldet ${fmtDay(r.t)} ${fmtTime(r.t)}<br><button data-del="${esc(r.id)}">Löschen</button>`).addTo(layers.rep);
  }
}
map.on('popupopen', e => {
  const b = e.popup.getElement()?.querySelector('[data-del]');
  if (b) b.addEventListener('click', () => { reports = reports.filter(r => r.id !== b.dataset.del); renderReports(); map.closePopup(); });
});
$('reportBtn').addEventListener('click', () => {
  if (!me) { info('Für eine Meldung zuerst „Starten“ tippen (GPS).'); return; }
  $('repDlg').showModal();
});
$('repCancel').addEventListener('click', () => $('repDlg').close());
document.querySelectorAll('[data-r]').forEach(b => b.addEventListener('click', () => {
  reports.push({ id: 'r' + Date.now(), type: b.dataset.r, lat: me.lat, lon: me.lon, t: Date.now() });
  renderReports(); $('repDlg').close(); beep(1);
  info(REP[b.dataset.r].label + ' gespeichert.');
}));
$('sClearReports').addEventListener('click', () => { reports = []; renderReports(); });
$('osmStatus').textContent = osmStatus;
$('osmReload').addEventListener('click', () => {
  const c = map.getCenter(), pos = me || { lat: c.lat, lon: c.lng };
  lastOsmFetch = null; setOsmStatus('Lade …'); fetchOsm(pos);
});

/* ---------- Warnlogik ---------- */
let active = null;                 // aktuell angezeigte Warnung
const warned = new Map();          // id -> Zeitpunkt der Ansage
function candidates() {
  const list = [];
  if (set.sCam && me) for (const c of cams) if (Math.abs(c.lat - me.lat) < 0.03 && Math.abs(c.lon - me.lon) < 0.05) list.push({ id: c.id, lat: c.lat, lon: c.lon, kind: 'cam', text: 'Blitzer' + (c.maxspeed ? ' · ' + c.maxspeed : ''), speech: 'Achtung Blitzer' + (c.maxspeed ? ', Tempo ' + c.maxspeed : '') });
  for (const r of liveReports()) {
    const d = REP[r.type]; if (!d.alert || !set[d.set]) continue;
    list.push({ id: r.id, lat: r.lat, lon: r.lon, kind: d.alert, text: d.label, speech: d.say });
  }
  if (set.sHeight && me) for (const r of restrictive()) {
    let best = null, bd = Infinity;
    for (const p of r.pts) { const d = dist(me, p); if (d < bd) { bd = d; best = p; } }
    if (!best) continue;
    const isH = r.h && r.h < busH() + 0.05, val = isH ? r.h.toFixed(2).replace('.', ',') + ' m' : r.w + ' t';
    list.push({ id: r.id, lat: best.lat, lon: best.lon, kind: 'height', far: true, text: (isH ? 'Durchfahrt nur ' : 'Gewicht max. ') + val, speech: isH ? 'Achtung, Durchfahrtshöhe ' + val.replace(',', ' Komma ') : 'Achtung, Gewichtsgrenze ' + val });
  }
  if (set.sTraffic) for (const t of traffic.items) if (t.kind === 'warning' && t.jam || t.kind === 'closure')
    list.push({ id: t.id, lat: t.lat, lon: t.lon, kind: 'traffic', far: true, text: t.kind === 'closure' ? 'Sperrung voraus' : 'Stau voraus', speech: t.kind === 'closure' ? 'Sperrung voraus' : 'Stau voraus' });
  return list;
}
function checkWarnings() {
  if (!me) return;
  const v = me.speed || 0, moving = v > 3 && me.heading != null;
  let best = null;
  for (const c of candidates()) {
    const d = dist(me, c);
    const range = c.kind === 'traffic' ? Math.max(2000, v * 120) : c.kind === 'height' ? Math.max(500, Math.min(2500, v * 45)) : Math.max(300, Math.min(1500, v * 30));
    if (d > range) continue;
    const ahead = moving ? angDiff(me.heading, bearing(me, c)) < 50 : d < 250;
    if (!ahead) continue;
    if (!best || d < best.d) best = { ...c, d };
  }
  if (!best) { hideAlert(); return; }
  showAlert(best);
  const last = warned.get(best.id);
  if (!last || Date.now() - last > 10 * MIN) {
    warned.set(best.id, Date.now());
    beep(best.kind === 'height' ? 3 : 2);
    say(best.speech + ' in ' + fmtDist(best.d).replace(',', ' Komma '));
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }
}
function showAlert(a) {
  const el = $('alert'); el.hidden = false; el.className = a.kind;
  el.innerHTML = `<span>${esc(a.text)}</span><span class="d">${esc(fmtDist(a.d))}</span>`;
  active = a;
}
function hideAlert() { $('alert').hidden = true; active = null; }
setInterval(() => renderReports(), 5 * MIN);

/* ---------- Verkehr (Autobahn GmbH) ---------- */
const API = 'https://verkehr.autobahn.de/o/autobahn/';
const JAM = /STATIONARY|QUEUING|SLOW|STAU|stockend/i;
$('roadInput').value = traffic.roads.join(', ');
let tFilter = new Set(load('tFilter', ['warning', 'closure']));
document.querySelectorAll('#trafficFilter button').forEach(b => {
  b.classList.toggle('on', tFilter.has(b.dataset.f));
  b.addEventListener('click', () => {
    tFilter.has(b.dataset.f) ? tFilter.delete(b.dataset.f) : tFilter.add(b.dataset.f);
    b.classList.toggle('on'); save('tFilter', [...tFilter]); renderTraffic();
  });
});
$('roadLoad').addEventListener('click', () => {
  const roads = [...new Set(($('roadInput').value.toUpperCase().match(/A\s*\d{1,3}/g) || []).map(s => s.replace(/\s/g, '')))];
  if (!roads.length) { $('trafficState').textContent = 'Bitte Autobahnen eingeben, z. B. A1, A7.'; return; }
  traffic.roads = roads; $('roadInput').value = roads.join(', '); loadTraffic();
});
async function getJson(url) { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }
function toItem(o, kind, road) {
  const lat = parseFloat(o.coordinate?.lat), lon = parseFloat(o.coordinate?.long);
  if (isNaN(lat) || isNaN(lon)) return null;
  const desc = (o.description || []).filter(Boolean);
  const extra = kind === 'parking' ? (o.lorryParkingFeatureIcons || []).map(f => f.description).filter(Boolean) : [];
  return {
    id: kind + ':' + (o.identifier || road + lat + lon), kind, road, lat, lon,
    title: o.title || road, sub: o.subtitle || '', desc: desc.join(' · '), extra,
    delay: o.delayTimeValue ? parseInt(o.delayTimeValue) : null,
    jam: kind === 'warning' && (JAM.test(o.abnormalTrafficType || '') || JAM.test(desc.join(' ')) || !!o.delayTimeValue),
    start: o.startTimestamp || null
  };
}
async function loadTraffic() {
  if (!traffic.roads.length) return;
  $('trafficState').textContent = 'Lade ' + traffic.roads.join(', ') + ' …';
  const items = []; let fails = 0;
  await Promise.all(traffic.roads.flatMap(road => [
    ['warning', 'warning'], ['closure', 'closure'], ['parking_lorry', 'parking']
  ].map(async ([svc, kind]) => {
    try {
      const j = await getJson(API + encodeURIComponent(road) + '/services/' + svc);
      for (const o of j[svc] || []) { const it = toItem(o, kind, road); if (it) items.push(it); }
    } catch { fails++; }
  })));
  if (!items.length && fails) {
    $('trafficState').textContent = 'Verkehrsdaten gerade nicht erreichbar. Prüfe die Internetverbindung.';
    return;
  }
  traffic = { roads: traffic.roads, items, t: Date.now() }; save('traffic', traffic);
  renderTraffic(); checkWarnings();
}
function renderTraffic() {
  const ref = me || null;
  const list = traffic.items.filter(i => tFilter.has(i.kind))
    .map(i => ({ ...i, d: ref ? dist(ref, i) : null }))
    .sort((a, b) => (a.d ?? 0) - (b.d ?? 0) || (b.jam - a.jam));
  $('trafficState').textContent = traffic.t
    ? `${traffic.roads.join(', ')} · Stand ${fmtTime(traffic.t)} · ${list.length} Einträge${ref ? '' : ' · Fahrt starten, um nach Entfernung zu sortieren'}`
    : 'Gib die Autobahnen deiner Route ein, z. B. A2, A7.';
  $('trafficList').innerHTML = list.slice(0, 150).map(i => {
    const tag = i.kind === 'parking' ? '<span class="tag park">Parkplatz</span>' : i.kind === 'closure' ? '<span class="tag close">Sperrung</span>' : i.jam ? '<span class="tag jam">Stau</span>' : '<span class="tag warn">Warnung</span>';
    const nav = `https://www.google.com/maps/dir/?api=1&destination=${i.lat},${i.lon}`;
    return `<li>${tag}<span class="t">${esc(i.title)}</span>
      <div class="m">${esc(i.sub)}${i.d != null ? ' · ' + esc(fmtDist(i.d)) + ' entfernt' : ''}${i.delay ? ' · +' + esc(i.delay) + ' min' : ''}</div>
      ${i.desc ? `<div class="m">${esc(i.desc).slice(0, 400)}</div>` : ''}
      ${i.extra.length ? `<div class="m">${esc(i.extra.join(', '))}</div>` : ''}
      <div class="acts"><button data-show="${esc(i.id)}">Auf Karte</button>${i.kind === 'parking' ? `<a href="${nav}" target="_blank" rel="noopener">Hinfahren</a>` : ''}</div></li>`;
  }).join('') || (traffic.t ? '<li class="m">Keine Einträge für diese Auswahl.</li>' : '');
  layers.traf.clearLayers();
  for (const i of traffic.items) {
    if (!tFilter.has(i.kind)) continue;
    const cls = i.kind === 'parking' ? 'park' : i.kind === 'closure' ? 'closure' : 'warning';
    L.marker([i.lat, i.lon], { icon: icon(cls, i.kind === 'parking' ? 'P' : i.kind === 'closure' ? 'X' : i.jam ? 'S' : '!') })
      .bindPopup(`<b>${esc(i.title)}</b><br>${esc(i.sub)}${i.delay ? '<br>Verzögerung +' + esc(i.delay) + ' min' : ''}`).addTo(layers.traf);
  }
}
$('trafficList').addEventListener('click', e => {
  const b = e.target.closest('[data-show]'); if (!b) return;
  const i = traffic.items.find(x => x.id === b.dataset.show); if (!i) return;
  follow = false; showView('map'); map.setView([i.lat, i.lon], 14);
});
setInterval(() => { if (traffic.roads.length && navigator.onLine) loadTraffic(); }, 5 * MIN);

/* ---------- Lenk- und Ruhezeiten (VO 561/2006, vereinfacht) ---------- */
let dlog = load('drivelog', []);
const SLABEL = { drive: 'Fahren', break: 'Pause', work: 'Andere Arbeit', rest: 'Ruhezeit' };
document.querySelectorAll('#dStatus button').forEach(b => b.addEventListener('click', () => {
  const cur = dlog[dlog.length - 1];
  if (cur && cur.s === b.dataset.s) return;
  dlog.push({ t: Date.now(), s: b.dataset.s }); saveDrive();
}));
$('dClear').addEventListener('click', () => {
  if ($('dClear').dataset.arm) { dlog = []; saveDrive(); delete $('dClear').dataset.arm; $('dClear').textContent = 'Protokoll löschen'; }
  else { $('dClear').dataset.arm = 1; $('dClear').textContent = 'Wirklich löschen? Nochmal tippen'; setTimeout(() => { delete $('dClear').dataset.arm; $('dClear').textContent = 'Protokoll löschen'; }, 4000); }
});
function saveDrive() { dlog.sort((a, b) => a.t - b.t); save('drivelog', dlog); renderDrive(); }
function mondayOf(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.getTime(); }
function calcDrive(now = Date.now()) {
  let cont = 0, split = false, daily = 0, periodStart = null, cur = null;
  const segs = dlog.map((e, i) => ({ s: e.s, a: e.t, b: dlog[i + 1]?.t ?? now }));
  for (const g of segs) {
    const dur = g.b - g.a;
    if (g.s === 'drive') { cont += dur; daily += dur; periodStart ??= g.a; }
    else if (g.s === 'work') { periodStart ??= g.a; }
    else {
      if (dur >= 9 * H) { daily = 0; periodStart = null; cont = 0; split = false; }
      else if (dur >= 45 * MIN || (split && dur >= 30 * MIN)) { cont = 0; split = false; }
      else if (dur >= 15 * MIN) split = true;
    }
    cur = g;
  }
  const mon = mondayOf(now), lastMon = mon - 7 * 24 * H;
  const sumDrive = (from, to) => segs.filter(g => g.s === 'drive').reduce((s, g) => s + Math.max(0, Math.min(g.b, to) - Math.max(g.a, from)), 0);
  return { cont, split, daily, periodStart, cur, week: sumDrive(mon, now), prevWeek: sumDrive(lastMon, mon) };
}
function bar(label, used, limit, sub) {
  const p = Math.min(100, used / limit * 100), left = limit - used;
  const cls = p >= 100 ? 'hot' : p >= 85 ? 'mid' : '';
  return `<div class="bar ${cls}"><div class="lbl"><span>${label}</span><b>${left >= 0 ? 'noch ' + fmtDur(left) : 'überschritten ' + fmtDur(-left)}</b></div>
    <div class="trk"><div class="fill" style="width:${p}%"></div></div><div class="sub">${sub}</div></div>`;
}
function renderDrive() {
  const c = calcDrive(), now = Date.now();
  document.querySelectorAll('#dStatus button').forEach(b => b.classList.toggle('on', c.cur?.s === b.dataset.s));
  $('dNow').innerHTML = c.cur ? `Aktuell: <b>${SLABEL[c.cur.s]}</b> seit ${fmtTime(c.cur.a)} (${fmtDur(now - c.cur.a)})` : 'Tippe auf deinen aktuellen Status, um das Protokoll zu beginnen.';
  let html = '';
  html += bar('Lenkzeit bis zur Pause', c.cont, 4.5 * H, c.split ? 'Erster Pausenteil (15 min) erledigt: jetzt reichen 30 min Pause.' : 'Nach 4:30 h Fahrt: 45 min Pause (oder 15 + 30 min).');
  html += bar('Tageslenkzeit', c.daily, 9 * H, `Regulär 9 h. Zweimal pro Woche sind 10 h erlaubt (${c.daily < 10 * H ? 'bis 10 h noch ' + fmtDur(10 * H - c.daily) : '10 h überschritten'}).`);
  if (c.periodStart) {
    const reg = c.periodStart + 13 * H, red = c.periodStart + 15 * H;
    html += bar('Arbeitstag bis zur Tagesruhe', now - c.periodStart, 13 * H, `Schichtbeginn ${fmtDay(c.periodStart)} ${fmtTime(c.periodStart)} · Tagesruhe (11 h) beginnen bis <b>${fmtTime(reg)}</b> · verkürzt (9 h, max. 3× zwischen zwei Wochenruhen) bis <b>${fmtTime(red)}</b>`);
  }
  html += bar('Wochenlenkzeit', c.week, 56 * H, 'Seit Montag 0:00 Uhr, höchstens 56 h.');
  html += bar('Doppelwoche', c.week + c.prevWeek, 90 * H, `Diese und letzte Woche zusammen höchstens 90 h (letzte Woche: ${fmtDur(c.prevWeek)}).`);
  $('dBars').innerHTML = html;
  $('dLog').innerHTML = dlog.slice(-40).reverse().map(e => `<li><span class="t">${SLABEL[e.s]}</span>
    <div class="acts"><input type="datetime-local" value="${toLocalInput(e.t)}" data-edit="${e.t}" aria-label="Zeitpunkt ändern" style="flex:1;min-width:200px">
    <button data-deld="${e.t}">Löschen</button></div></li>`).join('');
}
$('dLog').addEventListener('change', e => {
  const t = +e.target.dataset.edit; if (!t) return;
  const nt = new Date(e.target.value).getTime(); if (isNaN(nt)) return;
  const ev = dlog.find(x => x.t === t); if (ev) { ev.t = nt; saveDrive(); }
});
$('dLog').addEventListener('click', e => {
  const t = +e.target.dataset?.deld; if (!t) return;
  dlog = dlog.filter(x => x.t !== t); saveDrive();
});
setInterval(() => { if ($('v-drive').classList.contains('active')) renderDrive(); }, 30e3);
// Warnung bei Lenkzeit: 15 und 0 Minuten vor Pausenpflicht
let lastDriveWarn = '';
setInterval(() => {
  const c = calcDrive(); if (c.cur?.s !== 'drive') return;
  const left = 4.5 * H - c.cont, key = left <= 0 ? '0' : left <= 15 * MIN ? '15' : '';
  if (key && key !== lastDriveWarn) { lastDriveWarn = key; beep(2); say(key === '0' ? 'Lenkzeit erreicht. Pause einlegen.' : 'In 15 Minuten ist eine Pause fällig.'); }
  if (!key) lastDriveWarn = '';
}, 60e3);

/* ---------- Tourplan ---------- */
let tour = load('tour', []);
$('tDate').value = todayStr();
$('tForm').addEventListener('submit', e => {
  e.preventDefault();
  tour.push({ id: 's' + Date.now(), date: $('tDate').value, time: $('tTime').value, city: $('tCity').value.trim(), venue: $('tVenue').value.trim(), addr: $('tAddr').value.trim(), notes: $('tNotes').value.trim() });
  ['tTime', 'tCity', 'tVenue', 'tAddr', 'tNotes'].forEach(id => $(id).value = '');
  saveTour();
});
function saveTour() { tour.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)); save('tour', tour); renderTour(); }
function renderTour() {
  const today = todayStr(); let nextMarked = false;
  $('tList').innerHTML = tour.map(s => {
    const dest = encodeURIComponent(s.addr || [s.venue, s.city].filter(Boolean).join(', '));
    const isNext = !nextMarked && s.date >= today; if (isNext) nextMarked = true;
    const past = s.date < today;
    return `<li style="${isNext ? 'border-color:var(--accent)' : past ? 'opacity:.55' : ''}">
      ${isNext ? '<span class="tag warn">Nächster Stopp</span>' : ''}<span class="t">${esc(new Date(s.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' }))}${s.time ? ' · ' + esc(s.time) : ''} · ${esc(s.city)}</span>
      <div class="m">${esc(s.venue)}${s.addr ? ' · ' + esc(s.addr) : ''}</div>
      ${s.notes ? `<div class="m" style="white-space:pre-wrap">${esc(s.notes)}</div>` : ''}
      <div class="acts">
        <a href="https://www.google.com/maps/dir/?api=1&destination=${dest}" target="_blank" rel="noopener">Google Maps</a>
        <a href="https://waze.com/ul?q=${dest}&navigate=yes" target="_blank" rel="noopener">Waze</a>
        <button data-delt="${esc(s.id)}">Löschen</button>
      </div></li>`;
  }).join('') || '<li class="m">Noch keine Stopps. Trag oben deine Tour ein.</li>';
  $('tJson').value = JSON.stringify(tour);
}
$('tList').addEventListener('click', e => { const id = e.target.dataset?.delt; if (id) { tour = tour.filter(s => s.id !== id); saveTour(); } });
$('tCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('tJson').value); $('tCopy').textContent = 'Kopiert'; } catch { $('tJson').select(); } });
$('tImport').addEventListener('click', () => {
  try { const d = JSON.parse($('tJson').value); if (Array.isArray(d)) { tour = d.filter(s => s && s.date && s.city).map(s => ({ id: s.id || 's' + Math.random().toString(36).slice(2), date: String(s.date), time: String(s.time || ''), city: String(s.city), venue: String(s.venue || ''), addr: String(s.addr || ''), notes: String(s.notes || '') })); saveTour(); $('tImport').textContent = 'Übernommen'; } }
  catch { $('tImport').textContent = 'Ungültiger Text'; }
});

/* ---------- Start ---------- */
renderCams(); renderReports(); renderTraffic(); renderTour(); renderDrive();
if (traffic.roads.length && Date.now() - traffic.t > 5 * MIN) loadTraffic();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Für Tests: window.__nl erlaubt das Einspeisen einer Position
window.__nl = { map, onPos, state: () => ({ me, cams, restr, reports, traffic }), setCams: c => { cams = c; renderCams(); }, setRestr: r => { restr = r; renderRestrictions(); } };
}
