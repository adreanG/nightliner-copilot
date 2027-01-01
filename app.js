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
const SET_IDS = { sCam: true, sMob: true, sPol: true, sHeight: true, sTraffic: true, sVoice: true, sBeep: true, sBusH: '4.00', sBusW: '19', sTtl: '4', sFont: '19', sStyle: 'light', s3d: true, sBusL: '19', sAvoidSmall: true, sTolls: true, sFerry: false, sVmax: '100', sSpeedWarn: true, sLimit: true, sBusExempt: true, sSec: true, sOnlyRoute: true, sAutoDrive: true, sSkull: true, sLocalNames: true, sWorks: true, sCurves: true, sHills: true, sPark: true, sParkSay: false, sDuck: true, sAudioOut: 'duck', sNeural: true, sVol: '0.8', sPulse: true, sBuddy: true, sMeal: true, sVoiceStyle: 'soft', sVehicle: 'bus', sTourAuto: true, sFood: true, sMail: '', sWeekRest: '24', sMailAuto: true, sBldH: '1.5' };
const set = Object.assign({}, SET_IDS, load('settings', {}));
if (set.sFun === false && !load('settings', {}).sVoiceStyle) set.sVoiceStyle = 'plain';   // alte Einstellung übernehmen
if (!set.audioOutV2) { set.audioOutV2 = true; set.sAudioOut = 'duck'; }   // KI-Stimme läuft wie Musik: Musik nur leiser drehen
set.neural = set.neural || {};
for (const id in SET_IDS) {
  const el = $(id);
  if (el.type === 'checkbox') el.checked = !!set[id]; else el.value = set[id];
  el.addEventListener('change', () => {
    set[id] = el.type === 'checkbox' ? el.checked : el.value;
    save('settings', set);
    if (id === 'sBusH' || id === 'sBusW' || id === 'sOnlyRoute' || id === 'sVehicle') { renderRestrictions(); renderCams(); }
    if (id === 'sVehicle' || id === 'sFood') vehicleUi();
    if (id === 'sFont') applyFont();
    if (id === 'sLimit' || id === 'sVmax') speedUpdate();
    if (id === 'sStyle') map.setStyle(STYLES[set.sStyle] || STYLES.light);
    if (id === 's3d') map.easeTo({ pitch: set.s3d ? 50 : 0 });
    if (id === 'sBldH') ensureLayers();
  });
}
function applyFont() { document.documentElement.style.setProperty('--fs', (set.sFont || '19') + 'px'); try { map.resize(); } catch {} }
const isCar = () => set.sVehicle === 'car';   // PKW-Modus: keine Bus-Grenzen
const busH = () => isCar() ? 1.6 : parseFloat(String(set.sBusH).replace(',', '.')) || 4;
const busW = () => isCar() ? 2 : parseFloat(String(set.sBusW).replace(',', '.')) || 19;
const busL = () => isCar() ? 4.8 : parseFloat(String(set.sBusL).replace(',', '.')) || 19;

/* ---------- Tabs ---------- */
function showView(v) {
  document.querySelectorAll('.view').forEach(s => s.classList.toggle('active', s.id === 'v-' + v));
  document.querySelectorAll('#tabs button').forEach(b => b.classList.toggle('on', b.dataset.v === v));
  document.body.classList.toggle('off-map', v !== 'map');
  if (v === 'map') { setTimeout(() => map.resize(), 50); if (document.body.classList.contains('navigating')) showUi(); }
  if (v === 'drive') renderDrive();
  if (v === 'traffic') renderTraffic();
}
document.querySelectorAll('#tabs button').forEach(b => b.addEventListener('click', () => showView(b.dataset.v)));

/* ---------- Karte (MapLibre + OpenFreeMap, mit 3D-Gebäuden) ---------- */
const STYLES = { light: 'https://tiles.openfreemap.org/styles/liberty', dark: 'https://tiles.openfreemap.org/styles/dark' };
const startPos = load('lastPos', { lat: 51.16, lon: 10.45 });
const map = new maplibregl.Map({
  container: 'map', style: STYLES[set.sStyle] || STYLES.light,
  center: [startPos.lon, startPos.lat], zoom: startPos.z ? startPos.z - 1 : 5,
  pitch: set.s3d ? 50 : 0, maxPitch: 70,
  attributionControl: { compact: true, customAttribution: 'Autobahn GmbH · Valhalla' }
});
// Marker-Gruppe: viele HTML-Marker gemeinsam setzen und entfernen
function group() {
  const ms = [];
  return {
    clear() { ms.splice(0).forEach(m => m.remove()); },
    add(lat, lon, cls, txt, popup) {
      const el = document.createElement('div'); el.className = 'mk ' + cls; el.textContent = txt;
      const m = new maplibregl.Marker({ element: el }).setLngLat([lon, lat]);
      if (popup) m.setPopup(new maplibregl.Popup({ offset: 18, maxWidth: '280px' }).setHTML(popup));
      m.addTo(map); ms.push(m); return m;
    }
  };
}
const layers = { cam: group(), restr: group(), rep: group(), traf: group(), work: group(), park: group() };
const meEl = document.createElement('div'); meEl.className = 'me bus';
// Eigene Position: kleiner schwarzer Reisebus von oben, Front zeigt in Fahrtrichtung
meEl.innerHTML = '<svg viewBox="0 0 24 56" width="30" height="70" aria-hidden="true"><rect x="2" y="2" width="20" height="52" rx="5" fill="#111" stroke="#fff" stroke-width="2"/><rect x="4.5" y="4.5" width="15" height="7" rx="2.5" fill="#7fb2e6"/><rect x="5" y="15" width="14" height="31" rx="2" fill="#262626" stroke="#4a4a4a" stroke-width=".8"/><rect x="6" y="20" width="12" height="20" rx="1.5" fill="#fff"/><text x="12" y="34.5" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="9.5" fill="#e3001b" transform="rotate(180 12 30)">69</text><rect x="0" y="7" width="3" height="4" rx="1" fill="#111" stroke="#fff" stroke-width="1"/><rect x="21" y="7" width="3" height="4" rx="1" fill="#111" stroke="#fff" stroke-width="1"/><rect x="5" y="50" width="4" height="2.4" rx="1" fill="#e3001b"/><rect x="15" y="50" width="4" height="2.4" rx="1" fill="#e3001b"/><rect x="5.5" y="2.8" width="3" height="1.6" rx=".8" fill="#ffe680"/><rect x="15.5" y="2.8" width="3" height="1.6" rx=".8" fill="#ffe680"/></svg>';
const meMarker = new maplibregl.Marker({ element: meEl, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([startPos.lon, startPos.lat]);
let meShown = false;
// Linien (Engstellen, Route) als GeoJSON – nach jedem Kartenstil-Wechsel neu anlegen
const lineData = { restr: { type: 'FeatureCollection', features: [] }, route: { type: 'FeatureCollection', features: [] }, alts: { type: 'FeatureCollection', features: [] } };
function setLines(id, coordsList) {
  lineData[id] = { type: 'FeatureCollection', features: coordsList.map(c => ({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: c } })) };
  map.getSource(id)?.setData(lineData[id]);
  if (id === 'route') { routeFracSet = -1; setRouteProgress(0); }
  if (id === 'route') setTimeout(() => { hz = null; renderCams(); renderRestrictions(); if (nav) loadCountries(nav); else layers.work.clear(); }, 0);   // neue Route: Blitzer/Engstellen neu zuordnen
}
/* Route: gefahrene Strecke grau, Rest neonrot */
let routeFrac = 0, routeFracSet = -1;
function routeGrad(f, casing) {
  const g = casing ? '#6b6f78' : '#a7acb5', r = casing ? '#5c0012' : '#ff1f4b';
  f = Math.max(0, Math.min(1, f));
  if (f <= 0.0001) return ['interpolate', ['linear'], ['line-progress'], 0, r, 1, r];
  if (f >= 0.9999) return ['interpolate', ['linear'], ['line-progress'], 0, g, 1, g];
  return ['step', ['line-progress'], g, f, r];
}
function setRouteProgress(f) {
  routeFrac = f;
  if (Math.abs(f - routeFracSet) < 0.0005 || !map.getLayer('route')) return;
  routeFracSet = f;
  try { map.setPaintProperty('route', 'line-gradient', routeGrad(f, false)); map.setPaintProperty('route-casing', 'line-gradient', routeGrad(f, true)); } catch {}
}
/* Straßen heller */
function brightRoads() {
  // Farben nach Straßenart: Autobahn blau, Bundesstraße dunkelgelb, Landstraße braun, Stadtstraßen grün
  const dark = set.sStyle === 'dark';
  const C = dark
    ? { mw: '#3d7bff', b: '#c99a00', l: '#9a6a3a', s: '#3f9a52', cmw: '#173b80', cb: '#5e4700', cl: '#4a321b', cs: '#1d4a27' }
    : { mw: '#2f6fff', b: '#d9a400', l: '#a0683a', s: '#5bbd6b', cmw: '#173f9a', cb: '#8a6900', cl: '#6b4423', cs: '#3a8a48' };
  const byClass = cas => ['match', ['get', 'class'], 'motorway', cas ? C.cmw : C.mw, ['trunk', 'primary'], cas ? C.cb : C.b, ['secondary', 'tertiary'], cas ? C.cl : C.l, cas ? C.cs : C.s];
  for (const l of map.getStyle().layers) {
    if (l.type !== 'line' || l['source-layer'] !== 'transportation' || /rail|transit|ferry|path|pier|aerialway|bridge_rail|tunnel_rail/.test(l.id)) continue;
    const cas = /casing|outline/.test(l.id);
    try { map.setPaintProperty(l.id, 'line-color', byClass(cas)); if (!cas) map.setPaintProperty(l.id, 'line-opacity', 1); } catch {}
  }
}
function ensureLayers() {
  const dark = set.sStyle === 'dark';
  if (!map.getLayer('b3d') && !map.getStyle().layers.some(l => l.type === 'fill-extrusion') && map.getSource('openmaptiles')) {
    map.addLayer({ id: 'b3d', type: 'fill-extrusion', source: 'openmaptiles', 'source-layer': 'building', minzoom: 14,
      paint: { 'fill-extrusion-color': dark ? '#2c3655' : '#d8d2c6', 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': 0.85 } });
  }
  // besondere (hohe) Gebäude farbig hervorheben
  const f = parseFloat(set.sBldH) || 1.5;           // Gebäude höher darstellen
  for (const l of map.getStyle().layers) if (l.type === 'fill-extrusion') {
    map.setPaintProperty(l.id, 'fill-extrusion-color', ['case', ['>=', ['coalesce', ['get', 'render_height'], 0], 40], dark ? '#e0a63a' : '#f0b44c', ['>=', ['coalesce', ['get', 'render_height'], 0], 20], dark ? '#4a5a8a' : '#c9d6ea', dark ? '#2c3655' : '#ddd6ca']);
    map.setPaintProperty(l.id, 'fill-extrusion-height', ['*', f, ['coalesce', ['get', 'render_height'], 8]]);
    map.setPaintProperty(l.id, 'fill-extrusion-base', ['*', f, ['coalesce', ['get', 'render_min_height'], 0]]);
    map.setPaintProperty(l.id, 'fill-extrusion-vertical-gradient', true);
    try { map.setLayerZoomRange(l.id, 13, 24); } catch {}
  }
  applyLight();
  for (const id of ['restr', 'route', 'alts']) if (!map.getSource(id)) map.addSource(id, { type: 'geojson', data: lineData[id], lineMetrics: id === 'route' });
  brightRoads();
  if (!map.getLayer('alts')) map.addLayer({ id: 'alts', type: 'line', source: 'alts', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#7d8597', 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 4, 16, 12], 'line-opacity': .85 } });
  if (!map.getLayer('route-casing')) {
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#5c0012', 'line-gradient': routeGrad(routeFrac, true), 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 6, 16, 18] } });
    if (!map.getSource('bus3d')) map.addSource('bus3d', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'route', type: 'line', source: 'route', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ff1f4b', 'line-gradient': routeGrad(routeFrac, false), 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 3.5, 16, 12] } });
    map.addLayer({ id: 'restr', type: 'line', source: 'restr', layout: { 'line-cap': 'round' }, paint: { 'line-color': '#ff4757', 'line-width': 3, 'line-opacity': .35 } });
  }
}
map.on('style.load', ensureLayers);
map.on('style.load', () => { if (!map.getLayer('bus3d')) { try { map.addLayer({ id: 'bus3d', type: 'fill-extrusion', source: 'bus3d', paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-base': ['get', 'b'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': false } }); } catch {} } bus3d(); });

/* ---------- Reisebus in 3D (mit 69 auf dem Dach) ---------- */
let busHd = 0;
const SEG = { a: [0, 1, 1, 1], b: [1, .5, 1, 1], c: [1, 0, 1, .5], d: [0, 0, 1, 0], e: [0, 0, 0, .5], f: [0, .5, 0, 1], g: [0, .5, 1, .5] };
const DIG = { 6: 'afgedc', 9: 'abcdfg' };
function bus3d() {
  const src = map.getSource('bus3d'); if (!src) return;
  const on = me && set.s3d && map.getPitch() > 15;
  meEl.classList.toggle('hide3d', !!on);
  if (!on) { src.setData({ type: 'FeatureCollection', features: [] }); return; }
  if (me.heading != null && (me.speed || 0) > 1) busHd = me.heading;
  // Maßstab: echter Bus 19 × 2,55 × 4 m, auf dem Bildschirm etwa 70 Pixel lang
  const mpp = 156543.03 * Math.cos(me.lat * Math.PI / 180) / Math.pow(2, map.getZoom());
  const car = isCar(), k = Math.max(1, (car ? 46 : 88) * mpp / (car ? 4.6 : 19)), L = (car ? 4.6 : 19) * k, W = (car ? 1.85 : 2.55) * k, H = (car ? 1.45 : 3.9) * k;
  const h = busHd * Math.PI / 180, sn = Math.sin(h), cs = Math.cos(h), mLat = 111320, mLon = 111320 * Math.cos(me.lat * Math.PI / 180);
  const P = (f, r) => [me.lon + (f * sn + r * cs) / mLon, me.lat + (f * cs - r * sn) / mLat];   // f = vorwärts, r = rechts (Meter)
  const box = (f0, f1, r0, r1, b, ht, c) => ({ type: 'Feature', properties: { b, h: ht, c }, geometry: { type: 'Polygon', coordinates: [[P(f0, r0), P(f1, r0), P(f1, r1), P(f0, r1), P(f0, r0)]] } });
  const F = [], hl = L / 2, hw = W / 2;
  if (car) {   // PKW: Karosserie, Kabine, Lichter
    F.push(box(-hl, hl, -hw, hw, 0.25 * k, 0.8 * k, '#c8102e'));
    F.push(box(-hl * 0.55, hl * 0.35, -hw * 0.85, hw * 0.85, 0.8 * k, H, '#2a3f5f'));
    F.push(box(hl - 0.1 * k, hl + 0.02 * k, -hw, -hw + 0.4 * k, 0.45 * k, 0.7 * k, '#ffe680')); F.push(box(hl - 0.1 * k, hl + 0.02 * k, hw - 0.4 * k, hw, 0.45 * k, 0.7 * k, '#ffe680'));
    F.push(box(-hl - 0.02 * k, -hl + 0.1 * k, -hw, -hw + 0.4 * k, 0.45 * k, 0.7 * k, '#ff2030')); F.push(box(-hl - 0.02 * k, -hl + 0.1 * k, hw - 0.4 * k, hw, 0.45 * k, 0.7 * k, '#ff2030'));
    src.setData({ type: 'FeatureCollection', features: F }); return;
  }
  F.push(box(-hl, hl - 1.6 * k, -hw, hw, 0.35 * k, H, '#111'));                  // Aufbau schwarz
  F.push(box(hl - 1.6 * k, hl, -hw, hw, 0.35 * k, H * 0.93, '#2a5f9e'));         // Frontscheibe
  F.push(box(-hl, -hl + 0.25 * k, -hw, -hw + 0.6 * k, 0.8 * k, 1.4 * k, '#e3001b'));  // Rücklichter
  F.push(box(-hl, -hl + 0.25 * k, hw - 0.6 * k, hw, 0.8 * k, 1.4 * k, '#e3001b'));
  F.push(box(hl - 0.2 * k, hl + 0.02 * k, -hw, -hw + 0.5 * k, 0.6 * k, 1.0 * k, '#ffe680')); // Scheinwerfer
  F.push(box(hl - 0.2 * k, hl + 0.02 * k, hw - 0.5 * k, hw, 0.6 * k, 1.0 * k, '#ffe680'));
  for (const f of [-hl + 2.2 * k, -hl + 3.6 * k, hl - 4.2 * k]) { F.push(box(f - 0.55 * k, f + 0.55 * k, -hw - 0.05 * k, -hw + 0.3 * k, 0, 1.0 * k, '#222')); F.push(box(f - 0.55 * k, f + 0.55 * k, hw - 0.3 * k, hw + 0.05 * k, 0, 1.0 * k, '#222')); }   // Räder
  // Dach: weißes Feld mit roter 69 (von hinten lesbar)
  const rb = H, rt = H + 0.06 * k;
  F.push(box(-3.4 * k, 3.4 * k, -hw + 0.08 * k, hw - 0.08 * k, rb, rt, '#ffffff'));
  const dw = 0.62 * k, dh = 3.8 * k, th = 0.26 * k;
  [['6', -0.55 * k], ['9', 0.55 * k]].forEach(([d, cx]) => {
    for (const sg of DIG[d]) {
      const [u0, v0, u1, v1] = SEG[sg];
      const x0 = cx - dw / 2 + u0 * dw, x1 = cx - dw / 2 + u1 * dw, y0 = -dh / 2 + v0 * dh, y1 = -dh / 2 + v1 * dh;
      F.push(box(Math.min(y0, y1) - th / 2, Math.max(y0, y1) + th / 2, Math.min(x0, x1) - th / 2, Math.max(x0, x1) + th / 2, rt, rt + 0.05 * k, '#e3001b'));
    }
  });
  src.setData({ type: 'FeatureCollection', features: F });
}
map.on('zoomend', bus3d); map.on('pitchend', bus3d);
let follow = true;
map.on('dragstart', () => { follow = false; editTouched = true; });
map.on('error', e => { if (!navigator.onLine) info('Offline: Karte nicht verfügbar, Warnungen laufen weiter.'); });
$('centerBtn').addEventListener('click', () => { follow = true; if (me) followMe(true); viewBtn(); });
function viewBtn() { const b = $('overBtn'); if (b) b.textContent = follow ? 'Gesamtstrecke' : 'Zurück zu GPS'; }
setInterval(viewBtn, 1000);
function followMe(force) {
  if (!me || !(follow || force)) return;
  const o = { center: [me.lon, me.lat], duration: 800 };
  if (nav && set.s3d) {
    if (me.speed > 2 && me.heading != null) o.bearing = me.heading;
    o.pitch = 60; o.zoom = me.speed > 22 ? 14.5 : me.speed > 13 ? 15.5 : 16.5;
    if (nav.md != null && nav.md < 400) o.zoom = Math.max(o.zoom, 17);   // Abbiegen naht: näher heranzoomen
    const C = map.getContainer();
    o.padding = landscape()   // quer: Schild links, Bus rechts davon im unteren Drittel
      ? { top: Math.round(C.clientHeight * 0.35), bottom: 0, left: Math.round(($('navBanner').offsetWidth || 0) + 16), right: 0 }
      : { top: Math.round(C.clientHeight * 0.45), bottom: 0, left: 0, right: 0 };
  } else if (!nav) { o.padding = { top: 0, bottom: 0, left: 0, right: 0 };
  }
  if (!nav && (force || map.getZoom() < 11)) o.zoom = 14.5;
  map.easeTo(o);
}
function landscape() { return innerWidth > innerHeight && innerHeight < 600; }
addEventListener('resize', () => { if (nav && follow) setTimeout(() => followMe(true), 300); });
function viewTest() {
  const b = map.getBounds(), dl = (b.getNorth() - b.getSouth()) * .2, dn = (b.getEast() - b.getWest()) * .2;
  return (lat, lon) => lat > b.getSouth() - dl && lat < b.getNorth() + dl && lon > b.getWest() - dn && lon < b.getEast() + dn;
}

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
  if (!set.sBeep || !audio || voiceMode === 'text') return;
  for (let i = 0; i < n; i++) {
    const soft = set.sVoiceStyle !== 'fun' && set.sVoiceStyle !== 'plain';   // sanft: weicher Glockenton statt Rechteck-Piepen
    const o = audio.createOscillator(), g = audio.createGain(), t0 = audio.currentTime + i * (soft ? 0.32 : 0.28);
    o.frequency.value = soft ? (i % 2 ? 988 : 784) : (i % 2 ? 1320 : 880); o.type = soft ? 'sine' : 'square';
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(soft ? 0.3 : 0.25, t0 + (soft ? 0.03 : 0.02)); g.gain.exponentialRampToValueAtTime(0.0001, t0 + (soft ? 0.3 : 0.22));
    const vg = audio.createGain(); vg.gain.value = parseFloat(set.sVol) || 0.8;
    duck(1500);
    o.connect(g).connect(vg).connect(audio.destination); o.start(t0); o.stop(t0 + 0.25);
  }
}
/* Musik (Bluetooth/CarPlay) nur leiser drehen statt anhalten – Safari Audio-Session */
let duckT = null;
function duck(ms) {
  // Ausgabe: 'music' = wie Musik (Bluetooth/Auto-Lautsprecher), 'duck' = Musik leiser drehen, 'auto' = iPhone entscheidet
  const as = navigator.audioSession; if (!as || set.sAudioOut === 'auto') return;
  try {
    const want = set.sAudioOut === 'duck' ? 'transient' : 'playback';
    if (as.type !== want) as.type = want;
    clearTimeout(duckT);
    duckT = setTimeout(() => { if (!speechSynthesis.speaking) try { as.type = 'auto'; } catch {} else duck(800); }, ms);
  } catch {}
}
function say(text, interrupt = true, kind = null) { speakSegs([{ t: text, l: 'de-DE' }], interrupt, kind); }

/* ---------- Ansage-Modus (ganze Sätze / nur Ton / nur Anzeige) und Stimmen-Mix ---------- */
let voiceMode = load('voiceMode', 'full');
const VMODES = { full: { icon: '🔊', label: 'Ansage: ganze Sätze mit Straßennamen' }, tone: { icon: '🔔', label: 'Ansage: nur Warnton' }, text: { icon: '💬', label: 'Ansage: stumm, nur Anzeige auf dem Display' } };
const URGENT = new Set(['cam', 'height', 'curve', 'work', 'pol', 'traffic']);
function daypart(h = new Date().getHours()) { return h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 22 ? 'evening' : 'night'; }
// Tageszeit bestimmt Tempo, Tonhöhe, Englisch-Anteil und wie oft ein Spruch kommt
const MOOD = { morning: { rate: 1.08, pitch: 1.15, en: .3, quip: .35 }, day: { rate: 1.05, pitch: 1.05, en: .4, quip: .3 }, evening: { rate: 1.1, pitch: 1.2, en: .5, quip: .45 }, night: { rate: .95, pitch: .9, en: .15, quip: .15 } };
const START = {
  morning: { de: ['Guten Morgen, Chef! Kaffee schon an Bord?', 'Moin! Die Band schläft noch, wir rollen schon.'], en: ['Good morning, captain! Let\u2019s roll.', 'Rise and shine, driver!'] },
  day: { de: ['Auf geht\u2019s, die Bühne wartet.', 'Alles klar, ab auf die Piste.'], en: ['Alright, let\u2019s hit the road.', 'Here we go!'] },
  evening: { de: ['Showtime naht, ab zur Halle!', 'Die Fans warten schon.'], en: ['Showtime is calling!', 'Let\u2019s rock and roll.'] },
  night: { de: ['Nachtschicht. Ich bleib wach mit dir.', 'Schön ruhig, hinten wird geschlafen.'], en: ['Night shift. Easy does it.'] }
};
const QUIPS = {
  man: { de: ['Läuft bei uns.', 'Schön sachte mit den neunzehn Metern.', 'Das schaukeln wir.'], en: ['Nice and easy.', 'You got this.', 'Smooth.'] },
  cam: { de: ['Fuß vom Gas, Rockstar!', 'Lächeln ist heute nicht nötig.', 'Kein Foto heute, bitte.'], en: ['Easy, tiger!', 'No photos today, please.'] },
  curve: { de: ['Schön rund fahren, hinten wird geschlafen.', 'Festhalten, Kurvenalarm.'], en: ['Hold on to your hats.', 'Steady now.'] },
  work: { de: ['Gemütlich durch, da wird gearbeitet.', 'Langsam, die Jungs schuften.'], en: ['Slow and steady.'] },
  height: { de: ['Kopf einziehen ist beim Bus leider keine Option.'], en: ['Mind the roof!'] },
  arrive: { de: ['Angekommen! Zeit für den Load-in.', 'Ziel erreicht. Rock on!'], en: ['We made it! Rock on.', 'Welcome to the venue!'] }
};
// Kumpel-Ton: lockerer Einstieg vor der eigentlichen Warnung (rotierend)
const BUDDY = {
  cam: ['Achtung, dein Führerschein ist in Gefahr!', 'Fuß vom Gas, da vorne wird geblitzt!', 'Pass auf, gleich gibt’s ein Foto, wenn du nicht bremst!', 'Ey, langsam, da steht ein Blitzer!'],
  pol: ['Pass auf, da vorne ist gleich die Polizei!', 'Achtung, die Jungs in Blau stehen da vorne. Schön brav fahren!', 'Gurt dran, Papiere griffbereit, da vorne ist Polizei!'],
  traffic: ['Oh oh, da vorne wird’s zäh.', 'Mach dich auf was gefasst, da vorne staut’s.'],
  height: ['Achtung, das wird zu niedrig für dich!', 'Stopp mal, da passt dein Dach nicht drunter!'],
  knapp: ['Pass auf, das wird oben ganz schön knapp!', 'Kopf einziehen, die Brücke wird eng!'],
  work: ['Pass auf, da vorne wird gebaut.', 'Achtung, Baustelle! Schön gemütlich.'],
  curve: ['Festhalten, da kommt ’ne Kurve!', 'Pass auf, die Kurve hat’s in sich.', 'Schön langsam, hinten schlafen die Leute!'],
  tight: ['Die nächste Kreuzung wird für dich ganz schön eng!', 'Achtung, da wird’s gleich richtig eng für neunzehn Meter!', 'Puh, da musst du gleich rangieren können!'],
  sec: ['Pass auf, gleich wird dein Schnitt gemessen!', 'Achtung, jetzt zählt der Durchschnitt!'],
  hillUp: ['Pass auf, da kommt ein Berg!', 'Achtung, gleich geht’s bergauf!', 'Jetzt wird’s steil, Kumpel!'],
  hillDown: ['Achtung, gleich geht’s steil bergab!', 'Pass auf, jetzt kommt ein Gefälle!']
};
function buddy(kind) { return set.sBuddy && set.sVoiceStyle !== 'plain' && BUDDY[kind] ? rot(BUDDY[kind]) + ' ' : ''; }
const rotIdx = new Map();
const rot = arr => { const i = rotIdx.get(arr) || 0; rotIdx.set(arr, i + 1); return arr[i % arr.length]; };
function quipFor(kind) {
  if (set.sVoiceStyle === 'plain' || !kind) return null;
  if (set.sBuddy && BUDDY[kind]) return null;   // Kumpel-Spruch steht schon vorne
  const dp = daypart(), mood = MOOD[dp], src = kind === 'start' ? START[dp] : QUIPS[kind];
  const chance = set.sVoiceStyle === 'fun' ? mood.quip : mood.quip * 0.6;       // sanft: seltener
  if (!src || (kind !== 'start' && kind !== 'arrive' && Math.random() > chance)) return null;
  const en = Math.random() < mood.en && src.en?.length;
  return { t: rot(en ? src.en : src.de), l: en ? 'en-GB' : 'de-DE', quip: true };
}
const FUNNY = /Jester|Superstar|Good News|Bubbles|Boing|Wobble|Trinoids|Grandma|Grandpa|Rocko/i;
const voicesFor = l => (window.speechSynthesis?.getVoices?.() || []).filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(l.slice(0, 2).toLowerCase()));
let voiceTurn = 0, lastTone = 0;
function speakSegs(segs, interrupt = true, kind = null) {
  if (voiceMode === 'text') return;
  if (voiceMode === 'tone') { if (!URGENT.has(kind) && Date.now() - lastTone > 1500) { lastTone = Date.now(); beep(1); } return; }
  if (!set.sVoice || !('speechSynthesis' in window)) return;
  try {
    if (interrupt) speechSynthesis.cancel();
    const style = set.sVoiceStyle, fun = style === 'fun', mood = MOOD[daypart()], urgent = URGENT.has(kind), turn = voiceTurn++;
    const q = quipFor(kind), all = q ? [...segs, q] : segs;
    if (neuralOn()) { neuralSpeak(all, interrupt, style, urgent); return; }
    for (const sg of all) {
      if (!/[\p{L}\d]/u.test(sg.t)) continue;
      const u = new SpeechSynthesisUtterance(sg.t); u.lang = sg.l;
      let v = null;
      const picked = pickedVoice(sg.l);
      if (picked && !fun && !(ACCENT[style] && /^de/.test(sg.l))) {
        // selbst gewählte Stimme: unverfälscht (Tonhöhe/Tempo verstellen klingt auf dem iPhone künstlich)
        v = picked; u.lang = picked.lang.replace('_', '-'); u.rate = 1; u.pitch = 1;
      } else if (fun) {
        const vs = voicesFor(sg.l), funny = vs.filter(x => FUNNY.test(x.name)), normal = vs.filter(x => !FUNNY.test(x.name));
        if (sg.quip && funny.length && Math.random() < .4) v = funny[turn % funny.length];     // Sprüche ab und zu mit Spaßstimme
        else if (normal.length) v = normal[turn % normal.length];                              // Ansagen: Stimmen im Wechsel
        u.rate = Math.min(1.4, mood.rate + (urgent ? .05 : 0) + (sg.quip ? .03 : 0));
        u.pitch = Math.max(.5, Math.min(2, mood.pitch + (urgent ? .15 : 0) + (sg.quip ? .1 : 0) + (Math.random() - .5) * .08));
      } else if (ACCENT[style] && /^de/.test(sg.l)) {
        // Akzent: deutscher Text, gesprochen von einer britischen/französischen/... Stimme
        const A = ACCENT[style];
        u.text = numWordsDe(sg.t); u.lang = A.lang;
        v = accentVoice(A);
        u.rate = 0.95; u.pitch = 1;
        const pa = pickedVoice(A.lang); if (pa) v = pa;
      } else if (style === 'soft' || ACCENT[style]) {
        // sanft: immer dieselbe angenehme Stimme, etwas langsamer, weich und freundlich
        v = softVoice(sg.l);
        const night = daypart() === 'night';
        u.rate = night ? 0.94 : 1;
        u.pitch = 1;
        u.volume = night ? 0.85 : 0.95;
      } else { v = voicesFor(sg.l).find(x => x.lang.replace('_', '-') === sg.l) || voicesFor(sg.l)[0] || null; u.rate = 1.05; }
      if (v) u.voice = v;
      u.volume = Math.min(u.volume ?? 1, parseFloat(set.sVol) || 0.8);
      duck(2500); u.onend = () => duck(600);
      speechSynthesis.speak(u);
    }
  } catch {}
}
/* ---------- KI-Stimme auf dem Gerät: klingt natürlich und läuft wie Musik (Bluetooth/CarPlay) ---------- */
let ttsMod = null, nGen = 0, nChain = Promise.resolve(), nSrc = null;
const readyIds = new Set();
const tts = async () => ttsMod ??= await import('./tts/tts.js');
const neuralOn = () => set.sNeural && audio && audio.state !== 'closed' && [...readyIds].length > 0;
function neuralFor(l2) { const id = set.neural[l2]; return id && readyIds.has(id) ? id : null; }
function sysSpeak(sg) {
  return new Promise(ok => {
    try {
      const u = new SpeechSynthesisUtterance(sg.t); u.lang = sg.l; const v = pickedVoice(sg.l) || softVoice(sg.l); if (v) u.voice = v;
      u.volume = parseFloat(set.sVol) || 0.8; u.onend = u.onerror = () => ok(); speechSynthesis.speak(u);
      setTimeout(ok, 1500 + sg.t.length * 120);
    } catch { ok(); }
  });
}
function playBuf(buf) {
  return new Promise(ok => {
    try {
      audio.resume?.();
      duck(buf.duration * 1000 + 900);
      const src = audio.createBufferSource(), g = audio.createGain();
      g.gain.value = parseFloat(set.sVol) || 0.8;
      src.buffer = buf; src.connect(g).connect(audio.destination);
      src.onended = () => { if (nSrc === src) nSrc = null; ok(); };
      nSrc = src; src.start();
      setTimeout(ok, buf.duration * 1000 + 3000);
    } catch { ok(); }
  });
}
function neuralSpeak(segs, interrupt, style, urgent) {
  if (interrupt) { nGen++; try { nSrc?.stop(); } catch {} nSrc = null; try { speechSynthesis.cancel(); } catch {} nChain = Promise.resolve(); }
  const gen = nGen, rate = daypart() === 'night' ? 0.94 : urgent ? 1.05 : 1;
  const jobs = segs.filter(sg => /[\p{L}\d]/u.test(sg.t)).map(sg => {
    let l = sg.l.slice(0, 2), t = sg.t;
    // Akzent: deutscher Text mit britischer KI-Stimme gesprochen
    if ((style === 'brit' || style === 'us') && l === 'de' && neuralFor('en')) { l = 'en'; t = numWordsDe(t); }
    const id = neuralFor(l);
    if (!id) return { sys: sg };
    return { p: tts().then(T => T.synth(id, t, rate)).then(b => b.arrayBuffer()).then(ab => audio.decodeAudioData(ab)) };
  });
  nChain = nChain.then(async () => {
    for (const j of jobs) {
      if (gen !== nGen) return;
      if (j.sys) { await sysSpeak(j.sys); continue; }
      let buf = null; try { buf = await j.p; } catch {}
      if (gen !== nGen) return;
      if (buf) await playBuf(buf);
    }
  }).catch(() => {});
}
// Beim Start: geladene KI-Stimmen vorbereiten
async function warmNeural() {
  try {
    const T = await tts();
    for (const id of Object.values(set.neural)) if (id && !readyIds.has(id) && await T.isDownloaded(id)) { await T.prepare(id); readyIds.add(id); }
  } catch {}
  renderNeural();
}
const NLANG = [['de', 'Deutsch', 'Hallo! In dreihundert Metern rechts abbiegen. Pass auf, da vorne ist gleich die Polizei!'], ['en', 'Englisch', 'Hello! In three hundred metres, turn right. Watch out, the police are just ahead!'], ['tr', 'Türkisch', 'Merhaba! Üç yüz metre sonra sağa dönün. Dikkat, ileride polis var!']];
async function renderNeural() {
  const box = $('neuralPick'); if (!box) return;
  let T; try { T = await tts(); } catch { box.textContent = 'KI-Stimme wird von diesem Gerät nicht unterstützt.'; return; }
  box.innerHTML = '';
  for (const [l, label, sample] of NLANG) {
    const row = document.createElement('div'); row.className = 'vp-row';
    const cur = set.neural[l] || '';
    row.innerHTML = `<label>${label}</label>`;
    const sel = document.createElement('select');
    sel.innerHTML = '<option value="">Aus (iPhone-Stimme)</option>' + T.VOICES[l].map(v => `<option value="${v.id}">${esc(v.name)} · ${v.mb} MB</option>`).join('');
    sel.value = cur;
    const btn = document.createElement('button'), st = document.createElement('small'); st.className = 'nv-st';
    const line = document.createElement('div'); line.className = 'vp-line'; line.append(sel, btn); row.append(line, st); box.append(row);
    const upd = async () => {
      const id = sel.value;
      if (!id) { btn.hidden = true; st.textContent = ''; return; }
      btn.hidden = false;
      if (readyIds.has(id)) { btn.textContent = '▶ Anhören'; st.textContent = '✓ Geladen – Ansagen kommen jetzt mit dieser Stimme, auch über Bluetooth.'; }
      else if (await T.isDownloaded(id)) { btn.textContent = '▶ Anhören'; st.textContent = 'Geladen.'; }
      else { btn.textContent = '⬇ Laden'; st.textContent = 'Einmal laden, am besten im WLAN. Danach auch offline.'; }
    };
    sel.addEventListener('change', () => { set.neural[l] = sel.value; save('settings', set); upd(); });
    btn.addEventListener('click', async () => {
      const id = sel.value; if (!id) return;
      try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {}
      if (!readyIds.has(id)) {
        btn.disabled = true;
        try {
          await T.prepare(id, (got, tot) => { st.textContent = `Lade … ${Math.round(got / 1048576)} MB` + (tot ? ` von ${Math.round(tot / 1048576)} MB` : ''); });
          readyIds.add(id); set.neural[l] = id; save('settings', set);
        } catch (e) { st.textContent = 'Laden hat nicht geklappt: ' + (e.message || e) + '. Bitte Internet prüfen und nochmal tippen.'; btn.disabled = false; return; }
        btn.disabled = false; await upd();
      }
      st.textContent = 'Spreche …';
      neuralSpeak([{ t: sample, l: l === 'de' ? 'de-DE' : l === 'en' ? 'en-GB' : 'tr-TR' }], true, 'soft', false);
      setTimeout(upd, 4000);
    });
    upd();
  }
}
setTimeout(warmNeural, 1500);
// Ton freischalten beim ersten Antippen (iPhone erlaubt Ton erst nach einer Berührung)
for (const ev of ['pointerdown', 'touchend', 'click']) document.addEventListener(ev, () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); if (audio.state !== 'running') audio.resume(); } catch {} }, { passive: true });
// Angenehmste installierte Stimme: Premium/Erweitert bevorzugt, warme Stimmen vor Spaß- und Roboterstimmen
const SOFT_NAMES = /Anna|Helena|Petra|Marlene|Vicki|Katja|Sandy|Shelley|Serena|Kate|Stephanie|Martha|Samantha|Karen|Moira|Tessa|Ava|Zoe|Allison|Susan/i;
const HARSH = /Grandpa|Grandma|Rocko|Eddy|Reed|Fred|Ralph|Albert|Zarvox|Trinoids|Bahh|Bells|Boing|Bubbles|Cellos|Wobble|Jester|Superstar|Good News|Bad News|Organ|Whisper/i;
const softCache = {};
// Akzent-Stimmen: bevorzugt natürliche Premium-/Erweitert-Stimmen
const ACCENT = {
  brit: { lang: 'en-GB', names: /Serena|Kate|Daniel|Stephanie|Jamie|Oliver|Arthur|Martha|Malcolm/i },
  us: { lang: 'en-US', names: /Ava|Zoe|Allison|Samantha|Evan|Nathan|Tom|Susan|Noelle/i },
  fr: { lang: 'fr-FR', names: /Audrey|Aurélie|Amélie|Thomas|Marie/i },
  it: { lang: 'it-IT', names: /Alice|Federica|Luca|Paola/i },
  tr: { lang: 'tr-TR', names: /Yelda|Cem/i },
};
function accentVoice(A) {
  const vs = voicesFor(A.lang); if (!vs.length) return null;
  const score = v => (/Premium|Erweitert|Enhanced|Neural|Natural/i.test(v.name) ? 4 : 0) + (A.names.test(v.name) ? 2 : 0) + (v.lang.replace('_', '-') === A.lang ? 1 : 0) - (HARSH.test(v.name) ? 6 : 0);
  return [...vs].sort((a, b) => score(b) - score(a))[0];
}
// Zahlen als deutsche Wörter (damit die fremde Stimme sie mit Akzent auf Deutsch sagt)
function numDe(n) {
  const E = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
  const Z = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
  const u100 = x => x < 20 ? E[x] : (x % 10 ? E[x % 10] + 'und' : '') + Z[Math.floor(x / 10)];
  const u1000 = x => (x >= 100 ? E[Math.floor(x / 100)] + 'hundert' : '') + (x % 100 ? u100(x % 100) : '');
  if (n === 0) return 'null';
  if (n >= 1e6) return String(n);
  const t = Math.floor(n / 1000), r = n % 1000;
  let w = (t ? (t === 1 ? 'ein' : u1000(t)) + 'tausend' : '') + (r ? u1000(r) : '');
  return w.endsWith('ein') ? w + 's' : w;
}
function numWordsDe(t) {
  return t.replace(/(\d)\s*km\/h/g, '$1 Kilometer pro Stunde').replace(/(\d)\s*km\b/g, '$1 Kilometer').replace(/(\d)\s*m\b/g, '$1 Meter').replace(/(\d)\s*min\b/g, '$1 Minuten')
          .replace(/\b1 (Stunde|Minute)\b/g, 'eine $1')
          .replace(/(\d+),(\d+)/g, (_, a, b) => numDe(+a) + ' Komma ' + (b[0] === '0' ? [...b].map(d => numDe(+d)).join(' ') : numDe(+b)))
          .replace(/\d+/g, d => numDe(+d));
}
/* ---------- Stimmen-Auswahl je Sprache ---------- */
const PICK_LANGS = [['de', 'Deutsch', 'Hallo! In dreihundert Metern rechts abbiegen. Danach der Straße zwei Kilometer folgen.'],
  ['en', 'Englisch', 'Hello! In three hundred metres, turn right. Then keep straight for two kilometres.'],
  ['tr', 'Türkisch', 'Merhaba! Üç yüz metre sonra sağa dönün. Ardından iki kilometre düz devam edin.']];
set.voices = set.voices || {};
const voiceQ = v => /Premium/i.test(v.name) ? 3 : /Erweitert|Enhanced|Neural|Natural/i.test(v.name) ? 2 : HARSH.test(v.name) || FUNNY.test(v.name) ? -1 : 0;
function pickedVoice(l) {
  const n = set.voices[l.slice(0, 2)]; if (!n) return null;
  return (speechSynthesis.getVoices() || []).find(v => v.name + '|' + v.lang === n) || null;
}
function fillVoicePicker() {
  const box = $('voicePick'); if (!box || !('speechSynthesis' in window)) return;
  const all = speechSynthesis.getVoices() || [];
  box.innerHTML = '';
  for (const [l, label, sample] of PICK_LANGS) {
    const vs = all.filter(v => v.lang.replace('_', '-').toLowerCase().startsWith(l)).sort((a, b) => voiceQ(b) - voiceQ(a) || a.name.localeCompare(b.name));
    const row = document.createElement('div'); row.className = 'vp-row';
    const nat = vs.filter(v => voiceQ(v) >= 2).length;
    row.innerHTML = `<label>${label} <small>${vs.length ? vs.length + ' Stimmen' + (nat ? ', ' + nat + ' natürlich ⭐' : ', keine natürliche') : 'keine Stimme installiert'}</small></label>`;
    const sel = document.createElement('select');
    sel.innerHTML = `<option value="">Automatisch</option>` + vs.map(v => `<option value="${esc(v.name + '|' + v.lang)}">${voiceQ(v) >= 2 ? '⭐ ' : ''}${esc(v.name)} (${esc(v.lang)})</option>`).join('');
    sel.value = set.voices[l] || '';
    sel.addEventListener('change', () => { set.voices[l] = sel.value; save('settings', set); play(); });
    const btn = document.createElement('button'); btn.textContent = '▶ Anhören';
    const play = () => {
      const v = vs.find(x => x.name + '|' + x.lang === sel.value) || vs.sort((a, b) => voiceQ(b) - voiceQ(a))[0];
      speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(sample);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = l; u.rate = 1; u.pitch = 1; speechSynthesis.speak(u);
    };
    btn.addEventListener('click', play);
    const line = document.createElement('div'); line.className = 'vp-line'; line.append(sel, btn); row.append(line);
    box.append(row);
  }
}
if ('speechSynthesis' in window) { speechSynthesis.addEventListener?.('voiceschanged', fillVoicePicker); setTimeout(fillVoicePicker, 500); setTimeout(fillVoicePicker, 3000); }
function softVoice(l) {
  const vs = voicesFor(l); if (!vs.length) return null;
  if (softCache[l] && vs.includes(softCache[l])) return softCache[l];
  const score = v => (/Premium|Erweitert|Enhanced|Neural/i.test(v.name) ? 4 : 0) + (SOFT_NAMES.test(v.name) ? 2 : 0) + (v.lang.replace('_', '-') === l ? 1 : 0) - (HARSH.test(v.name) ? 6 : 0);
  return (softCache[l] = [...vs].sort((a, b) => score(b) - score(a))[0]);
}
$('voiceTest').addEventListener('click', () => { try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch {} beep(2); speakSegs([{ t: 'Hallo! So klinge ich jetzt. In 300 Metern rechts abbiegen.', l: 'de-DE' }], true, null); });
function setVoiceMode(m) {
  voiceMode = m; save('voiceMode', m);
  const b = $('voiceBtn'); if (b) { b.textContent = VMODES[m].icon; b.setAttribute('aria-label', VMODES[m].label); }
  info(VMODES[m].label); setTimeout(() => { if (Object.values(VMODES).some(x => x.label === $('mapInfo').textContent)) info(''); }, 3000);
}
// Kartenlicht nach Tageszeit: morgens von Osten warm, mittags hell, abends orange, nachts bläulich
function applyLight() {
  const L = { morning: { position: [1.4, 90, 65], color: '#ffe6c7', intensity: .5 }, day: { position: [1.3, 200, 35], color: '#ffffff', intensity: .45 }, evening: { position: [1.4, 270, 70], color: '#ffd2ad', intensity: .45 }, night: { position: [1.2, 210, 45], color: '#a9bcff', intensity: .35 } }[daypart()];
  try { map.setLight({ anchor: 'map', ...L }); } catch {}
}
setInterval(applyLight, 10 * MIN);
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
  $('speed').textContent = '– km/h'; hideAlert(); info(''); sec = null; odoLast = null; $('secBox').hidden = true; road = null; trail.length = 0; speedUpdate();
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
  meMarker.setLngLat([me.lon, me.lat]); if (!meShown) { meMarker.addTo(map); meShown = true; }
  if (me.heading != null) { meMarker.setRotation(me.heading); meEl.classList.add('dir'); }
  bus3d();
  if (nav) navUpdate();
  followMe();
  speedUpdate();
  sectionUpdate();
  autoDrive(me.t);
  save('lastPos', { lat: me.lat, lon: me.lon, z: 14 });
  if (!lastOsmFetch || dist(lastOsmFetch, me) > 12000) fetchOsm(me);
  checkWarnings();
}
// Nebensächliche Hinweise blendet die ruhige Navi-Ansicht aus (erscheinen nach Tippen)
const MINOR_INFO = /Engstellen|feste Blitzer im Umkreis|Lade Blitzer|Blitzer-Server|Lenkzeit automatisch|^Ansage:|gespeichert\.$/;
function info(t) { const el = $('mapInfo'); el.textContent = t; el.classList.toggle('minor', MINOR_INFO.test(t)); }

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
    if (map.getZoom() < 9) return;
    const c = map.getCenter(), pos = { lat: c.lat, lon: c.lng };
    if (watchId !== null && me) return;            // während der Fahrt lädt das GPS
    if (lastOsmFetch && dist(lastOsmFetch, pos) < 12000) return;
    fetchOsm(pos);
  }, 800);
});
function renderCams() {
  layers.cam.clear();
  const h = routeOnly() ? hazards() : null;
  if (map.getZoom() < (h ? 8 : 11.5)) return;      // weit herausgezoomt: keine Einzelpunkte
  const inV = viewTest(); let n = 0;
  if (h) {                                         // Navigation: nur Blitzer auf der Route
    for (const { c } of h.cams) if (inV(c.lat, c.lon) && ++n <= 400) layers.cam.add(c.lat, c.lon, 'cam', c.maxspeed || 'B', `<b>Fester Blitzer auf deiner Route</b>${c.maxspeed ? '<br>Limit ' + esc(c.maxspeed) : ''}`);
    for (const { s } of h.secs) if (inV(s.a.lat, s.a.lon)) layers.cam.add(s.a.lat, s.a.lon, 'sec', s.max || 'Ø', `<b>Abschnittskontrolle auf deiner Route</b><br>${s.max ? 'Tempo ' + s.max + ' km/h<br>' : ''}Länge ${esc(fmtDist(s.len))}`);
    return;
  }
  for (const c of cams) {
    if (!inV(c.lat, c.lon)) continue;
    layers.cam.add(c.lat, c.lon, 'cam', c.maxspeed || 'B', `<b>Fester Blitzer</b>${c.maxspeed ? '<br>Limit ' + esc(c.maxspeed) : ''}`);
    if (++n >= 400) break;
  }
  for (const s of sections) if (inV(s.a.lat, s.a.lon)) layers.cam.add(s.a.lat, s.a.lon, 'sec', s.max || 'Ø', `<b>Abschnittskontrolle</b><br>${s.max ? 'Tempo ' + s.max + ' km/h<br>' : ''}Länge ${esc(fmtDist(s.len))}`);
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
  layers.restr.clear();
  const list = routeOnly() ? hazards().restr.map(x => x.r) : restrictive();   // Navigation: nur Engstellen auf der Route
  setLines('restr', list.map(r => r.pts.map(p => [p.lon, p.lat])));
  for (const r of list) {
    const label = r.h && r.h < busH() + 0.05 ? r.h.toFixed(2).replace('.', ',') + 'm' : r.w + 't';
    const mid = r.pts[Math.floor(r.pts.length / 2)];
    layers.restr.add(mid.lat, mid.lon, 'height', label, `<b>${r.h && r.h < busH() + 0.05 ? 'Durchfahrtshöhe ' + esc(label) : 'Gewichtsgrenze ' + esc(label)}</b>${r.name ? '<br>' + esc(r.name) : ''}<br>Dein Bus: ${busH().toFixed(2).replace('.', ',')} m / ${busW()} t`);
  }
  if (isCar()) return;   // PKW: keine Höhenschilder
  // Alle anderen Durchfahrtshöhen (Brücken, Unterführungen) als kleines Schild, knappe in Orange
  const shown = new Set(list);
  const hs = (routeOnly() ? hazards().heights.map(x => ({ r: x.r, p: x.pt })) : restr.filter(r => r.h).map(r => ({ r, p: r.pts[Math.floor(r.pts.length / 2)] })))
    .filter(x => !shown.has(x.r) && x.r.h >= busH() + 0.05);
  const ref = me || { lat: map.getCenter().lat, lon: map.getCenter().lng };
  hs.sort((a, b) => dist(ref, a.p) - dist(ref, b.p));
  for (const { r, p } of hs.slice(0, 250)) {
    const tight = r.h < busH() + 0.3, v = r.h.toFixed(r.h * 10 % 1 ? 2 : 1).replace('.', ',');
    layers.restr.add(p.lat, p.lon, 'hsign' + (tight ? ' tight' : ''), v, `<b>Durchfahrtshöhe ${esc(v)} m</b>${r.name ? '<br>' + esc(r.name) : ''}<br>Dein Bus: ${busH().toFixed(2).replace('.', ',')} m · Luft: ${Math.round((r.h - busH()) * 100)} cm`);
  }
}

/* ---------- Nur auf der Route: Blitzer, Abschnittskontrollen, Engstellen ---------- */
// Während der Navigation zählen nur Punkte, die direkt auf der berechneten Route liegen.
// Engstellen in Querstraßen (die die Route nur kreuzen) werden ignoriert.
let hz = null;
const routeOnly = () => !!(nav && set.sOnlyRoute);
function routeIndex(n) {
  if (n._grid) return n._grid;
  const G = 0.004, grid = new Map();
  for (let k = 0; k < n.pts.length - 1; k++) {
    const a = n.pts[k], b = n.pts[k + 1];
    for (let i = Math.floor(Math.min(a.lat, b.lat) / G); i <= Math.floor(Math.max(a.lat, b.lat) / G); i++)
      for (let j = Math.floor(Math.min(a.lon, b.lon) / G); j <= Math.floor(Math.max(a.lon, b.lon) / G); j++) {
        const key = i + ',' + j; if (!grid.has(key)) grid.set(key, []); grid.get(key).push(k);
      }
  }
  return (n._grid = { G, grid });
}
// Punkt auf die Route legen: { d: Abstand in m, along: Meter ab Routenstart, brg: Richtung der Route } oder null
function onRoute(n, p, maxD) {
  const { G, grid } = routeIndex(n), i = Math.floor(p.lat / G), j = Math.floor(p.lon / G);
  const kx = Math.cos(rad(p.lat)) * 111320, ky = 110540, seen = new Set();
  let best = null;
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const k of grid.get((i + di) + ',' + (j + dj)) || []) {
    if (seen.has(k)) continue; seen.add(k);
    const a = n.pts[k], b = n.pts[k + 1];
    const ax = (a.lon - p.lon) * kx, ay = (a.lat - p.lat) * ky, dx = (b.lon - a.lon) * kx, dy = (b.lat - a.lat) * ky, L2 = dx * dx + dy * dy;
    if (!L2) continue;
    const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)), d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d <= maxD && (!best || d < best.d)) best = { d, along: n.cum[k] + t * Math.sqrt(L2), brg: (deg(Math.atan2(dx, dy)) + 360) % 360 };
  }
  return best;
}
function hazards() {
  if (!nav) return null;
  if (hz && hz.nav === nav && hz.nc === cams.length && hz.nr === restr.length && hz.ns === sections.length && hz.h === busH() && hz.w === busW()) return hz;
  const out = { nav, nc: cams.length, nr: restr.length, ns: sections.length, h: busH(), w: busW(), cams: [], secs: [], restr: [], heights: [] };
  for (const c of cams) { const o = onRoute(nav, c, 35); if (o) out.cams.push({ c, along: o.along }); }
  for (const s of sections) { const o = onRoute(nav, s.a, 40); if (o && angDiff(o.brg, s.dir) < 60) out.secs.push({ s, along: o.along }); }
  const bad = new Set(restrictive());
  for (const r of restr) {
    if (!bad.has(r) && !r.h) continue;             // nur Engstellen und Durchfahrtshöhen
    let first = null;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i], b = r.pts[i + 1]; if (dist(a, b) < 2) continue;
      const m = { lat: (a.lat + b.lat) / 2, lon: (a.lon + b.lon) / 2 }, o = onRoute(nav, m, 15);
      if (!o) continue;
      const ad = angDiff(bearing(a, b), o.brg);
      if (ad > 35 && ad < 145) continue;           // kreuzt die Route nur: Querstraße
      if (!first || o.along < first.along) first = { along: o.along, pt: m };
    }
    if (!first) continue;
    if (bad.has(r)) out.restr.push({ r, ...first });
    if (r.h) out.heights.push({ r, ...first });
  }
  return (hz = out);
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
  layers.rep.clear();
  for (const r of reports) {
    const d = REP[r.type];
    layers.rep.add(r.lat, r.lon, r.type, d.short, `<b>${esc(d.label)}</b><br>gemeldet ${fmtDay(r.t)} ${fmtTime(r.t)}<br><button data-del="${esc(r.id)}">Löschen</button>`);
  }
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-del]'); if (!b) return;
  reports = reports.filter(r => r.id !== b.dataset.del); renderReports();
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
  // Navigation und auf der Route: nur was vor dir auf der Route liegt, Abstand entlang der Strecke
  if (routeOnly() && me && nav.off === 0) {
    const h = hazards(), ahead = x => x.along > nav.along - 15;
    if (set.sCam) for (const x of h.cams) if (ahead(x)) { const c = x.c; list.push({ id: c.id, lat: c.lat, lon: c.lon, rd: x.along - nav.along, kind: 'cam', text: 'Blitzer' + (c.maxspeed ? ' · ' + c.maxspeed : ''), speech: 'Achtung Blitzer' + (c.maxspeed ? ', Tempo ' + c.maxspeed : '') }); }
    if (set.sSec && !sec) for (const x of h.secs) if (ahead(x)) { const s = x.s; list.push({ id: s.id, lat: s.a.lat, lon: s.a.lon, rd: x.along - nav.along, kind: 'cam', text: secLabel(s) + ' · Ø', speech: 'Achtung Abschnittskontrolle' + (s.max ? ', Tempo ' + s.max : '') + ', Länge ' + spokenLen(s.len) + '.' }); }
    if (set.sHeight) for (const x of h.heights) if (ahead(x) && x.r.h >= busH() + 0.05 && x.r.h < busH() + 0.3) {   // passt, aber knapp
      const val = x.r.h.toFixed(2).replace('.', ',') + ' m';
      list.push({ id: x.r.id + ':knapp', lat: x.pt.lat, lon: x.pt.lon, rd: x.along - nav.along, kind: 'height', far: true, text: 'Knapp: Durchfahrt ' + val, speech: 'Knappe Durchfahrtshöhe ' + val.replace(',', ' Komma ') + ', langsam fahren' });
    }
    if (set.sHeight) for (const x of h.restr) if (ahead(x)) { const r = x.r, isH = r.h && r.h < busH() + 0.05, val = isH ? r.h.toFixed(2).replace('.', ',') + ' m' : r.w + ' t';
      list.push({ id: r.id, lat: x.pt.lat, lon: x.pt.lon, rd: x.along - nav.along, kind: 'height', far: true, text: (isH ? 'Durchfahrt nur ' : 'Gewicht max. ') + val, speech: isH ? 'Achtung, Durchfahrtshöhe ' + val.replace(',', ' Komma ') : 'Achtung, Gewichtsgrenze ' + val }); }
    for (const r of liveReports()) {
      const d = REP[r.type]; if (!d.alert || !set[d.set]) continue;
      const o = onRoute(nav, r, 60); if (!o || o.along < nav.along - 15) continue;
      list.push({ id: r.id, lat: r.lat, lon: r.lon, rd: o.along - nav.along, kind: d.alert, text: d.label, speech: d.say });
    }
    if (set.sWorks) for (const w of nav.works || []) if (w.along > nav.along - 15) list.push({ ...w, rd: w.along - nav.along, kind: 'work', far: true });
    if (set.sCurves) for (const c of nav.curves || []) if (c.start > nav.along - 10) {
      const lr = c.dir > 0 ? 'Rechtskurve' : 'Linkskurve', adj = c.sharp ? 'Scharfe ' : 'Gefährliche ';
      list.push({ id: c.id, lat: c.lat, lon: c.lon, rd: c.start - nav.along, kind: 'curve', text: '⚠ ' + adj + lr, speech: 'Achtung, ' + adj.toLowerCase() + lr });
    }
    if (set.sTraffic) for (const t of traffic.items) if (t.kind === 'warning' && t.jam || t.kind === 'closure')
      list.push({ id: t.id, lat: t.lat, lon: t.lon, kind: 'traffic', far: true, text: t.kind === 'closure' ? 'Sperrung voraus' : 'Stau voraus', speech: t.kind === 'closure' ? 'Sperrung voraus' : 'Stau voraus' });
    return list;
  }
  // ohne Navigation (oder neben der Route): nur auf der Straße direkt vor dir
  if (set.sCam && me) for (const c of cams) if (Math.abs(c.lat - me.lat) < 0.03 && Math.abs(c.lon - me.lon) < 0.05) list.push({ id: c.id, lat: c.lat, lon: c.lon, kind: 'cam', text: 'Blitzer' + (c.maxspeed ? ' · ' + c.maxspeed : ''), speech: 'Achtung Blitzer' + (c.maxspeed ? ', Tempo ' + c.maxspeed : '') });
  if (set.sSec && me && !sec && me.heading != null) for (const s of sections) {
    if (Math.abs(s.a.lat - me.lat) > 0.03 || Math.abs(s.a.lon - me.lon) > 0.05) continue;
    if (angDiff(me.heading, s.dir) > 60) continue;
    list.push({ id: s.id, lat: s.a.lat, lon: s.a.lon, kind: 'cam', text: secLabel(s) + ' · Ø', speech: 'Achtung Abschnittskontrolle' + (s.max ? ', Tempo ' + s.max : '') + ', Länge ' + spokenLen(s.len) + '.' });
  }
  for (const r of liveReports()) {
    const d = REP[r.type]; if (!d.alert || !set[d.set]) continue;
    list.push({ id: r.id, lat: r.lat, lon: r.lon, kind: d.alert, text: d.label, speech: d.say });
  }
  if (set.sHeight && me) for (const r of restrictive()) {
    let best = null, bd = Infinity, bi = 0;
    r.pts.forEach((p, i) => { const d = dist(me, p); if (d < bd) { bd = d; best = p; bi = i; } });
    if (!best) continue;
    const q = r.pts[bi + 1] || r.pts[bi - 1], rb = q ? bearing(best, q) : null;   // Richtung der gesperrten Straße
    const isH = r.h && r.h < busH() + 0.05, val = isH ? r.h.toFixed(2).replace('.', ',') + ' m' : r.w + ' t';
    list.push({ id: r.id, lat: best.lat, lon: best.lon, rb, kind: 'height', far: true, text: (isH ? 'Durchfahrt nur ' : 'Gewicht max. ') + val, speech: isH ? 'Achtung, Durchfahrtshöhe ' + val.replace(',', ' Komma ') : 'Achtung, Gewichtsgrenze ' + val });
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
    const d = c.rd ?? dist(me, c);
    const range = c.kind === 'hill' ? Math.max(400, Math.min(1200, v * 40)) : c.kind === 'work' ? Math.max(1500, Math.min(3000, v * 80)) : c.kind === 'curve' ? Math.max(250, Math.min(600, v * 20)) : c.kind === 'traffic' ? Math.max(2000, v * 120) : c.kind === 'height' ? Math.max(500, Math.min(2500, v * 45)) : Math.max(300, Math.min(1500, v * 30));
    if (d > range) continue;
    if (c.rd == null) {
      const ang = moving ? angDiff(me.heading, bearing(me, c)) : 0;
      const ahead = moving ? ang < 50 : d < 250;
      if (!ahead) continue;
      // nur auf meiner Straße: nicht seitlich daneben und keine Querstraßen
      if (set.sOnlyRoute && moving && c.kind !== 'traffic') {
        if (d * Math.sin(rad(ang)) > (c.kind === 'height' ? 30 : 60)) continue;
        if (c.rb != null) { const ad = angDiff(me.heading, c.rb); if (ad > 35 && ad < 145) continue; }
      }
    }
    if (!best || d < best.d) best = { ...c, d, range };
  }
  if (!best) { hideAlert(); return; }
  showAlert(best);
  const last = warned.get(best.id);
  if (!last || Date.now() - last > 10 * MIN) {
    warned.set(best.id, Date.now());
    beep(best.kind === 'height' || best.kind === 'curve' ? 3 : 2);
    const isSec = best.id.startsWith('sec');
    let msg = isSec ? best.speech.replace('Achtung Abschnittskontrolle', 'Achtung, in ' + spokenDist(best.d) + ' Abschnittskontrolle') : best.speech + ' in ' + spokenDist(best.d);
    if (best.kind === 'hill') msg = best.speech.replace('{d}', spokenDist(best.d));
    const bk = isSec ? 'sec' : best.kind === 'hill' ? (best.up ? 'hillUp' : 'hillDown') : best.id.endsWith(':knapp') ? 'knapp' : best.kind;
    const intro = buddy(bk) || (best.kind === 'cam' ? 'Achtung, dein Führerschein ist in Gefahr! ' : '');
    if (intro) { msg = msg.replace(/^Achtung,? /, ''); msg = intro + msg.charAt(0).toUpperCase() + msg.slice(1); }
    if (best.after) msg += best.after;
    say(msg, true, best.kind);
    if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  }
  // Blitzer: bei 100 m nochmal ein deutliches Signal
  if (best.kind === 'cam' && best.d <= 100 && !(Date.now() - (warned.get(best.id + ':100') || 0) < 10 * MIN)) {
    warned.set(best.id + ':100', Date.now());
    beep(4); if (navigator.vibrate) navigator.vibrate([300, 100, 300, 100, 300]);
  }
}
function showAlert(a) {
  document.body.classList.add('has-alert');
  const el = $('alert'); el.hidden = false; el.className = a.kind;
  el.innerHTML = `<span>${esc(a.text)}</span><span class="d">${esc(fmtDist(a.d))}</span>`;
  active = a;
  // Blitzer: roter Totenkopf, der beim Näherkommen immer größer wird
  const sk = $('skull');
  if (a.kind === 'cam' && set.sSkull) {
    const f = Math.max(0, Math.min(1, 1 - a.d / (a.range || 1000)));
    sk.style.setProperty('--sz', Math.round(46 + f * 100) + 'px');
    sk.classList.toggle('near', a.d <= 100); sk.hidden = false;
  } else sk.hidden = true;
  // pulsierendes Licht am Bildschirmrand: je näher, desto schneller
  const pl = $('pulse');
  if (a.kind === 'cam' && set.sPulse) {
    const f = Math.max(0, Math.min(1, 1 - a.d / (a.range || 1000)));
    pl.style.setProperty('--pd', (1.6 - f * 1.25).toFixed(2) + 's'); pl.hidden = false;
  } else pl.hidden = true;
}
function hideAlert() {
  document.body.classList.remove('has-alert'); $('alert').hidden = true; $('skull').hidden = true; $('pulse').hidden = true; active = null; }
setInterval(() => renderReports(), 5 * MIN);



/* ---------- Tempo: aktuelle Geschwindigkeit + erlaubtes Limit ---------- */
// Limit der aktuellen Straße per Map-Matching (Valhalla trace_attributes) aus den letzten GPS-Punkten
const trail = [];             // letzte Positionen, mind. 15 m auseinander
let road = null;              // { limit, cls, name, t }
let hereCC = null;            // Land, in dem du gerade fährst (z. B. 'FR')
let limitBusy = false, lastLimitReq = 0, lastSpeedBeep = 0;
const vmax = () => isCar() ? 999 : parseFloat(set.sVmax) || 100;
async function fetchLimit() {
  if (limitBusy || trail.length < 2) return;
  limitBusy = true; lastLimitReq = Date.now();
  const body = { shape: trail.slice(-8).map(p => ({ lat: p.lat, lon: p.lon })), costing: isCar() ? 'auto' : 'truck', shape_match: 'map_snap',
    filters: { attributes: ['edge.speed_limit', 'edge.road_class', 'edge.names', 'matched.edge_index', 'matched.type', 'admin.country_code', 'node.admin_index'], action: 'include' } };
  try {
    const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 10000);
    const r = await fetch('https://valhalla1.openstreetmap.de/trace_attributes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    const mp = (j.matched_points || []).filter(m => m.type === 'matched' && m.edge_index != null).pop();
    const e = mp ? j.edges[mp.edge_index] : (j.edges || []).pop();
    if (e) {
      hereCC = (j.admins || [])[e.end_node?.admin_index]?.country_code || hereCC;
      const sl = e.speed_limit;
      road = { limit: typeof sl === 'number' && sl > 0 && sl < 200 ? sl : null, unlimited: sl === 'unlimited' || sl === 255, cls: e.road_class || '', name: (e.names || [])[0] || '', t: Date.now() };
    }
  } catch { /* nächster Versuch */ }
  limitBusy = false;
  speedUpdate();
}
function speedUpdate() {
  const kmh = me ? Math.round((me.speed || 0) * 3.6) : null;
  $('curVal').textContent = kmh == null ? '–' : kmh;
  $('speedBox').hidden = watchId === null;
  if (!me) return;
  // Trail pflegen und regelmäßig neues Limit holen
  const last = trail[trail.length - 1];
  if (!last || dist(last, me) > 15) { trail.push({ lat: me.lat, lon: me.lon }); if (trail.length > 12) trail.shift(); }
  if (set.sLimit && me.speed > 1 && Date.now() - lastLimitReq > 8000) fetchLimit();
  // erlaubtes Tempo = Straßenlimit, gedeckelt durch Bus-Höchstgeschwindigkeit
  let lim = null, note = '', posted = null, kind = 'num', busL = null;
  // Navigation: Limit direkt aus der Route (sofort, ohne Verzögerung); sonst per Map-Matching
  const e = nav && nav.off === 0 ? edgeAtIdx(nav, nav.idx) : null;
  const src = e && (e.lim || e.unl || e.sig || e.cls === 'motorway') ? { limit: e.lim, unlimited: e.unl, cls: e.cls, sig: e.sig, busLim: e.busLim } : road && Date.now() - road.t < 60000 ? road : null;
  if (src) {
    const cc = nav ? ccAt(nav.idx) : hereCC, fast = src.cls === 'motorway' || src.cls === 'trunk';
    // Schild an der Straße
    if (src.limit) posted = src.limit;
    else if (src.unlimited || src.cls === 'motorway') { kind = 'none'; }
    if (src.sig) kind = posted ? 'sig' : 'signone';
    // Bus: Autobahn/Kraftfahrstraße max. Einstellung (Standard 100), außerorts in DE/AT 80
    busL = vmax();
    if (!isCar() && (cc === 'DE' || cc === 'AT') && !fast) busL = Math.min(busL, 80);
    if (!isCar() && src.busLim) busL = Math.min(busL, src.busLim);
    lim = posted ? Math.min(posted, busL) : busL;
    if (kind === 'none') note = isCar() ? (cc === 'DE' ? 'Kein Limit · Richtgeschw. 130' : '') : (cc === 'DE' ? 'Kein Limit · Richtgeschw. 130 · ' : '') + 'Bus ' + busL;
    else if (kind === 'sig' || kind === 'signone') note = 'Elektronische Anzeige beachten!';
    else if (posted && posted > busL) note = 'Straße ' + posted + ' · Bus ' + busL;
  }
  // Leiste oben wie die Wegweiser: Autobahn blau/weiß, Bundes-/Landstraße gelb/schwarz
  const rc = src?.cls || '';
  document.body.classList.toggle('road-mw', rc === 'motorway');
  document.body.classList.toggle('road-land', ['trunk', 'primary', 'secondary', 'tertiary'].includes(rc));
  const show = set.sLimit && lim != null;
  $('limitSign').hidden = !show;
  const ls = $('limitSign'); ls.classList.toggle('none', show && kind === 'none'); ls.classList.toggle('sig', show && (kind === 'sig' || kind === 'signone'));
  $('limitVal').textContent = !show ? '' : kind === 'none' ? '' : kind === 'signone' ? '?' : posted;
  const showBus = show && !isCar() && (kind !== 'num' || (posted && busL < posted));
  $('busSign').hidden = !showBus; $('busVal').textContent = showBus ? busL : '';
  $('limitNote').textContent = show ? note : '';
  const over = show && kmh != null && kmh > lim + 4;
  // zu schnell: ab 1 km/h doppelt so groß, ab 5 km/h groß in der Mitte (60 % des Bildschirms), rot leuchtend
  const dv = show && kmh != null ? Math.round(kmh) - lim : -99, cs = $('curSpeed');
  cs.classList.toggle('over', dv >= 1);
  cs.classList.toggle('x2', dv >= 1 && dv < 5);
  cs.classList.toggle('big', dv >= 5);
  document.body.classList.toggle('speed-big', dv >= 5);
  cs.dataset.lim = show ? 'erlaubt ' + lim : '';
  if (over && set.sSpeedWarn && Date.now() - lastSpeedBeep > 30000) { lastSpeedBeep = Date.now(); beep(1); if (navigator.vibrate) navigator.vibrate(150); }
}


/* ---------- Abschnittskontrollen (Durchschnittsgeschwindigkeit) ---------- */
let sections = [], sec = null, odo = 0, odoLast = null;
fetch('sections.json').then(r => r.json()).then(d => {
  sections = d.s.map(([id, alat, alon, blat, blon, max, len]) => ({ id: 'sec' + id, a: { lat: alat, lon: alon }, b: { lat: blat, lon: blon }, max, len, dir: bearing({ lat: alat, lon: alon }, { lat: blat, lon: blon }) }));
  renderCams();
}).catch(() => {});
const spokenLen = m => spokenDist(m).replace('Kilometern', 'Kilometer').replace('Metern', 'Meter');
const secLabel = s => 'Abschnittskontrolle' + (s.max ? ' · ' + s.max : '');
// erlaubter Schnitt für den Bus: Abschnitts-Tempo, höchstens Bus-Höchsttempo
const secMax = s => Math.min(s.max || 999, vmax()) === 999 ? null : Math.min(s.max || 999, vmax());
let secEndMk = null;
function sectionUpdate() {
  if (!me) return;
  // Wegstrecke mitzählen (nur plausible Sprünge)
  if (odoLast) { const d = dist(odoLast, me); if (d < 500 && (me.acc || 0) < 60) odo += d; }
  odoLast = { lat: me.lat, lon: me.lon };
  const box = $('secBox'), now = me.t || Date.now();
  if (sec) {
    const s = sec.s, mx = secMax(s), done = odo - sec.d0, el = (now - sec.t0) / 1000;
    const rest = Math.max(0, Math.min(dist(me, s.b), s.len - done + 50));
    const avg = el > 5 ? Math.round(done / el * 3.6) : Math.round((me.speed || 0) * 3.6);
    sec.minRest = Math.min(sec.minRest, rest);
    // Empfehlung: so schnell darfst du auf dem Rest höchstens fahren, damit der Schnitt passt
    let tip = null;
    if (mx && rest > 150) { const left = (done + rest) / (mx / 3.6) - el; tip = left > 0 ? Math.min(mx + 30, Math.floor(rest / left * 3.6)) : 0; }
    const over = mx && avg > mx + 2;
    box.hidden = false; box.classList.toggle('over', !!over); box.classList.toggle('ok', !over && el > 30);
    box.innerHTML = `<b>Abschnittskontrolle${s.max ? ' · ' + s.max : ''}</b>` +
      `<span>Dein Ø <b>${avg}</b> km/h${mx ? ' · erlaubt ' + mx : ''}</span>` +
      `<span>noch ${esc(fmtDist(rest))} bis Ende</span>` +
      (tip != null && tip < mx + 30 ? `<span class="sec-tip">${tip <= 0 ? 'Langsam fahren!' : tip < mx ? 'Ab jetzt max. ' + tip + ' km/h' : 'Bis ' + tip + ' km/h noch im Schnitt'}</span>` : '');
    if (over && now - (sec.warned || 0) > 45000) {
      sec.warned = now; beep(2);
      say(`Achtung, dein Durchschnitt ist ${avg}, erlaubt sind ${mx}.` + (tip > 0 && tip < mx ? ` Fahr ab jetzt höchstens ${tip}.` : ' Bitte langsamer.'), false, 'cam');
    }
    if (!sec.saidEnd && rest < 600 && rest > 120 && s.len > 1500) { sec.saidEnd = true; say(`Ende der Abschnittskontrolle in ${spokenDist(Math.round(rest / 100) * 100)}. Dein Durchschnitt: ${avg}.`, false); }
    if (rest < 80 || rest > sec.minRest + 400 || done > s.len * 1.6 + 500) {
      const ok = !mx || avg <= mx + 2;
      beep(1);
      say(`Ende der Abschnittskontrolle. Dein Durchschnitt war ${avg}` + (mx ? `, erlaubt ${mx}. ` + (ok ? 'Alles gut!' : 'Das war zu schnell.') : '.'), false);
      info(`Abschnittskontrolle beendet · Ø ${avg} km/h` + (mx ? (ok ? ' ✓' : ' – zu schnell') : ''));
      setTimeout(() => { if ($('mapInfo').textContent.startsWith('Abschnittskontrolle beendet')) info(''); }, 15000);
      sec = null; box.hidden = true; secEndMk?.remove(); secEndMk = null;
    }
    return;
  }
  box.hidden = true;
  if (!set.sSec || me.heading == null || (me.speed || 0) < 3) return;
  for (const s of sections) {
    if (Math.abs(s.a.lat - me.lat) > 0.002 || Math.abs(s.a.lon - me.lon) > 0.003) continue;
    if (dist(me, s.a) < 70 && angDiff(me.heading, s.dir) < 70) {
      sec = { s, t0: now, d0: odo, minRest: Infinity };
      const mx = secMax(s);
      beep(1);
      say(`Anfang der Abschnittskontrolle` + (s.max ? `, Tempo ${s.max}` : '') + (mx && s.max && mx < s.max ? `, für den Bus ${mx}` : '') + `. Länge ${spokenLen(s.len)}. Ich rechne deinen Durchschnitt mit.`, false);
      const el = document.createElement('div'); el.className = 'mk secend'; el.textContent = 'Ende Ø';
      secEndMk = new maplibregl.Marker({ element: el }).setLngLat([s.b.lon, s.b.lat]).addTo(map);
      break;
    }
  }
}

/* ---------- Bus-Navigation (Valhalla, Lkw/Bus-Profil) ---------- */
const VALHALLA = 'https://valhalla1.openstreetmap.de/route';
let nav = null, editTouched = false;   // { dest, pts, cum, total, time, mans, idx, said:Set, off, lastRoute }
function decode6(str) {
  const out = []; let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, res = 0, b;
      do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      const d = res & 1 ? ~(res >> 1) : res >> 1;
      if (k === 0) lat += d; else lon += d;
    }
    out.push({ lat: lat / 1e6, lon: lon / 1e6 });
  }
  return out;
}
async function valhalla(path, body, ms = 30000) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch('https://valhalla1.openstreetmap.de/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: ctl.signal });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
    return j;
  } finally { clearTimeout(t); }
}
// costing 'truck' (Lkw-Profil, beachtet alles inkl. Lkw-Verbote) oder 'bus' (ignoriert Lkw-Verbote)
async function requestRoute(from, to, costing = 'truck', exclude = [], vias = []) {
  const loc0 = { lat: from.lat, lon: from.lon };
  if (from.heading != null && from.speed > 3) { loc0.heading = Math.round(from.heading); loc0.heading_tolerance = 45; }
  const o = isCar() ? { use_highways: 1, use_tolls: set.sTolls ? 0.5 : 0, use_ferry: set.sFerry ? 0.5 : 0 } : {
    height: busH(), width: 2.55, use_highways: 1, use_tolls: set.sTolls ? 0.5 : 0, use_ferry: set.sFerry ? 0.5 : 0,
    use_living_streets: 0, use_tracks: 0, exclude_unpaved: true
  };
  if (costing === 'truck') Object.assign(o, { length: busL(), weight: busW(), axle_load: 11.5, use_truck_route: 1 });
  if (set.sAvoidSmall && !isCar()) Object.assign(o, { maneuver_penalty: 40, service_penalty: 90, gate_penalty: 600, private_access_penalty: 600 });
  const body = { locations: [loc0, ...vias.map(v => ({ lat: v.lat, lon: v.lon, type: 'through' })), { lat: to.lat, lon: to.lon }], costing, costing_options: { [costing]: o }, units: 'kilometers', language: 'de-DE', directions_options: { units: 'kilometers', language: 'de-DE' } };
  if (exclude.length) body.exclude_locations = exclude;
  const j = await valhalla('route', body);
  if (!j.trip) throw new Error('keine Route');
  j.trip._body = body;                 // für die Fahrspur-Abfrage derselben Route
  return j.trip;
}
/* Prüft eine Bus-Route Straße für Straße (OpenStreetMap-Daten):
   Lkw-Verbote (hgv=no) sind für Busse egal. Nicht erlaubt sind: Straßen nur für Linienbus/Taxi,
   Busspuren/Busstraßen, Einbahnstraßen gegen die Richtung (Ausnahme nur für Linienbusse),
   Gewichts-, Längen-, Höhen- und Breitenbeschränkungen, die der Bus überschreitet. */
function num(v) { if (v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return isNaN(n) ? null : n; }
function wayProblem(t, forward, nearEnds) {
  if (t.highway === 'busway' || t.highway === 'bus_guideway') return 'Busstraße (nur Linienbus)';
  const acc = t.tourist_bus ?? t.coach ?? t.motor_vehicle ?? t.vehicle ?? t.access;
  if (acc && /^(no|private|agricultural|forestry|delivery|customers|permit|emergency)$/.test(acc)) return 'Durchfahrt verboten';
  if (acc === 'destination' && !nearEnds) return 'nur Anlieger';
  const w = num(t['maxweight:tourist_bus'] ?? t['maxweight:bus'] ?? t.maxweight ?? t.maxweightrating);
  if (w && w < busW()) return `Gewicht max. ${w} t`;
  const l = num(t['maxlength:tourist_bus'] ?? t['maxlength:bus'] ?? t.maxlength);
  if (l && l < busL()) return `Länge max. ${l} m`;
  const h = parseHeight(t['maxheight:physical'] ?? t.maxheight);
  if (h && h < busH()) return `Höhe max. ${h} m`;
  const wd = num(t.maxwidth);
  if (wd && wd < 2.55) return `Breite max. ${wd} m`;
  const ow = t.oneway ?? (t.junction === 'roundabout' ? 'yes' : null);
  if ((ow === 'yes' || ow === '1') && forward === false) return 'Einbahnstraße (Ausnahme nur Linienbus)';
  if (ow === '-1' && forward === true) return 'Einbahnstraße (Ausnahme nur Linienbus)';
  return null;
}
async function checkBusRoute(trip) {
  const pts = tripGeo(trip).pts;
  const tr = await valhalla('trace_attributes', { shape: pts.map(p => ({ lat: p.lat, lon: p.lon })), shape_match: 'edge_walk', costing: 'bus',
    filters: { attributes: ['edge.way_id', 'edge.forward', 'edge.begin_shape_index', 'edge.end_shape_index', 'edge.length'], action: 'include' } }, 20000);
  const edges = tr.edges || []; if (!edges.length) throw new Error('Prüfung nicht möglich');
  const ids = [...new Set(edges.map(e => e.way_id))];
  const tags = {};
  for (let i = 0; i < ids.length; i += 150) {
    const r = await fetch('https://api.openstreetmap.org/api/0.6/ways.json?ways=' + ids.slice(i, i + 150).join(','));
    if (!r.ok) throw new Error('OSM ' + r.status);
    for (const w of (await r.json()).elements) tags[w.id] = w.tags || {};
  }
  const total = edges.reduce((s, e) => s + (e.length || 0), 0) * 1000;
  let run = 0; const bad = [];
  for (const e of edges) {
    const len = (e.length || 0) * 1000, nearEnds = run < 700 || total - run - len < 700; run += len;
    const why = wayProblem(tags[e.way_id] || {}, e.forward, nearEnds);
    if (why) { const p = pts[Math.round((e.begin_shape_index + e.end_shape_index) / 2)]; if (p) bad.push({ lat: p.lat, lon: p.lon, why }); }
  }
  return bad;
}
// Beste erlaubte Route für den Bus finden
async function planRoute(from, to, vias = []) {
  if (isCar()) return { trip: await requestRoute(from, to, 'auto', [], vias), how: 'PKW' };
  const truckP = requestRoute(from, to, 'truck', [], vias);
  if (!set.sBusExempt) return { trip: await truckP, how: 'Lkw-Profil' };
  let truck = null; try { truck = await truckP; } catch {}
  try {
    const exclude = [];
    for (let round = 0; round < 4; round++) {
      const bus = await requestRoute(from, to, 'bus', exclude, vias);
      // nur lohnend, wenn deutlich schneller als die Lkw-Route
      if (truck && bus.summary.time > truck.summary.time * 0.97) return { trip: truck, how: 'Lkw-Profil' };
      const bad = await checkBusRoute(bus);
      if (!bad.length) return { trip: bus, how: 'Bus-Profil, Lkw-Verbote ignoriert', saved: truck ? Math.round((truck.summary.time - bus.summary.time) / 60) : 0 };
      // dedupliziert sperren und neu rechnen
      for (const b of bad) if (!exclude.some(x => dist(x, b) < 30)) exclude.push({ lat: b.lat, lon: b.lon });
    }
  } catch (e) { /* Prüfung fehlgeschlagen: sichere Lkw-Route nehmen */ }
  if (truck) return { trip: truck, how: 'Lkw-Profil' };
  return { trip: await requestRoute(from, to, 'truck', [], vias), how: 'Lkw-Profil' };
}
function tripGeo(trip) {
  const pts = [], mans = [];
  trip.legs.forEach((leg, li) => {
    const p = decode6(leg.shape), off = pts.length ? pts.length - 1 : 0;
    if (pts.length) p.shift();
    pts.push(...p);
    for (const m of leg.maneuvers) {
      if (li < trip.legs.length - 1 && (m.type === 4 || m.type === 5 || m.type === 6)) continue;
      if (li > 0 && (m.type === 1 || m.type === 2 || m.type === 3)) continue;
      mans.push({ ...m, begin_shape_index: m.begin_shape_index + off });
    }
  });
  return { pts, mans };
}
function buildNav(trip, dest) {
  const g = tripGeo(trip), pts = g.pts, cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
  return { dest, pts, cum, total: cum[cum.length - 1], time: trip.summary.time, mans: g.mans, idx: 0, said: new Set(), off: 0, lastRoute: Date.now(), along: 0, body: trip._body };
}
async function startNav(dest, vias = [], keepView = false) {
  if (watchId === null) $('startBtn').click();
  const from = me || await new Promise(res => {
    let n = 0; const iv = setInterval(() => { if (me || ++n > 60) { clearInterval(iv); res(me); } }, 500);
  });
  if (!from) { info('Kein Standort – Navigation nicht möglich. Bitte GPS prüfen.'); return; }
  info('Berechne Bus-Route …');
  try {
    const plan = await planRoute(from, dest, vias), trip = plan.trip;
    nav = buildNav(trip, dest);
    nav.how = plan.how; nav.vias = vias; renderVias(); clearAlts();
    document.body.classList.add('navigating'); $('navBanner').hidden = false;
    setTimeout(() => map.resize(), 0);
    if (!uiHintShown) { uiHintShown = true; setTimeout(() => { if (!$('mapInfo').textContent) { info('Tipp: Auf die Karte tippen zeigt die Knöpfe.'); setTimeout(() => { if ($('mapInfo').textContent.startsWith('Tipp: Auf die Karte')) info(''); }, 6000); } }, 10000); }
    setLines('route', [nav.pts.map(p => [p.lon, p.lat])]);
    const lats = nav.pts.map(p => p.lat), lons = nav.pts.map(p => p.lon);
    follow = false;
    if (!keepView) {
      editTouched = false;
      map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: { top: 170, bottom: 120, left: 40, right: 40 }, pitch: 0, bearing: 0, duration: 800 });
      if (!vias.length) setTimeout(() => { if (!editTouched) { follow = true; followMe(true); } }, 6000);
    }
    navUpdate();
    const km = (nav.total / 1000).toFixed(nav.total > 10000 ? 0 : 1).replace('.', ',');
    say(`Route berechnet. ${km} Kilometer, etwa ${fmtSpoken(nav.time)}.`, false, 'start');
    info(plan.saved > 0 ? `Bus-Route: ${plan.saved} min schneller, weil Lkw-Verbote für Busse nicht gelten.`
      : keepView ? '' : 'Tipp: Lange auf die Karte drücken, um einen Wegpunkt zu setzen.');
    setTimeout(() => { if (/^(Bus-Route|Tipp)/.test($('mapInfo').textContent)) info(''); }, 9000);
    save('lastDest', dest);
  } catch (e) {
    const m = String(e.message || '');
    info(/No path|no route|keine Route/i.test(m) ? 'Keine Bus-Route gefunden: Start oder Ziel liegt vermutlich in einer für Busse gesperrten Zone (z. B. Fußgängerzone). Wähle einen Punkt an einer befahrbaren Straße.'
      : /abort/i.test(m) ? 'Routenserver antwortet nicht. Bitte gleich nochmal versuchen.'
      : 'Route nicht möglich (' + m + '). Prüfe Internet oder Ziel.');
  }
}
function fmtSpoken(sec) { const h = Math.floor(sec / 3600), m = Math.round(sec % 3600 / 60); return (h ? h + (h === 1 ? ' Stunde ' : ' Stunden ') : '') + m + ' Minuten'; }
function stopNav() {
  nav = null; document.body.classList.remove('navigating', 'nb-far', 'nb-close'); $('navBanner').hidden = true; renderVias(); clearAlts();
  setLines('route', []); map.easeTo({ pitch: set.s3d ? 50 : 0, bearing: 0, padding: { top: 0, bottom: 0, left: 0, right: 0 } });
}
$('navStop').addEventListener('click', stopNav);
const spokenDist = m => m >= 1000 ? fmtDist(m).replace(',0 km', ' km').replace(' km', ' Kilometern').replace(',', ' Komma ') : fmtDist(m).replace(' m', ' Metern');
const lc = t => t ? t.charAt(0).toLowerCase() + t.slice(1) : '';
const ARROWS = { 1: '↑', 2: '↑', 3: '↑', 4: '⚑', 5: '⚑', 6: '⚑', 7: '↑', 8: '↑', 9: '↗', 10: '↱', 11: '↱', 12: '↶', 13: '↶', 14: '↰', 15: '↰', 16: '↖', 17: '↑', 18: '↗', 19: '↖', 20: '↗', 21: '↖', 22: '↑', 23: '↗', 24: '↖', 25: '↑', 26: '↻', 27: '↻' };
function navUpdate() {
  if (!nav || !me) return;
  // nächsten Punkt auf der Route suchen (Fenster um die letzte Position)
  const from = Math.max(0, nav.idx - 5), to = Math.min(nav.pts.length - 1, nav.idx + 400);
  let best = Infinity, bi = nav.idx, bAlong = nav.along;
  const kx = Math.cos(rad(me.lat)) * 111320, ky = 110540;
  for (let i = from; i < to; i++) {
    const a = nav.pts[i], b = nav.pts[i + 1];
    const ax = (a.lon - me.lon) * kx, ay = (a.lat - me.lat) * ky, bx = (b.lon - me.lon) * kx, by = (b.lat - me.lat) * ky;
    const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const t = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0;
    const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py);
    if (d < best) { best = d; bi = i; bAlong = nav.cum[i] + t * Math.sqrt(L2); }
  }
  // von der Route abgekommen? Neu berechnen
  if (best > Math.max(45, (me.acc || 0) * 1.5)) {
    if (++nav.off >= 3 && Date.now() - nav.lastRoute > 12000) { reroute(); }
  } else { nav.off = 0; nav.idx = bi; nav.along = bAlong; }
  for (const v of nav.vias || []) if (!v.passed && dist(me, v) < 80) { v.passed = true; renderVias(); }
  const along = nav.along, rest = Math.max(0, nav.total - along);
  setRouteProgress(nav.total ? along / nav.total : 0);
  parkUpdate();
  hillUpdate();
  // nächstes Manöver
  const m = nav.mans.find(x => nav.cum[Math.min(x.begin_shape_index, nav.cum.length - 1)] > along + 3) || nav.mans[nav.mans.length - 1];
  const md = Math.max(0, nav.cum[Math.min(m.begin_shape_index, nav.cum.length - 1)] - along);
  $('nbArrow').textContent = ARROWS[m.type] || '↑';
  $('nbDist').textContent = fmtDist(md);
  $('nbText').textContent = (m.sign && SHORT[m.type]) || m.instruction || '';
  // „Dann“: folgt das nächste Manöver kurz danach, schon jetzt anzeigen
  const mi = nav.mans.indexOf(m), nx = nav.mans[mi + 1];
  const gap = nx ? nav.cum[Math.min(nx.begin_shape_index, nav.cum.length - 1)] - nav.cum[Math.min(m.begin_shape_index, nav.cum.length - 1)] : Infinity;
  $('nbThen').hidden = !(nx && gap < 350 && ![4, 5, 6].includes(nx.type));
  if (nx) $('nbThen').textContent = 'dann ' + (ARROWS[nx.type] || '↑');
  // Erst 2 km vorher groß einblenden (mit Ausfahrt-Schild), sonst schmale Leiste
  document.body.classList.toggle('nb-far', md > 2000);
  document.body.classList.toggle('nb-close', md < 800);      // kurz vorher: Spuren groß
  nav.md = md;
  if (nav.signKey !== m.begin_shape_index) { nav.signKey = m.begin_shape_index; renderSign(m); }
  // Restzeit: geplant mit erlaubtem Höchsttempo, korrigiert mit deinem echten Durchschnitt
  let remSec = nav.time * (rest / (nav.total || 1));
  if (nav.tcum) {
    if (!navStats || dist(navStats.dest, nav.dest) > 100) navStats = { dest: nav.dest, actual: 0, planned: 0, driven: 0, stop: 0 };
    const S = navStats;
    if (S.lastNav === nav && S.lastT && along >= S.lastAlong) {
      const dt = (me.t - S.lastT) / 1000;
      if (dt > 0 && dt < 60) {
        S.stop = (me.speed || 0) < 1 ? S.stop + dt : 0;
        if (S.stop <= 120) { S.actual += dt; S.planned += tAt(nav, along) - tAt(nav, S.lastAlong); S.driven += along - S.lastAlong; }   // lange Pausen zählen nicht
      }
    }
    S.lastNav = nav; S.lastT = me.t; S.lastAlong = along;
    let k = 1;
    if (S.planned > 60) { const w = Math.min(1, S.driven / 20000); k = 1 + (Math.max(0.8, Math.min(2.5, S.actual / S.planned)) - 1) * w; }
    nav.k = k; nav.avg = S.actual > 120 && S.driven > 500 ? Math.round(S.driven / S.actual * 3.6) : null;
    remSec = Math.max(0, nav.planTime - tAt(nav, along)) * k;
  }
  nav.rest = rest; nav.remSec = remSec; nbRestShow();
  // Ansagen: früh (Vorankündigung) und kurz vorher
  const v = me.speed || 0, key = m.begin_shape_index;
  const far = Math.max(400, Math.min(2000, v * 35)), near = Math.max(50, v * 7);
  if (md < far && md > near + 150 && !nav.said.has(key + 'f') && m.type !== 4 && m.type !== 5 && m.type !== 6) {
    nav.said.add(key + 'f');
    sayNav('In ' + spokenDist(md) + ' ' + lc(m.verbal_transition_alert_instruction || m.instruction), m);
    if (m.tight) { say(buddy('tight') + m.tight.speech.replace(/^Achtung, /, ''), false); beep(2); }
  }
  // Einordnen: auf schneller Straße früh genug (bis 1,5 km), in der Stadt etwa 300 m vorher
  const lh = laneHint(m.lanes);
  if (lh && md < Math.max(300, Math.min(1500, v * 60)) && md > near + 50 && !nav.said.has(key + 'l')) { nav.said.add(key + 'l'); say(lh.speech, false); }
  if (md <= near && !nav.said.has(key + 'n')) {
    nav.said.add(key + 'n');
    sayNav(m.verbal_pre_transition_instruction || m.instruction, m, 'near');
    if (m.tight && !nav.said.has(key + 'f')) { say(buddy('tight') + m.tight.speech.replace(/^Achtung, /, ''), false); beep(2); }
  }
  if ((m.type === 4 || m.type === 5 || m.type === 6) && rest < 40) {
    say('Ziel erreicht.', false, 'arrive'); stopNav(); info('Ziel erreicht.');
  }
}
// Unter dem Manöver abwechselnd Ankunftszeit und Restfahrzeit (alle 4 Sekunden)
const fmtRemain = sec => { const m = Math.max(1, Math.round(sec / 60)), h = Math.floor(m / 60); return h ? h + ' h ' + String(m % 60).padStart(2, '0') + ' min' : m + ' min'; };
function nbRestShow() {
  if (!nav || nav.rest == null) return;
  $('niEta').textContent = fmtTime(Date.now() + nav.remSec * 1000);
  $('niDist').textContent = fmtDist(nav.rest);
  $('niTime').textContent = fmtRemain(nav.remSec);
  $('niTimeL').textContent = nav.avg ? 'Rest · Ø ' + nav.avg : 'Restzeit';
  const showEta = Math.floor(Date.now() / 4000) % 2 === 0;
  $('nbRest').textContent = `Noch ${fmtDist(nav.rest)} · ` + (showEta ? `Ankunft ${fmtTime(Date.now() + nav.remSec * 1000)}` : `Restzeit ${fmtRemain(nav.remSec)}`);
}
setInterval(nbRestShow, 1000);
/* ---------- Ausfahrt-Schild im Banner ---------- */
// Mit Schild reicht eine kurze Anweisung, der Rest steht auf dem Schild
const SHORT = { 17: 'Geradeaus auf die Auffahrt', 18: 'Rechts auf die Auffahrt', 19: 'Links auf die Auffahrt', 20: 'Rechts abfahren', 21: 'Links abfahren', 22: 'Geradeaus halten', 23: 'Rechts halten', 24: 'Links halten' };
function renderSign(m) {
  const el = $('nbSign'); el.textContent = '';
  const sg = m.sign || {}, tx = k => (sg[k] || []).map(e => e.text).filter(Boolean);
  const num = tx('exit_number_elements'), branch = tx('exit_branch_elements'), toward = tx('exit_toward_elements'), name = tx('exit_name_elements');
  const streets = (m.street_names || []).filter(n => !(m.instruction || '').includes(n));
  const add = (cls, t) => { const x = document.createElement('span'); x.className = cls; x.textContent = t; el.append(x); return x; };
  if (num.length) add('sg-no', 'Ausfahrt ' + num.join('/'));
  for (const b of branch) add('sg-ref', b);
  if (name.length) add('sg-name', name.join(' · '));
  if (toward.length) add('sg-to', 'Richtung ' + toward.join(' · '));
  if (streets.length) add('sg-st', '→ ' + streets.join(', '));
  const lh = laneHint(m.lanes);
  if (lh) {
    const box = document.createElement('div'); box.className = 'lanes';
    for (const l of m.lanes) { const x = document.createElement('span'); x.className = 'lane' + (l.ok ? ' ok' : ''); x.textContent = l.ind.map(d => LANE_ARROW[d] || '↑').join(''); box.append(x); }
    el.append(box); add('sg-lh', lh.text);
  }
  if (m.tight) add('sg-tight', m.tight.text);
  el.hidden = !el.childElementCount;
}

/* ---------- Straßennamen in der Landessprache aussprechen ---------- */
const CC_LANG = { FR: 'fr-FR', LU: 'fr-FR', MC: 'fr-FR', NL: 'nl-NL', DK: 'da-DK', PL: 'pl-PL', CZ: 'cs-CZ', SK: 'sk-SK', HU: 'hu-HU', IT: 'it-IT', SM: 'it-IT', ES: 'es-ES', PT: 'pt-PT', TR: 'tr-TR', GB: 'en-GB', IE: 'en-IE', SE: 'sv-SE', NO: 'nb-NO', FI: 'fi-FI', SI: 'sl-SI', HR: 'hr-HR', RO: 'ro-RO', BG: 'bg-BG', GR: 'el-GR', RS: 'sr-RS', LT: 'lt-LT', LV: 'lv-LV', EE: 'et-EE' };
function langFor(name, cc) {
  if (cc === 'BE') return /straat|weg\b|laan|plein|steenweg|lei\b|dreef|kaai|singel|brug/i.test(name) ? 'nl-BE' : 'fr-BE';
  if (cc === 'CH') return /^(rue|route|chemin|avenue|place|quai|boulevard|esplanade)\b/i.test(name) ? 'fr-CH' : /^(via|piazza|strada|vicolo)\b/i.test(name) ? 'it-CH' : null;
  return CC_LANG[cc] || null;
}
function encode6(pts) {
  let out = '', pa = 0, po = 0;
  const enc = v => { v = v < 0 ? ~(v << 1) : v << 1; let r = ''; while (v >= 0x20) { r += String.fromCharCode((0x20 | (v & 0x1f)) + 63); v >>= 5; } return r + String.fromCharCode(v + 63); };
  for (const p of pts) { const a = Math.round(p.lat * 1e6), o = Math.round(p.lon * 1e6); out += enc(a - pa) + enc(o - po); pa = a; po = o; }
  return out;
}
// Einmal pro Route: Land, Tempolimit und Straßenart für jeden Abschnitt; danach Baustellen und Kurven
async function loadCountries(n) {
  if (n.ccTried) return; n.ccTried = true;
  try {
    const j = await valhalla('trace_attributes', { encoded_polyline: encode6(n.pts), shape_match: 'edge_walk', costing: isCar() ? 'auto' : 'truck',
      filters: { attributes: ['admin.country_code', 'edge.begin_shape_index', 'edge.end_shape_index', 'node.admin_index', 'edge.speed_limit', 'edge.road_class', 'edge.use', 'edge.roundabout', 'edge.names', 'edge.way_id'], action: 'include' } }, 30000);
    const ad = j.admins || [], runs = [], refs = new Set(); let last = null;
    n.edges = [];
    for (const e of j.edges || []) {
      const cc = ad[e.end_node?.admin_index]?.country_code || last;
      if (cc && cc !== last) { runs.push({ i: e.begin_shape_index || 0, cc }); last = cc; }
      const sl = e.speed_limit;
      n.edges.push({ a: e.begin_shape_index || 0, b: e.end_shape_index || 0, lim: typeof sl === 'number' && sl > 0 && sl < 200 ? sl : null, unl: sl === 'unlimited' || sl === 255, cls: e.road_class || '', use: e.use || '', rb: !!e.roundabout, w: e.way_id });
      if (cc === 'DE' && e.road_class === 'motorway') for (const nm of e.names || []) { const m = /^A ?(\d{1,3})$/.exec(nm); if (m) refs.add('A' + m[1]); }
    }
    n.cc = runs; n.abRefs = [...refs];
    n.curves = computeCurves(n);
    computePlan(n);
    if (nav === n) { navUpdate(); nbRestShow(); }
    loadRoadworks(n); loadLanes(n); loadTurnChecks(n); loadHills(n); loadParking(n); loadSpeedTags(n);
  } catch {}
}
function edgeAtIdx(n, i) {
  const E = n.edges; if (!E || !E.length) return null;
  let lo = 0, hi = E.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (E[mid].a <= i) lo = mid; else hi = mid - 1; }
  return E[lo];
}

/* ---------- Fahrspuren: rechtzeitig richtig einordnen ---------- */
// Dieselbe Route noch einmal im OSRM-Format holen, das enthält die Spuren (aus OSM turn:lanes)
async function loadLanes(n) {
  if (!n.body) return;
  try {
    const j = await valhalla('route', { ...n.body, format: 'osrm', banner_instructions: true }, 30000);
    const steps = (j.routes?.[0]?.legs || []).flatMap(l => l.steps || []);
    steps.forEach((st, k) => {
      if (!k) return;
      const loc = st.maneuver?.location; if (!loc) return;
      const ban = (steps[k - 1].bannerInstructions || []).slice(-1)[0];
      let lanes = (ban?.sub?.components || []).filter(c => c.type === 'lane').map(c => ({ ind: c.directions || [], ok: !!c.active }));
      if (lanes.length < 2) lanes = (st.intersections?.[0]?.lanes || []).map(l => ({ ind: l.indications || [], ok: !!l.valid }));
      if (lanes.length < 2 || lanes.every(l => l.ok) || !lanes.some(l => l.ok)) return;   // nichts zum Einordnen
      const p = { lat: loc[1], lon: loc[0] };
      let bi = -1, bd = 30;
      n.mans.forEach((m, i) => { const q = n.pts[Math.min(m.begin_shape_index, n.pts.length - 1)], d = dist(p, q); if (d < bd) { bd = d; bi = i; } });
      if (bi >= 0) n.mans[bi].lanes = lanes;
    });
    if (nav === n) n.signKey = null;
  } catch {}
}
const LANE_ARROW = { 'sharp left': '↰', left: '←', 'slight left': '↖', straight: '↑', 'slight right': '↗', right: '→', 'sharp right': '↱', uturn: '↶', none: '↑' };
function laneHint(lanes) {
  if (!lanes) return null;
  const n = lanes.length, ok = lanes.map((l, i) => l.ok ? i : -1).filter(i => i >= 0), k = ok.length;
  const side = ok[k - 1] === n - 1 && ok[0] > 0 ? 'rechts' : ok[0] === 0 && ok[k - 1] < n - 1 ? 'links' : 'in der Mitte';
  const ORD = ['erste', 'zweite', 'dritte', 'vierte', 'fünfte', 'sechste'];
  if (side === 'in der Mitte' && k === 1) {
    const fromL = ok[0] < n - 1 - ok[0], pos = fromL ? ok[0] : n - 1 - ok[0], w = (ORD[pos] || (pos + 1) + '.') + ' Spur von ' + (fromL ? 'links' : 'rechts');
    return { text: 'Einordnen · ' + w[0].toUpperCase() + w.slice(1), speech: 'Bitte auf die ' + w + ' einordnen.' };
  }
  const which = k === 1 ? (side === 'rechts' ? 'rechte Spur' : 'linke Spur') : `${k} Spuren möglich`;
  return { text: (side === 'in der Mitte' ? 'Mittig' : side[0].toUpperCase() + side.slice(1)) + ' einordnen · ' + which, speech: 'Bitte ' + side + ' einordnen, ' + which + '.' };
}

/* ---------- Enge Einfahrt: Bescheid geben, damit der Bus weit ausholt ---------- */
const TURNS = new Set([9, 10, 11, 12, 13, 14, 15, 16]);
function pointAtAlong(n, s) {
  s = Math.max(0, Math.min(n.total, s)); let i = n.cum.findIndex(c => c >= s); if (i <= 0) return n.pts[0];
  const a = n.pts[i - 1], b = n.pts[i], L = n.cum[i] - n.cum[i - 1], t = L ? (s - n.cum[i - 1]) / L : 0;
  return { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
}
function tightReason(t, angle) {
  const hw = t.highway || '', oneway = ['yes', '1', '-1'].includes(t.oneway), w = num(t.width) || num(t['width:carriageway']);
  if (w && w < (oneway ? 3.5 : 5.5)) return 'Straße nur ' + String(w).replace('.', ',') + ' m breit';
  if (['living_street', 'service', 'track'].includes(hw)) return 'Enge Zufahrt';
  if (['residential', 'unclassified'].includes(hw) && angle >= 100) return 'Spitzer Winkel in schmale Straße';
  if (angle >= 135 && !/_link$/.test(hw)) return 'Sehr spitzer Abbiegewinkel';
  return null;
}
/* ---------- Berg-Anzeige: Höhenprofil + rechtzeitig „Gang runter“ ---------- */
function hillUpdate() {
  const box = $('hillBox');
  if (!nav || !set.sHills || !nav.hills || !nav.prof) { box.hidden = true; return; }
  const v = me?.speed || 0, lead = Math.max(1500, Math.min(3000, v * 90));   // ca. 1,5 Minuten vorher
  const h = nav.hills.find(x => x.along + x.len > nav.along && x.along - nav.along < lead);
  if (!h) { box.hidden = true; return; }
  const d = h.along - nav.along, on = d <= 0;
  box.hidden = false; box.className = (h.up ? 'up' : 'down') + (d < 600 ? ' near' : '');
  const act = h.up ? 'Gang runter ⬇' : 'Motorbremse · Gang runter';
  $('hillTxt').innerHTML = `<b>${h.up ? '⛰ Berg hoch' : '⛰ Gefälle'} ${h.pct} %${h.pmax > h.pct + 1 ? ' (bis ' + h.pmax + ' %)' : ''}</b><span>${on ? 'noch ' + esc(fmtDist(h.along + h.len - nav.along)) : 'in ' + esc(fmtDist(d))} · ${esc(fmtDist(h.len))} lang</span><em>${act}</em>`;
  drawProfile(h);
  // Ansage: früh (ca. 1,5 min vorher) und nochmal kurz vorm Anstieg
  if (!on && !nav.said.has(h.id + ':early') && d > 700) {
    nav.said.add(h.id + ':early'); beep(2);
    say(buddy(h.up ? 'hillUp' : 'hillDown') + h.speech.replace('{d}', spokenDist(Math.round(d / 100) * 100)), false, 'hill');
  }
  if (!on && d < 300 && !nav.said.has(h.id + ':now')) {
    nav.said.add(h.id + ':now'); nav.said.add(h.id + ':early'); beep(3);
    say(h.up ? 'Jetzt runterschalten, der Berg geht los!' : 'Jetzt Gang runter und Retarder rein!', false, 'hill');
  }
}
function drawProfile(h) {
  const cv = $('hillCv'), r = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
  if (!W || !H) return;
  if (cv.width !== W * r) { cv.width = W * r; cv.height = H * r; }
  const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, H);
  const { D, Z } = nav.prof, a0 = nav.along - 300, a1 = nav.along + 4700, pts = [];
  for (let i = 0; i < D.length; i++) if (D[i] >= a0 && D[i] <= a1 && isFinite(Z[i])) pts.push([D[i], Z[i]]);
  if (pts.length < 2) return;
  let zmin = Math.min(...pts.map(p => p[1])), zmax = Math.max(...pts.map(p => p[1]));
  if (zmax - zmin < 60) { const m = (zmax + zmin) / 2; zmin = m - 30; zmax = m + 30; }
  const X = a => (a - a0) / (a1 - a0) * W, Y = z => H - 4 - (z - zmin) / (zmax - zmin) * (H - 10);
  c.beginPath(); c.moveTo(X(pts[0][0]), H);
  for (const [a, z] of pts) c.lineTo(X(a), Y(z));
  c.lineTo(X(pts[pts.length - 1][0]), H); c.closePath();
  c.fillStyle = 'rgba(255,255,255,.18)'; c.fill();
  // Berg-Abschnitt farbig
  c.save(); c.beginPath(); c.rect(X(h.along), 0, X(h.along + h.len) - X(h.along), H); c.clip();
  c.beginPath(); c.moveTo(X(pts[0][0]), H); for (const [a, z] of pts) c.lineTo(X(a), Y(z)); c.lineTo(X(pts[pts.length - 1][0]), H); c.closePath();
  c.fillStyle = h.up ? 'rgba(255,170,0,.85)' : 'rgba(80,170,255,.85)'; c.fill(); c.restore();
  c.beginPath(); for (const [a, z] of pts) c.lineTo(X(a), Y(z)); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke();
  // du bist hier
  let zh = pts[0][1]; for (const [a, z] of pts) if (a <= nav.along) zh = z;
  c.fillStyle = '#ff2d55'; c.beginPath(); c.arc(X(nav.along), Y(zh), 5, 0, 7); c.fill();
}

/* ---------- Steigungen und Gefälle aus Höhendaten ---------- */
async function loadHills(n) {
  if (n.hillsTried) return; n.hillsTried = true;
  try {
    const step = Math.max(50, Math.ceil(n.total / 6000 / 10) * 10);
    const j = await valhalla('height', { encoded_polyline: encode6(n.pts), range: true, resample_distance: step }, 30000);
    const H = j.range_height || []; if (H.length < 5) return;
    const scale = n.total / (H[H.length - 1][0] || n.total);     // Höhenprofil-Abstand → Routenmeter
    const D = H.map(x => x[0] * scale), Z = H.map(x => x[1] == null ? NaN : x[1]);
    n.prof = { D, Z };
    const W = Math.max(1, Math.round(300 / step));                 // Steigung über ~300 m
    const g = D.map((d, i) => { const k = Math.min(D.length - 1, i + W); return D[k] > d && isFinite(Z[k]) && isFinite(Z[i]) ? (Z[k] - Z[i]) / (D[k] - d) : 0; });
    const out = [];
    for (const up of [true, false]) {
      const th = up ? 0.05 : -0.06;
      let i = 0;
      while (i < g.length) {
        if (up ? g[i] >= th : g[i] <= th) {
          let j = i; while (j + 1 < g.length && (up ? g[j + 1] >= th * 0.7 : g[j + 1] <= th * 0.7)) j++;
          const a = D[i], b = Math.min(n.total, D[Math.min(D.length - 1, j + W)]), len = b - a;
          const dz = Z[Math.min(D.length - 1, j + W)] - Z[i];
          if (len >= 400 && Math.abs(dz) >= 30) out.push({ a, len, pct: Math.round(Math.abs(dz) / len * 100), dz: Math.round(Math.abs(dz)), up });
          i = j + W;
        } else i++;
      }
    }
    out.sort((x, y) => x.a - y.a);
    // Anstiege kurz hintereinander = ein Berg
    const mg = [];
    for (const h of out) {
      const pv = mg.filter(x => x.up === h.up).pop();
      if (pv && h.a - (pv.a + pv.len) < 800) { pv.len = Math.max(pv.len, h.a + h.len - pv.a); pv.dz += h.dz; pv.pmax = Math.max(pv.pmax, h.pct); pv.pct = Math.round(pv.dz / pv.len * 100); }
      else mg.push({ ...h, pmax: h.pct });
    }
    n.hills = mg.sort((x, y) => x.a - y.a).map((h, k) => {
      const i = Math.max(0, n.cum.findIndex(c => c >= h.a)), pt = n.pts[i] || n.pts[0];
      const lenS = spokenLen(h.len), lenT = fmtDist(h.len);
      return { id: 'hill' + k + ':' + Math.round(h.a), lat: pt.lat, lon: pt.lon, along: h.a, up: h.up, len: h.len, pct: h.pct, pmax: h.pmax, dz: h.dz,
        text: (h.up ? '⛰ Steigung ' : '⛰ Gefälle ') + h.pct + ' % · ' + lenT,
        speech: h.up
          ? `In {d} geht’s ${h.pct >= 8 ? 'steil ' : ''}bergauf, ${h.pct} Prozent auf ${lenS}${h.pmax > h.pct + 1 ? ', an der steilsten Stelle ' + h.pmax + ' Prozent' : ''}. Vorher ein bisschen mehr Gas geben oder einen Gang runterschalten.`
          : `In {d} geht’s ${h.pct >= 8 ? 'steil ' : ''}bergab, ${h.pct} Prozent auf ${lenS}${h.pmax > h.pct + 1 ? ', an der steilsten Stelle ' + h.pmax + ' Prozent' : ''}. Gang runter und Retarder rein, nicht nur auf die Bremse.` };
    });
    if (nav === n) checkWarnings();
  } catch {}
}
// Strecken mit elektronischer Anzeige (Wechselverkehrszeichen) und Limits ohne Zahl aus OSM
async function loadSpeedTags(n) {
  if (n.spTried) return; n.spTried = true;
  try {
    const ids = [...new Set(n.edges.filter(e => e.w && (e.cls === 'motorway' || e.cls === 'trunk' || !e.lim)).map(e => e.w))].slice(0, 900), tags = {};
    for (let i = 0; i < ids.length; i += 150) {
      const r = await fetch('https://api.openstreetmap.org/api/0.6/ways.json?ways=' + ids.slice(i, i + 150).join(','));
      if (!r.ok) break;
      for (const w of (await r.json()).elements) tags[w.id] = w.tags || {};
    }
    const ZONE = { urban: 50, rural: 100, motorway: null, trunk: null, living_street: 7, zone30: 30, zone20: 20 };
    for (const e of n.edges) {
      const t = tags[e.w]; if (!t) continue;
      const ms = t.maxspeed || '', fw = t['maxspeed:forward'], var_ = t['maxspeed:variable'];
      if (ms === 'signals' || /^(yes|obstruction|traffic|weather)/.test(var_ || '') || /signals/.test(fw || '')) e.sig = true;
      const z = ms.match(/^[A-Z]{2}:(\w+)$/);
      if (!e.lim && z && ZONE[z[1]] !== undefined) { if (ZONE[z[1]]) e.lim = ZONE[z[1]]; else if (z[1] === 'motorway') e.unl = true; e.zone = z[1]; }
      if (ms === 'none') e.unl = true;
      const bus = parseInt(t['maxspeed:bus'] || t['maxspeed:coach'] || t['maxspeed:hgv'] || '');
      if (bus > 0 && bus < 200) e.busLim = bus;
    }
    if (nav === n) speedUpdate();
  } catch {}
}
async function loadTurnChecks(n) {
  if (isCar()) return;   // PKW passt überall durch
  try {
    const list = [];
    for (const m of n.mans) {
      if (!TURNS.has(m.type)) continue;
      const e = edgeAtIdx(n, m.begin_shape_index + 1); if (!e || !e.w) continue;
      const s = n.cum[Math.min(m.begin_shape_index, n.cum.length - 1)];
      const angle = angDiff(bearing(pointAtAlong(n, s - 25), pointAtAlong(n, s)), bearing(pointAtAlong(n, s), pointAtAlong(n, s + 25)));
      list.push({ m, w: e.w, angle });
    }
    const ids = [...new Set(list.map(x => x.w))], tags = {};
    for (let i = 0; i < ids.length; i += 150) {
      const r = await fetch('https://api.openstreetmap.org/api/0.6/ways.json?ways=' + ids.slice(i, i + 150).join(','));
      if (!r.ok) return;
      for (const w of (await r.json()).elements) tags[w.id] = w.tags || {};
    }
    for (const x of list) {
      const why = tightReason(tags[x.w] || {}, x.angle);
      if (why) x.m.tight = { text: '⚠ Enge Einfahrt · ' + why + ' · weit ausholen', speech: 'Achtung, enge Einfahrt. ' + why + '. Weit ausholen und langsam einfahren.' };
    }
    if (nav === n) n.signKey = null;
  } catch {}
}

/* ---------- Fahrzeit mit erlaubtem Höchsttempo ---------- */
let navStats = null;   // gefahrene Zeit/Strecke für die Korrektur (bleibt bei Neuberechnung erhalten)
function allowedKmh(e, cc) {
  let v = e.lim || (e.unl || e.cls === 'motorway' ? 999 : null); if (!v) return null;
  v = Math.min(v, vmax()); if (v >= 999) v = 130;   // ohne Limit: mit Richtgeschwindigkeit rechnen
  if (!isCar() && v > 80 && (cc === 'DE' || cc === 'AT') && e.cls !== 'motorway' && e.cls !== 'trunk') v = 80;   // Reisebus außerorts
  return v;
}
function ccOf(n, i) { let c = n.cc?.[0]?.cc || hereCC; for (const x of n.cc || []) { if (x.i <= i) c = x.cc; else break; } return c; }
function computePlan(n) {
  const N = n.pts.length, seg = new Float64Array(N), M = n.mans;
  // Grundlage: Zeit des Routenservers je Abschnitt (für Straßen ohne eingetragenes Limit)
  for (let k = 0; k < M.length; k++) {
    const a = M[k].begin_shape_index, b = k + 1 < M.length ? M[k + 1].begin_shape_index : N - 1, L = n.cum[b] - n.cum[a];
    if (L > 0) for (let i = a; i < b; i++) seg[i] = (M[k].time || 0) * (n.cum[i + 1] - n.cum[i]) / L;
  }
  // wo das Limit bekannt ist: Strecke / erlaubtes Höchsttempo
  for (const e of n.edges) { const v = allowedKmh(e, ccOf(n, e.a)); if (v) for (let i = e.a; i < e.b && i < N - 1; i++) seg[i] = (n.cum[i + 1] - n.cum[i]) / (v / 3.6); }
  const t = new Float64Array(N); for (let i = 1; i < N; i++) t[i] = t[i - 1] + seg[i - 1];
  n.tcum = t; n.planTime = t[N - 1];
}
function tAt(n, along) {
  const c = n.cum; let lo = 0, hi = c.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (c[mid] <= along) lo = mid; else hi = mid - 1; }
  if (lo >= c.length - 1) return n.tcum[c.length - 1];
  const L = c[lo + 1] - c[lo], f = L ? (along - c[lo]) / L : 0;
  return n.tcum[lo] + (n.tcum[lo + 1] - n.tcum[lo]) * f;
}

/* ---------- Gefährliche Kurven aus der Routenform ---------- */
// Alle 10 m die Fahrtrichtung messen; dreht sich die Straße auf 80 m um mehr als 55° (Radius unter ca. 80 m),
// außerhalb von Abbiegepunkten und Kreisverkehren, gilt das als gefährliche Kurve für einen 19-m-Bus.
const CURVE_ROADS = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified']);
function computeCurves(n) {
  const step = 10, rs = []; let k = 0;
  for (let s = 0; s <= n.total; s += step) {
    while (k < n.cum.length - 2 && n.cum[k + 1] < s) k++;
    const a = n.pts[k], b = n.pts[k + 1] || a, L = n.cum[k + 1] - n.cum[k], t = L ? Math.min(1, (s - n.cum[k]) / L) : 0;
    rs.push({ lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t, s, k });
  }
  const turn = [0];
  for (let i = 1; i < rs.length - 1; i++) { let d = bearing(rs[i], rs[i + 1]) - bearing(rs[i - 1], rs[i]); if (d > 180) d -= 360; if (d < -180) d += 360; turn.push(d); }
  const manAl = n.mans.map(m => n.cum[Math.min(m.begin_shape_index, n.cum.length - 1)]).sort((x, y) => x - y);
  const W = 8, out = []; let cur = null, sum = 0, mp = 0;
  for (let i = 1; i < turn.length; i++) {
    sum += turn[i]; if (i > W) sum -= turn[i - W];
    const s = rs[i].s;
    while (mp < manAl.length - 1 && manAl[mp] < s - 80) mp++;
    const nearMan = manAl.some((a, x) => x >= mp && x < mp + 4 && Math.abs(a - s) < 80);
    const e = edgeAtIdx(n, rs[i].k), roadOk = e && !e.rb && e.use !== 'turn_channel' && e.use !== 'parking_aisle' && (CURVE_ROADS.has(e.cls) || (e.lim || 0) >= 60);
    const hit = Math.abs(sum) >= 55 && s > 120 && s < n.total - 120 && !nearMan && roadOk;
    if (hit) {
      const dir = Math.sign(sum);
      if (cur && s - cur.end <= 40 && dir === cur.dir) { cur.end = s; cur.max = Math.max(cur.max, Math.abs(sum)); }
      else { if (cur) out.push(cur); const p0 = rs[Math.max(0, i - W)]; cur = { start: p0.s, end: s, dir, max: Math.abs(sum), lat: p0.lat, lon: p0.lon }; }
    }
  }
  if (cur) out.push(cur);
  return out.map((c, i) => ({ ...c, id: 'curve' + i + ':' + Math.round(c.start), sharp: c.max >= 90 }));
}

/* ---------- Baustellen auf der Route (Autobahn GmbH, deutsche Autobahnen) ---------- */
async function loadRoadworks(n) {
  if (!set.sWorks || !n.abRefs?.length) return;
  const out = [];
  await Promise.all(n.abRefs.slice(0, 12).map(async ref => {
    try { const j = await getJson(API + ref + '/services/roadworks'); for (const o of j.roadworks || []) { const w = workOnRoute(n, o, ref); if (w) out.push(w); } } catch {}
  }));
  n.works = out.sort((a, b) => a.along - b.along); n.worksT = Date.now();
  if (nav === n) renderWorks();
}
function workOnRoute(n, o, ref) {
  const lat = parseFloat(o.coordinate?.lat), lon = parseFloat(o.coordinate?.long); if (isNaN(lat) || isNaN(lon)) return null;
  const now = Date.now(), desc = (o.description || []).join('\n');
  if (o.startTimestamp && Date.parse(o.startTimestamp) > now + 30 * MIN) return null;          // beginnt erst später
  const end = desc.match(/Ende:\s*(\d{2})\.(\d{2})\.(\d{2})\s*um\s*(\d{2}):(\d{2})/);
  if (end && new Date(2000 + +end[3], end[2] - 1, +end[1], +end[4], +end[5]).getTime() < now) return null;   // schon vorbei
  const a = onRoute(n, { lat, lon }, 120); if (!a) return null;
  const ex = String(o.extent || '').split(',').map(Number);
  if (ex.length === 4 && ex.every(x => !isNaN(x))) {
    const B = { lat: ex[2], lon: ex[3] }, b = onRoute(n, B, 150);
    if (b && b.along < a.along - 30) return null;                       // Gegenrichtung
    if (!b && dist({ lat, lon }, B) > 60 && angDiff(bearing({ lat, lon }, B), a.brg) > 90) return null;
  }
  const len = desc.match(/Länge:\s*([\d.,]+)\s*km/), wid = desc.match(/Durchfahrtsbreite:\s*([\d.,]+)\s*m/);
  const lenM = len ? parseFloat(len[1].replace(',', '.')) * 1000 : null, w = wid ? wid[1].replace('.', ',') : null;
  const blocked = String(o.isBlocked) === 'true', short = /SHORT/i.test(o.display_type || '');
  const name = blocked ? 'Baustelle mit Sperrung' : short ? 'Tagesbaustelle' : 'Baustelle';
  return {
    id: 'work:' + (o.identifier || lat + ',' + lon), lat, lon, along: a.along, ref, title: o.title || ref,
    text: name + (lenM ? ' · ' + fmtDist(lenM) + ' lang' : '') + (w ? ' · Breite ' + w + ' m' : ''),
    speech: 'Achtung, ' + name, after: (lenM ? ', Länge ' + spokenLen(lenM) : '') + (w ? ', Durchfahrtsbreite ' + w.replace(',', ' Komma ') + ' Meter' : '') + '.'
  };
}
/* ---------- Parkplätze / Rastanlagen auf der Strecke ---------- */
const PARK_FEAT = [[/Restaurant|Raststätte/i, '🍴'], [/Tankstelle/i, '⛽'], [/Toilette|WC/i, 'WC'], [/Dusche/i, '🚿'], [/Kiosk|Shop/i, '🛒'], [/Hotel|Motel/i, '🛏']];
function parkSideOk(n, p, a) {
  // nur Anlagen auf deiner Fahrtseite (rechts; in GB/IE links)
  if (a.d < 20) return true;
  const i = Math.max(0, n.cum.findIndex(c => c >= a.along)), q = n.pts[i] || n.pts[0];
  const rel = ((bearing(q, p) - a.brg) + 540) % 360 - 180;
  const left = /^(GB|IE)$/.test(ccOf(n, i));
  return left ? rel < 0 : rel > 0;
}
function parkFrom(n, lat, lon, name, lorry, car, feats, src, id) {
  const p = { lat, lon }, a = onRoute(n, p, 350); if (!a || !parkSideOk(n, p, a)) return null;
  const ic = [...new Set(feats.map(f => (PARK_FEAT.find(([re]) => re.test(f)) || [])[1]).filter(Boolean))];
  return { id: 'park:' + id, lat, lon, along: a.along, name, lorry, car, ic, src };
}
async function loadParking(n) {
  if (!set.sPark || n.parkTried) return; n.parkTried = true;
  const out = [];
  // Deutschland: Autobahn GmbH (Lkw-Stellplätze je Rastanlage)
  await Promise.all((n.abRefs || []).slice(0, 12).map(async ref => {
    try {
      const j = await getJson(API + ref + '/services/parking_lorry');
      for (const o of j.parking_lorry || []) {
        const lat = parseFloat(o.coordinate?.lat), lon = parseFloat(o.coordinate?.long); if (isNaN(lat)) continue;
        const d = (o.description || []).join('\n'), L = d.match(/LKW Stellplätze:\s*(\d+)/i), C = d.match(/PKW Stellplätze:\s*(\d+)/i);
        const x = parkFrom(n, lat, lon, (o.subtitle || o.title || 'Parkplatz').trim(), L ? +L[1] : null, C ? +C[1] : null, (o.lorryParkingFeatureIcons || []).map(f => f.description || ''), 'ab', o.identifier || lat);
        if (x) out.push(x);
      }
    } catch {}
  }));
  // Ausland: OpenStreetMap (Rastplätze an Autobahn/Schnellstraße)
  try {
    const pts = []; let last = -1e9;
    for (const e of n.edges || []) {
      if (e.cls !== 'motorway' && e.cls !== 'trunk') continue;
      if (ccOf(n, e.a) === 'DE' && out.length) continue;
      for (let i = e.a; i <= e.b && i < n.pts.length; i++) if (n.cum[i] - last >= 1500) { last = n.cum[i]; pts.push(n.pts[i]); }
    }
    if (pts.length) {
      const chunks = []; for (let k = 0; k < pts.length; k += 250) chunks.push(pts.slice(k, k + 251));
      for (const c of chunks.slice(0, 6)) {
        const poly = c.map(p => p.lat.toFixed(5) + ',' + p.lon.toFixed(5)).join(',');
        const { j } = await overpass(`[out:json][timeout:25];nwr["highway"~"^(rest_area|services)$"](around:900,${poly});out center tags;`);
        for (const el of j.elements || []) {
          const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, t = el.tags || {}; if (lat == null) continue;
          if (out.some(o => dist(o, { lat, lon }) < 400)) continue;
          const f = []; if (t.highway === 'services' || t.amenity === 'restaurant') f.push('Restaurant'); if (t.fuel === 'yes' || t.highway === 'services') f.push('Tankstelle'); if (t.toilets === 'yes') f.push('Toilette'); if (t.shower === 'yes') f.push('Dusche');
          const hgv = parseInt(t['capacity:hgv'] || t['capacity:bus'] || '') || null;
          const x = parkFrom(n, lat, lon, t.name || (t.highway === 'services' ? 'Raststätte' : 'Rastplatz'), hgv, parseInt(t['capacity'] || '') || null, f, 'osm', 'o' + el.id);
          if (x) out.push(x);
        }
      }
    }
  } catch {}
  out.sort((a, b) => a.along - b.along);
  n.parks = out.filter((p, k) => !out.slice(0, k).some(o => Math.abs(o.along - p.along) < 300));
  if (nav === n) renderParks();
}
function parkLine(p) { return (p.lorry != null ? p.lorry + ' Lkw/Bus-Plätze' : 'Plätze unbekannt') + (p.ic.length ? ' · ' + p.ic.join(' ') : ''); }
function renderParks() {
  layers.park.clear();
  if (!nav || !nav.parks) return;
  for (const p of nav.parks) layers.park.add(p.lat, p.lon, 'park', 'P', `<b>${esc(p.name)}</b><br>${esc(parkLine(p))}${p.car != null ? '<br>' + p.car + ' Pkw-Plätze' : ''}<br><small>Freie Plätze live nicht verfügbar</small>`);
}
let parkToastT = null;
function parkUpdate() {
  const chip = $('parkChip');
  if (!nav || !nav.parks || !set.sPark) { chip.hidden = true; return; }
  const ahead = nav.parks.filter(p => p.along > nav.along + 50);
  if (!ahead.length) { chip.hidden = true; return; }
  const nx = ahead[0], d = nx.along - nav.along, mins = nav.remSec && nav.total > nav.along ? Math.round(nav.remSec * d / (nav.total - nav.along) / 60) : null;
  chip.hidden = false;
  chip.innerHTML = `<b>🅿 ${esc(fmtDist(d))}</b><span>${esc(nx.name)}${mins != null ? ' · ca. ' + mins + ' min' : ''}</span><span>${esc(parkLine(nx))}</span>`;
  // kurz einblenden + ansagen ca. 2 km vorher (auf der Autobahn), in der Stadt 800 m
  const at = (me?.speed || 0) > 16 ? 2000 : 800;
  if (d <= at && d > 300 && !nav.said.has(nx.id)) {
    nav.said.add(nx.id);
    chip.classList.add('flash'); document.body.classList.add('park-flash');
    clearTimeout(parkToastT); parkToastT = setTimeout(() => { chip.classList.remove('flash'); document.body.classList.remove('park-flash'); }, 10000);
    const after = ahead[1] ? ` Danach kommt der nächste in ${spokenDist(Math.round((ahead[1].along - nav.along) / 1000) * 1000 || 1000)}.` : '';
    if (set.sParkSay) say(`In ${spokenDist(Math.round(d / 100) * 100)} Parkplatz ${nx.name}` + (nx.lorry != null ? `, ${nx.lorry} Lkw- und Busplätze` : '') + (nx.ic.includes('🍴') ? ', mit Restaurant' : '') + '.' + after, false);
  }
}
$('parkChip').addEventListener('click', () => {
  if (!nav?.parks) return;
  const list = nav.parks.filter(p => p.along > nav.along + 50).slice(0, 6);
  const box = $('parkList');
  box.innerHTML = '<b>Nächste Parkplätze</b>' + list.map(p => `<div><b>${esc(fmtDist(p.along - nav.along))}</b> · ${esc(p.name)}<br><small>${esc(parkLine(p))}</small></div>`).join('') + '<small>Freie Plätze werden von den Autobahn-Daten nicht live gemeldet.</small>';
  box.hidden = !box.hidden;
  if (!box.hidden) showUi(15000);
});
function renderWorks() {
  layers.work.clear();
  if (!nav || !nav.works) return;
  for (const w of nav.works) layers.work.add(w.lat, w.lon, 'work', '⚠', `<b>${esc(w.text)}</b><br>${esc(w.title)}`);
}
setInterval(() => { if (nav && nav.edges && Date.now() - (nav.worksT || 0) > 15 * MIN) loadRoadworks(nav); }, MIN);
function ccAt(i) {
  const r = nav?.cc; if (!r || !r.length) return hereCC;
  let c = r[0].cc; for (const x of r) { if (x.i <= i) c = x.cc; else break; } return c;
}
const REF = /^[A-Z]{1,3}[ -]?\d/;          // Straßennummern (A 6, E 50, M 955) bleiben deutsch
let voiceList = [];
const loadVoiceList = () => { try { voiceList = speechSynthesis.getVoices(); } catch {} };
if ('speechSynthesis' in window) { loadVoiceList(); speechSynthesis.addEventListener?.('voiceschanged', loadVoiceList); }
const voiceFor = l => voiceList.find(v => v.lang === l) || voiceList.find(v => v.lang.replace('_', '-').startsWith(l.slice(0, 2)));
function navSegments(text, m) {
  const cc = ccAt(m.begin_shape_index);
  if (!set.sLocalNames || !cc || cc === 'DE' || cc === 'AT') return [{ t: text, l: 'de-DE' }];
  const sg = m.sign || {}, signTx = ['exit_toward_elements', 'exit_name_elements', 'exit_branch_elements'].flatMap(k => (sg[k] || []).map(e => e.text));
  const next = nav?.mans[nav.mans.indexOf(m) + 1];   // Kreisverkehr: Name steht beim nächsten Manöver
  const names = [...new Set([...(m.street_names || []), ...(m.begin_street_names || []), ...(next?.street_names || []), ...signTx])].filter(n => n && n.length > 2 && !REF.test(n)).sort((a, b) => b.length - a.length);
  let segs = [{ t: text, l: 'de-DE' }];
  for (const n of names) {
    const L = langFor(n, cc); if (!L || !voiceFor(L) && voiceList.length) continue;   // keine Stimme für die Sprache: deutsch lassen
    segs = segs.flatMap(sgm => {
      if (sgm.l !== 'de-DE' || !sgm.t.includes(n)) return [sgm];
      const parts = sgm.t.split(n), o = [];
      parts.forEach((pt, i) => { if (pt) o.push({ t: pt, l: 'de-DE' }); if (i < parts.length - 1) o.push({ t: n, l: L }); });
      return o;
    });
  }
  return segs.filter(x => /[\p{L}\d]/u.test(x.t));
}
function sayNav(text, m, kind = 'man') { speakSegs(navSegments(text, m), false, kind); }
let rerouting = false;
async function reroute() {
  if (rerouting || !nav) return; rerouting = true; nav.lastRoute = Date.now();
  info('Neue Route wird berechnet …');
  try {
    const vias = (nav.vias || []).filter(v => !v.passed);
    const plan = await planRoute(me, nav.dest, vias);
    nav = buildNav(plan.trip, nav.dest); nav.how = plan.how; nav.vias = vias; renderVias();
    setLines('route', [nav.pts.map(p => [p.lon, p.lat])]);
    info(''); say('Route neu berechnet.', false);
  } catch (e) { info('Neuberechnung fehlgeschlagen: ' + e.message); }
  rerouting = false;
}

/* ---------- Eigene Wegpunkte: Route so fahren, wie du willst ---------- */
let viaMarkers = [];
function renderVias() {
  viaMarkers.splice(0).forEach(m => m.remove());
  const vs = nav ? (nav.vias || []).filter(v => !v.passed) : [];
  vs.forEach((v, i) => {
    const el = document.createElement('div'); el.className = 'via'; el.textContent = i + 1;
    const m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat([v.lon, v.lat])
      .setPopup(new maplibregl.Popup({ offset: 20 }).setHTML(`<b>Wegpunkt ${i + 1}</b><br>Zum Verschieben gedrückt halten und ziehen.<br><button data-viadel="${i}">Entfernen</button>`))
      .addTo(map);
    m.on('dragend', () => { const p = m.getLngLat(); v.lat = p.lat; v.lon = p.lng; recalcWithVias(); });
    viaMarkers.push(m);
  });
  $('viaClear').hidden = !vs.length;
  $('viaClear').textContent = vs.length === 1 ? '1 Wegpunkt löschen' : vs.length + ' Wegpunkte löschen';
}
// Wegpunkte in Fahrreihenfolge bringen: nach ihrer Lage entlang der aktuellen Route
function orderVias(vias) {
  if (!nav) return vias;
  const pos = v => { let bi = 0, bd = Infinity; for (let i = 0; i < nav.pts.length; i += 2) { const d = dist(v, nav.pts[i]); if (d < bd) { bd = d; bi = i; } } return nav.cum[bi]; };
  return vias.map(v => ({ v, a: pos(v) })).sort((x, y) => x.a - y.a).map(x => x.v);
}
let recalcBusy = false;
async function recalcWithVias(newVia) {
  if (!nav || recalcBusy) return; recalcBusy = true; editTouched = true; follow = false;
  let vias = (nav.vias || []).filter(v => !v.passed);
  if (newVia) vias = orderVias([...vias, newVia]);
  info('Route über deine Wegpunkte wird berechnet …');
  const dest = nav.dest;
  try { await startNav(dest, vias, true); }
  finally { recalcBusy = false; }
}
document.addEventListener('click', e => {
  const d = e.target.closest('[data-viadel]');
  if (d && nav) { const vs = (nav.vias || []).filter(v => !v.passed); vs.splice(+d.dataset.viadel, 1); nav.vias = vs; recalcWithVias(); return; }
  const h = e.target.closest('[data-here]');
  if (h) {
    const p = { lat: +h.dataset.lat, lon: +h.dataset.lon }; pressPopup?.remove();
    if (h.dataset.here === 'via') recalcWithVias(p); else startNav({ ...p, name: h.dataset.name || 'Kartenpunkt' });
  }
});
$('viaClear').addEventListener('click', () => { if (nav) { nav.vias = []; recalcWithVias(); } });
// langes Drücken auf die Karte (Finger) oder Rechtsklick (Computer)
let pressPopup = null, pressTimer = null, pressStart = null;
function offerPoint(ll) {
  pressPopup?.remove();
  const btns = nav
    ? `<button data-here="via" data-lat="${ll.lat}" data-lon="${ll.lng}">Hier entlang fahren</button><button data-here="dest" data-lat="${ll.lat}" data-lon="${ll.lng}">Neues Ziel hier</button>`
    : `<button data-here="dest" data-lat="${ll.lat}" data-lon="${ll.lng}">Ziel hier</button>`;
  pressPopup = new maplibregl.Popup({ offset: 8, closeOnClick: true }).setLngLat(ll).setHTML(`<div class="here">${btns}</div>`).addTo(map);
  if (navigator.vibrate) navigator.vibrate(30);
}
const mc = map.getCanvasContainer();
mc.addEventListener('touchstart', e => {
  if (e.touches.length !== 1) { clearTimeout(pressTimer); return; }
  const t = e.touches[0], r = mc.getBoundingClientRect();
  pressStart = { x: t.clientX, y: t.clientY };
  clearTimeout(pressTimer);
  pressTimer = setTimeout(() => offerPoint(map.unproject([t.clientX - r.left, t.clientY - r.top])), 600);
}, { passive: true });
mc.addEventListener('touchmove', e => { const t = e.touches[0]; if (!pressStart || Math.hypot(t.clientX - pressStart.x, t.clientY - pressStart.y) > 10) clearTimeout(pressTimer); }, { passive: true });
mc.addEventListener('touchend', () => clearTimeout(pressTimer));
map.on('contextmenu', e => offerPoint(e.lngLat));


/* ---------- Gesamtstrecke / Zurück zu GPS ---------- */
function showOverview() {
  if (!nav) return;
  const from = nav.idx || 0, part = nav.pts.slice(from);
  if (me) part.push({ lat: me.lat, lon: me.lon });
  const lats = part.map(p => p.lat), lons = part.map(p => p.lon);
  follow = false;
  map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.fitBounds([[Math.min(...lons), Math.min(...lats)], [Math.max(...lons), Math.max(...lats)]], { padding: { top: 190, bottom: 140, left: 40, right: 70 }, pitch: 0, bearing: 0, duration: 800 });
}
$('overBtn').addEventListener('click', () => {
  if (follow) showOverview(); else { follow = true; followMe(true); }
  viewBtn();
});

/* ---------- Alternative Strecken ---------- */
let altTrips = [], altMarkers = [];
function clearAlts() { altTrips = []; setLines('alts', []); altMarkers.splice(0).forEach(m => m.remove()); const p = $('altPanel'); if (p) p.hidden = true; }
async function showAlternatives() {
  if (!nav || !me) return;
  if ((nav.vias || []).some(v => !v.passed)) { info('Mit eigenen Wegpunkten gibt es keine Alternativen. Lösche die Wegpunkte, um Alternativen zu sehen.'); return; }
  info('Suche alternative Strecken …');
  try {
    const loc0 = { lat: me.lat, lon: me.lon };
    const co = isCar() ? 'auto' : 'truck';
    const o = isCar() ? { use_highways: 1 } : { height: busH(), width: 2.55, length: busL(), weight: busW(), axle_load: 11.5, use_highways: 1, use_tolls: set.sTolls ? 0.5 : 0, use_ferry: set.sFerry ? 0.5 : 0, use_living_streets: 0, use_tracks: 0, exclude_unpaved: true };
    if (set.sAvoidSmall && !isCar()) Object.assign(o, { maneuver_penalty: 40, service_penalty: 90 });
    const j = await valhalla('route', { locations: [loc0, { lat: nav.dest.lat, lon: nav.dest.lon }], costing: co, costing_options: { [co]: o }, alternates: 2, units: 'kilometers', language: 'de-DE', directions_options: { units: 'kilometers', language: 'de-DE' } });
    const trips = [j.trip, ...(j.alternates || []).map(a => a.trip)].filter(Boolean);
    // nur Strecken, die sich von der aktuellen deutlich unterscheiden
    const curRest = nav.time * Math.max(0, nav.total - nav.along) / (nav.total || 1);
    altTrips = trips.filter(t => Math.abs(t.summary.length * 1000 - (nav.total - nav.along)) > 150 || Math.abs(t.summary.time - curRest) > 60);
    clearAltsMarkersOnly();
    if (!altTrips.length) { info('Keine sinnvolle Alternative gefunden – deine Route ist die beste.'); return; }
    setLines('alts', altTrips.map(t => tripGeo(t).pts.map(p => [p.lon, p.lat])));
    const rows = [];
    altTrips.forEach((t, i) => {
      const pts = tripGeo(t).pts, main = nav.pts.filter((_, k) => k % 3 === 0);
      // Schild dort, wo die Alternative am weitesten von deiner Route abweicht (und nicht auf einem anderen Schild)
      let mid = pts[Math.floor(pts.length / 2)], far = -1;
      for (let k = 0; k < pts.length; k += 3) {
        const q = pts[k]; let dm = Infinity;
        for (const r of main) { const d = dist(q, r); if (d < dm) dm = d; }
        if (altMarkers.some(m => { const l = m.getLngLat(); return dist(q, { lat: l.lat, lon: l.lng }) < 700; })) continue;
        if (dm > far) { far = dm; mid = q; }
      }
      const diff = Math.round((t.summary.time - curRest) / 60);
      const L = String(i + 2);
      const el = document.createElement('div'); el.className = 'altNum'; el.textContent = L;
      el.addEventListener('click', ev => { ev.stopPropagation(); chooseAlt(i); });
      altMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([mid.lon, mid.lat]).addTo(map));
      rows.push(`<li><span><b>${L}</b> · ${esc(fmtSpoken(t.summary.time).replace(' Minuten', ' min').replace(' Stunden ', ' h ').replace(' Stunde ', ' h '))} · ${t.summary.length.toFixed(t.summary.length > 10 ? 0 : 1).replace('.', ',')} km · <span class="${diff > 0 ? 'slower' : 'faster'}">${diff > 0 ? '+' + diff : diff} min</span></span><button data-alt="${i}" class="primary">Nehmen</button></li>`);
    });
    const curMin = Math.round(curRest / 60);
    $('altList').innerHTML = `<li><span><b class="cur">1</b> · deine Route · ${curMin} min</span><button data-alt="-1">Behalten</button></li>` + rows.join('');
    $('altPanel').hidden = false;
    // Übersicht über alles
    const all = altTrips.flatMap(t => tripGeo(t).pts).concat(nav.pts.slice(nav.idx));
    follow = false; viewBtn();
    map.setPadding({ top: 0, bottom: 0, left: 0, right: 0 }); map.fitBounds([[Math.min(...all.map(p => p.lon)), Math.min(...all.map(p => p.lat))], [Math.max(...all.map(p => p.lon)), Math.max(...all.map(p => p.lat))]], { padding: { top: 190, bottom: 260, left: 50, right: 90 }, pitch: 0, bearing: 0, duration: 800 });
    info('');
  } catch (e) { info('Alternativen gerade nicht verfügbar: ' + e.message); }
}
function clearAltsMarkersOnly() { altMarkers.splice(0).forEach(m => m.remove()); }
function chooseAlt(i) {
  const t = altTrips[i]; if (!t || !nav) return;
  const dest = nav.dest;
  nav = buildNav(t, dest); nav.how = 'Alternative'; nav.vias = []; nav.lastRoute = Date.now();
  setLines('route', [nav.pts.map(p => [p.lon, p.lat])]);
  clearAlts(); renderVias(); info('');
  say('Alternative Strecke gewählt.', false);
  follow = true; followMe(true); viewBtn();
}
$('altList').addEventListener('click', e => {
  const b = e.target.closest('[data-alt]'); if (!b) return;
  const i = +b.dataset.alt;
  if (i < 0) { clearAlts(); follow = true; followMe(true); viewBtn(); } else chooseAlt(i);
});
$('altBtn').addEventListener('click', () => { if (altTrips.length) { clearAlts(); info(''); } else showAlternatives(); });

/* ---------- Koordinaten ---------- */
function dms(v, pos, neg) { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = ((a - d) * 60 - m) * 60; return `${d}°${String(m).padStart(2, '0')}'${s.toFixed(1).padStart(4, '0')}"${v >= 0 ? pos : neg}`; }
$('posBtn').addEventListener('click', () => {
  if (!me) { info('Noch kein Standort. Tippe zuerst auf „Starten“.'); return; }
  const dec = `${me.lat.toFixed(6)}, ${me.lon.toFixed(6)}`;
  $('posDec').textContent = dec;
  $('posDms').textContent = `${dms(me.lat, 'N', 'S')} ${dms(me.lon, 'E', 'W')}`;
  $('posAcc').textContent = `Genauigkeit ±${Math.round(me.acc || 0)} m · Stand ${fmtTime(me.t || Date.now())}`;
  $('posMaps').href = `https://www.google.com/maps/search/?api=1&query=${me.lat.toFixed(6)},${me.lon.toFixed(6)}`;
  $('posCopy').textContent = 'Koordinaten kopieren';
  $('posDlg').showModal();
});
$('posCopy').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('posDec').textContent); $('posCopy').textContent = 'Kopiert ✓'; }
  catch { const r = document.createRange(); r.selectNodeContents($('posDec')); getSelection().removeAllRanges(); getSelection().addRange(r); $('posCopy').textContent = 'Markiert – jetzt kopieren'; }
});
$('posClose').addEventListener('click', () => $('posDlg').close());
// Koordinaten im Zielfeld erkennen: "53.5503, 9.9937", "53,5503 9,9937", "53°33'01.1"N 9°59'37.3"E"
function parseCoords(q) {
  q = q.trim();
  let m = q.match(/^(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)$/);
  if (m && /[.]/.test(q) || (m && /,\d+\s+\d/.test(q))) {
    const lat = parseFloat(m[1].replace(',', '.')), lon = parseFloat(m[2].replace(',', '.'));
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon };
  }
  const part = '(\\d{1,3})\\s*°\\s*(\\d{1,2}(?:[.,]\\d+)?)?\\s*[\'′]?\\s*(\\d{1,2}(?:[.,]\\d+)?)?\\s*["″]?\\s*([NSEWO])';
  m = q.match(new RegExp('^' + part + '\\s*[,;]?\\s*' + part + '$', 'i'));
  if (m) {
    const val = (d, mi, se, h) => (+d + (parseFloat((mi || '0').replace(',', '.')) || 0) / 60 + (parseFloat((se || '0').replace(',', '.')) / 3600)) * (/[SW]/i.test(h) ? -1 : 1);
    const a = val(m[1], m[2], m[3], m[4]), b = val(m[5], m[6], m[7], m[8]);
    return /[NS]/i.test(m[4]) ? { lat: a, lon: b } : { lat: b, lon: a };
  }
  return null;
}

/* Zielsuche: Photon, Ersatz Nominatim */
async function geocode(q) {
  const c = parseCoords(q);
  if (c) return [{ lat: c.lat, lon: c.lon, name: 'Koordinaten ' + c.lat.toFixed(5) + ', ' + c.lon.toFixed(5), sub: 'Genau diesen Punkt anfahren' }];
  const near = me ? `&lat=${me.lat.toFixed(3)}&lon=${me.lon.toFixed(3)}` : '';
  try {
    const r = await fetch(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lang=de&limit=7${near}`);
    if (!r.ok) throw new Error();
    const j = await r.json();
    return j.features.map(f => {
      const p = f.properties, [lon, lat] = f.geometry.coordinates;
      const line1 = p.name || [p.street, p.housenumber].filter(Boolean).join(' ');
      const line2 = [p.name && p.street ? [p.street, p.housenumber].filter(Boolean).join(' ') : '', [p.postcode, p.city || p.county].filter(Boolean).join(' '), p.country].filter(Boolean).join(', ');
      return { lat, lon, name: line1 || line2, sub: line1 ? line2 : '' };
    });
  } catch {
    const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=7&accept-language=de&q=${encodeURIComponent(q)}`);
    const j = await r.json();
    return j.map(x => ({ lat: +x.lat, lon: +x.lon, name: x.name || x.display_name.split(',')[0], sub: x.display_name }));
  }
}
let destResults = [], destTimer = null;
// Die letzten 3 gewählten Adressen, 72 Stunden lang
const RECENT_TTL = 72 * H;
const recentDests = () => load('recentDest', []).filter(r => Date.now() - r.t < RECENT_TTL).slice(0, 3);
function rememberDest(r) {
  const list = recentDests().filter(x => x.name !== r.name && dist(x, r) > 50);
  list.unshift({ name: r.name, sub: (r.recent ? r.osub : r.sub) || '', lat: r.lat, lon: r.lon, t: Date.now() });
  save('recentDest', list.slice(0, 3));
}
function agoText(t) { const m = Math.round((Date.now() - t) / MIN); return m < 60 ? 'vor ' + Math.max(1, m) + ' min' : 'vor ' + Math.round(m / 60) + ' h'; }
function defaultDest() {
  const today = todayStr();
  const recent = recentDests().map(r => ({ ...r, recent: true, osub: r.sub, sub: '🕘 Zuletzt gesucht · ' + agoText(r.t) + (r.sub ? ' · ' + r.sub : '') }));
  const stops = tour.filter(s => s.date >= today).slice(0, 4).map(s => ({ tour: s, name: s.city + (s.venue ? ' · ' + s.venue : ''), sub: s.addr || 'Tourplan' }));
  destResults = [...recent, ...stops];
  renderDest();
}
function openDest() {
  $('destVeh').textContent = isCar() ? '🚗 PKW – keine Bus-Grenzen' : `${busL()} m lang, ${busH().toFixed(2).replace('.', ',')} m hoch, ${busW()} t`;
  $('destQ').value = ''; defaultDest(); $('destDlg').showModal(); setTimeout(() => $('destQ').focus(), 50);
}
function renderDest() {
  $('destList').innerHTML = destResults.map((r, i) => `<li><button class="dest" data-i="${i}"><span class="t">${esc(r.name)}</span><br><span class="m">${esc(r.sub)}</span></button></li>`).join('');
}
$('destBtn').addEventListener('click', openDest);
$('destCancel').addEventListener('click', () => $('destDlg').close());
$('destQ').addEventListener('input', () => {
  clearTimeout(destTimer);
  const q = $('destQ').value.trim(); if (q.length < 3) { if (!q) defaultDest(); return; }
  destTimer = setTimeout(async () => {
    try { destResults = await geocode(q); renderDest(); if (!destResults.length) $('destList').innerHTML = '<li class="m">Nichts gefunden.</li>'; }
    catch { $('destList').innerHTML = '<li class="m">Suche gerade nicht erreichbar.</li>'; }
  }, 450);
});
$('destForm').addEventListener('submit', e => { e.preventDefault(); $('destQ').dispatchEvent(new Event('input')); });
$('destList').addEventListener('click', async e => {
  const b = e.target.closest('[data-i]'); if (!b) return;
  let r = destResults[+b.dataset.i];
  $('destDlg').close();
  if (r.tour) {
    const q = r.tour.addr || [r.tour.venue, r.tour.city].filter(Boolean).join(', ');
    try { const g = await geocode(q); if (!g.length) throw new Error(); r = g[0]; }
    catch { info('Adresse aus dem Tourplan nicht gefunden: ' + q); return; }
  }
  rememberDest(r);
  showView('map'); startNav({ lat: r.lat, lon: r.lon, name: r.name });
});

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
  layers.traf.clear();
  for (const i of traffic.items) {
    if (!tFilter.has(i.kind)) continue;
    const cls = i.kind === 'parking' ? 'park' : i.kind === 'closure' ? 'closure' : 'warning';
    layers.traf.add(i.lat, i.lon, cls, i.kind === 'parking' ? 'P' : i.kind === 'closure' ? 'X' : i.jam ? 'S' : '!', `<b>${esc(i.title)}</b><br>${esc(i.sub)}${i.delay ? '<br>Verzögerung +' + esc(i.delay) + ' min' : ''}`);
  }
}
$('trafficList').addEventListener('click', e => {
  const b = e.target.closest('[data-show]'); if (!b) return;
  const i = traffic.items.find(x => x.id === b.dataset.show); if (!i) return;
  follow = false; showView('map'); map.jumpTo({ center: [i.lon, i.lat], zoom: 13 });
});
setInterval(() => { if (traffic.roads.length && navigator.onLine) loadTraffic(); }, 5 * MIN);

/* ---------- Lenk- und Ruhezeiten (VO 561/2006, vereinfacht) ---------- */
// Automatik wie beim Fahrtenschreiber: Bus fährt → Fahren, Bus steht 2 min → Andere Arbeit.
// Eine eingetragene Ruhezeit (z. B. als Beifahrer) wird nie automatisch überschrieben.
let mvStart = null, stopStart = null;
function autoDrive(now) {
  if (isCar() || !set.sAutoDrive || !me || now - me.t > 20000) return;      // nur mit frischem GPS
  const v = (me.speed || 0) * 3.6, last = dlog[dlog.length - 1], cur = last?.s;
  if (v > 10) {
    stopStart = null; mvStart ??= me.t;
    if (cur !== 'drive' && now - mvStart >= 8000) setAuto('drive', mvStart, last);       // losgefahren → Fahren (auch aus Andere Arbeit/Pause)
  } else if (v < 4) {
    mvStart = null; stopStart ??= me.t;
    // steht → sofort Pause (wie der Fahrtenschreiber). Hast du selbst „Andere Arbeit“ gedrückt, bleibt das.
    if (cur === 'drive' && now - stopStart >= 10000) setAuto('break', stopStart, last);
  }
}
function setAuto(s, t, last) {
  dlog.push({ t: Math.max(t, last ? last.t + 1000 : 0), s, auto: true }); saveDrive();
  info('Lenkzeit automatisch: ' + SLABEL[s]);
  setTimeout(() => { if ($('mapInfo').textContent.startsWith('Lenkzeit automatisch')) info(''); }, 8000);
}
setInterval(() => autoDrive(Date.now()), 15000);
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
  // Wochenruhe: zusammenhängende Pause/Ruhe ab 24/45/66 h (Einstellung) → Woche und Doppelwoche beginnen neu
  const th = (parseFloat(set.sWeekRest) || 24) * H, rests = weekRests(segs, th);
  const w1 = rests.length ? rests[rests.length - 1].b : (segs[0]?.a ?? now), w0 = rests.length > 1 ? rests[rests.length - 2].b : (segs[0]?.a ?? now);
  return { cont, split, daily, periodStart, cur, week: sumDrive(w1, now), prevWeek: sumDrive(w0, w1), weekStart: w1, dblStart: w0, rests,
    calWeek: sumDrive(mon, now), calPrev: sumDrive(lastMon, mon) };
}
function weekRests(segs, th) {
  const out = []; let a = null, b = null;
  for (const g of segs) {
    if (g.s === 'rest' || g.s === 'break') { if (a == null) a = g.a; b = g.b; }
    else { if (a != null && b - a >= th) out.push({ a, b }); a = null; }
  }
  if (a != null && b - a >= th) out.push({ a, b, open: true });
  return out;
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
  const wr = set.sWeekRest || '24';
  html += bar('Wochenlenkzeit', c.week, 56 * H, `Seit der letzten Wochenruhe (ab ${wr} h) am ${fmtDay(c.weekStart)} ${fmtTime(c.weekStart)}, höchstens 56 h. Kalenderwoche (ab Montag): ${fmtDur(c.calWeek)}.`);
  html += bar('Doppelwoche', c.week + c.prevWeek, 90 * H, `Seit der Wochenruhe davor (${fmtDay(c.dblStart)}), höchstens 90 h (Woche davor: ${fmtDur(c.prevWeek)}). Kalender-Doppelwoche: ${fmtDur(c.calWeek + c.calPrev)}.`);
  $('dBars').innerHTML = html;
  $('dLog').innerHTML = dlog.slice(-40).reverse().map(e => `<li><span class="t">${SLABEL[e.s]}${e.auto ? ' <small class="muted">(automatisch)</small>' : ''}</span>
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

/* ---------- Schichtbericht per E-Mail, 28 Tage aufbewahren ---------- */
const pad2 = n => String(n).padStart(2, '0');
const dStr = t => { const d = new Date(t); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`; };
const tStr = t => { const d = new Date(t); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
function driveReport(from, to, title) {
  const segs = dlog.map((e, i) => ({ s: e.s, a: e.t, b: dlog[i + 1]?.t ?? Date.now() })).filter(g => g.b > from && g.a < to).map(g => ({ ...g, a: Math.max(g.a, from), b: Math.min(g.b, to) }));
  const sum = { drive: 0, work: 0, break: 0, rest: 0 }; for (const g of segs) sum[g.s] = (sum[g.s] || 0) + g.b - g.a;
  const days = new Map();
  for (const g of segs) {
    let a = g.a;
    while (a < g.b) { const d0 = new Date(a); d0.setHours(24, 0, 0, 0); const e = Math.min(g.b, d0.getTime()), k = dStr(a);
      const o = days.get(k) || { drive: 0, work: 0, break: 0, rest: 0 }; o[g.s] += e - a; days.set(k, o); a = e; }
  }
  let t = `${title}\nZeitraum: ${dStr(from)} ${tStr(from)} – ${dStr(to)} ${tStr(to)}\n\n`;
  t += `SUMME\nLenkzeit: ${fmtDur(sum.drive)}\nAndere Arbeit: ${fmtDur(sum.work)}\nPausen: ${fmtDur(sum.break)}\nRuhezeit: ${fmtDur(sum.rest)}\n\n`;
  t += 'PRO TAG (Lenkzeit / Arbeit / Pause / Ruhe)\n';
  for (const [k, o] of days) t += `${k}: ${fmtDur(o.drive)} / ${fmtDur(o.work)} / ${fmtDur(o.break)} / ${fmtDur(o.rest)}\n`;
  t += '\nPROTOKOLL\n';
  for (const g of segs) t += `${dStr(g.a)} ${tStr(g.a)}–${tStr(g.b)}  ${SLABEL[g.s]} (${fmtDur(g.b - g.a)})\n`;
  t += '\nErstellt mit Nightliner Copilot. Verbindlich ist der Fahrtenschreiber.';
  return t;
}
function mailReport(subject, body) {
  const to = (set.sMail || '').trim();
  if (!to) { showView('drive'); $('sMail').focus(); alert('Bitte zuerst unter Lenkzeit deine E-Mail-Adresse eintragen.'); return false; }
  // E-Mail-Programm öffnet sich mit fertigem Bericht – nur noch auf „Senden“ tippen
  const url = 'mailto:' + encodeURIComponent(to) + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body.length > 60000 ? body.slice(0, 60000) + '\n…' : body);
  if (window.__mailHook) window.__mailHook(url); else location.href = url;
  return true;
}
function sendWeek(dbl) {
  const c = calcDrive(), from = dbl ? c.dblStart : c.weekStart, now = Date.now();
  return mailReport(`Lenkzeit ${dbl ? 'Doppelwoche' : 'Woche'} ${dStr(from)} – ${dStr(now)}`, driveReport(from, now, dbl ? 'DOPPELWOCHEN-BERICHT' : 'WOCHEN-BERICHT'));
}
$('sendWeek').addEventListener('click', () => sendWeek(false));
$('sendDbl').addEventListener('click', () => sendWeek(true));
// Hinweis-Karte: Bericht senden (ein Tipp), danach ggf. alte Protokolle löschen
function mailCard(text, onSend) {
  const el = $('mailCard'); $('mailTxt').textContent = text; el.hidden = false;
  $('mailGo').onclick = () => { if (onSend()) el.hidden = true; };
  $('mailLater').onclick = () => { el.hidden = true; };
}
function mailCheck() {
  if (isCar()) return;
  if (!set.sMailAuto || !dlog.length) return;
  const st = load('mailState', {}), now = Date.now();
  // 1) Wochenruhe gerade zu Ende → Bericht der abgeschlossenen (Doppel-)Woche
  const segs = dlog.map((e, i) => ({ s: e.s, a: e.t, b: dlog[i + 1]?.t ?? now }));
  const rests = weekRests(segs, (parseFloat(set.sWeekRest) || 24) * H).filter(r => !r.open);
  const last = rests[rests.length - 1];
  if (last && st.week !== last.a && now - last.b < 7 * 24 * H) {
    const prev = rests[rests.length - 2], from = prev ? prev.b : segs[0].a, from2 = rests[rests.length - 3]?.b ?? from;
    mailCard(`Wochenruhe erkannt (${fmtDur(last.b - last.a)}). Wochen- und Doppelwochen-Zeit stehen wieder auf 0. Bericht der letzten Woche an ${set.sMail || 'deine E-Mail'} senden?`, () => {
      const body = driveReport(from, last.a, 'WOCHEN-BERICHT') + '\n\n\n' + driveReport(from2, last.a, 'DOPPELWOCHEN-BERICHT');
      if (!mailReport(`Lenkzeit Woche ${dStr(from)} – ${dStr(last.a)}`, body)) return false;
      st.week = last.a; save('mailState', st); return true;
    });
    $('mailLater').onclick = () => { $('mailCard').hidden = true; st.week = last.a; save('mailState', st); };
    return;
  }
  // 2) Protokolle älter als 28 Tage → erst senden, dann löschen
  const cut = now - 28 * 24 * H;
  if (dlog.length > 1 && dlog[1].t < cut && st.purgeAsk !== new Date().toDateString()) {
    const old = dlog.filter(e => e.t < cut);
    mailCard(`${old.length} Protokoll-Einträge sind älter als 28 Tage. Bericht an ${set.sMail || 'deine E-Mail'} senden und danach löschen?`, () => {
      if (!mailReport(`Lenkzeit-Archiv bis ${dStr(cut)}`, driveReport(dlog[0].t, cut, 'ARCHIV (älter als 28 Tage)'))) return false;
      const keep = dlog.filter(e => e.t >= cut), lastOld = old[old.length - 1];
      dlog = [{ ...lastOld, t: cut }, ...keep];        // laufenden Status behalten
      saveDrive(); st.purgeAsk = new Date().toDateString(); save('mailState', st); return true;
    });
    $('mailLater').onclick = () => { $('mailCard').hidden = true; st.purgeAsk = new Date().toDateString(); save('mailState', st); };
  }
}
setTimeout(mailCheck, 4000); setInterval(mailCheck, 10 * MIN);
// Pausen-Vorschlag zur Essenszeit, wenn du schon länger fährst
let mealSaid = '';
const MEAL = [
  'Hey, hast du nicht Bock auf ’ne Pause? Wär doch Zeit für was zu essen.',
  'Mein Magen knurrt schon für dich. Wie wär’s mit ’ner Pause und was Warmem?',
  'Kleiner Tipp vom Beifahrer: Essenszeit! Der nächste Rastplatz gehört dir.',
  'Du fährst schon ’ne Weile. Kurz anhalten, was essen, Beine vertreten?'
];
setInterval(() => {
  if (!set.sMeal || isCar()) return;
  const c = calcDrive(); if (c.cur?.s !== 'drive' || c.cont < 1.5 * H) return;
  const d = new Date(), hm = d.getHours() + d.getMinutes() / 60;
  const slot = hm >= 11.75 && hm < 13.5 ? 'mittag' : hm >= 18 && hm < 20 ? 'abend' : hm >= 0.5 && hm < 2 ? 'nacht' : '';
  const key = slot && d.toDateString() + slot;
  if (key && key !== mealSaid) { mealSaid = key; beep(1); say(rot(MEAL), false); }
}, 60e3);
// Warnung bei Lenkzeit: 15 und 0 Minuten vor Pausenpflicht
let lastDriveWarn = '';
setInterval(() => {
  if (isCar()) return;
  const c = calcDrive(); if (c.cur?.s !== 'drive') return;
  const left = 4.5 * H - c.cont, key = left <= 0 ? '0' : left <= 15 * MIN ? '15' : '';
  if (key && key !== lastDriveWarn) { lastDriveWarn = key; beep(2); say(key === '0' ? 'Lenkzeit erreicht. Pause einlegen. Hast du nicht Bock, was essen zu gehen?' : 'In 15 Minuten ist eine Pause fällig. Halt schon mal Ausschau nach einem Rastplatz.'); }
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
        <button data-navt="${esc(s.id)}" class="navt">Bus-Navi</button>
        <a href="https://www.google.com/maps/dir/?api=1&destination=${dest}" target="_blank" rel="noopener">Google Maps</a>
        <a href="https://waze.com/ul?q=${dest}&navigate=yes" target="_blank" rel="noopener">Waze</a>
        <button data-delt="${esc(s.id)}">Löschen</button>
      </div></li>`;
  }).join('') || '<li class="m">Noch keine Stopps. Trag oben deine Tour ein.</li>';
  $('tJson').value = JSON.stringify(tour);
}
$('tList').addEventListener('click', e => { const id = e.target.dataset?.delt; if (id) { tour = tour.filter(s => s.id !== id); saveTour(); } });
$('tList').addEventListener('click', async e => {
  const id = e.target.dataset?.navt; if (!id) return;
  const st = tour.find(x => x.id === id); if (!st) return;
  const q = st.addr || [st.venue, st.city].filter(Boolean).join(', ');
  showView('map'); info('Suche ' + q + ' …');
  if (st.lat) { startNav({ lat: st.lat, lon: st.lon, name: st.venue || st.city }); return; }
  try { const g = await geocode(q); if (!g.length) throw new Error(); startNav({ lat: g[0].lat, lon: g[0].lon, name: st.city }); }
  catch { info('Adresse nicht gefunden: ' + q); }
});
$('tCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('tJson').value); $('tCopy').textContent = 'Kopiert'; } catch { $('tJson').select(); } });
$('tImport').addEventListener('click', () => {
  try { const d = JSON.parse($('tJson').value); if (Array.isArray(d)) { tour = d.filter(s => s && s.date && s.city).map(s => ({ id: s.id || 's' + Math.random().toString(36).slice(2), date: String(s.date), time: String(s.time || ''), city: String(s.city), venue: String(s.venue || ''), addr: String(s.addr || ''), notes: String(s.notes || '') , lat: +s.lat || null, lon: +s.lon || null, show: !!s.show})); saveTour(); $('tImport').textContent = 'Übernommen'; } }
  catch { $('tImport').textContent = 'Ungültiger Text'; }
});

/* ---------- Tourdaten erkennen (eingefügter Text) ---------- */
const MON = { jan: 1, januar: 1, january: 1, feb: 2, februar: 2, february: 2, mär: 3, mrz: 3, märz: 3, maerz: 3, mar: 3, march: 3, apr: 4, april: 4, mai: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, okt: 10, oct: 10, oktober: 10, october: 10, nov: 11, november: 11, dez: 12, dec: 12, dezember: 12, december: 12 };
const WD = /\b(mo|di|mi|do|fr|sa|so|mon|tue|wed|thu|fri|sat|sun|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b\.?,?/gi;
const JUNK = /^(tickets?|ticket kaufen|tickets kaufen|mehr|more|info|infos|details|ausverkauft|sold out|event|events|konzert|konzerte|concert|concerts|termine|tourdaten|tour dates|bevorstehende? (veranstaltungen|events)|upcoming events|heute|morgen|\d+ (weitere|more).*|vip|rsvp|interessiert|interested|teilen|share|alle anzeigen|show all|ticketmaster|eventim|live nation|\S+\.(de|com|at|ch)|ab \d+.*€|€.*)$/i;
function tourBlocks(text, band) {
  // Google & Co.: Datum, Halle und Stadt stehen oft auf mehreren Zeilen → zu einer Zeile zusammenfügen
  const monRe = Object.keys(MON).sort((a, b) => b.length - a.length).join('|');
  const isDate = l => /\b20\d\d-\d{1,2}-\d{1,2}\b|\b\d{1,2}\.\s?\d{1,2}\.|\b\d{1,2}\/\d{1,2}\b/.test(l) || new RegExp('\\b\\d{1,2}\\.?\\s(' + monRe + ')\\b|\\b(' + monRe + ')\\.?\\s\\d{1,2}\\b', 'i').test(l);
  const onlyMon = l => new RegExp('^(' + monRe + ')\\.?$', 'i').test(l), onlyNum = l => /^\d{1,2}\.?$/.test(l), onlyWd = l => l.replace(WD, '').trim() === '';
  const bn = (band || '').toLowerCase().trim();
  let L = text.split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(l => l && !JUNK.test(l) && l.toLowerCase() !== bn);
  // „Mai“ + „29“ (Kalenderblatt) → „29. Mai“
  const M = [];
  for (let i = 0; i < L.length; i++) {
    if (onlyMon(L[i]) && onlyNum(L[i + 1] || '')) { M.push(L[i + 1].replace('.', '') + '. ' + L[i]); i++; }
    else if (onlyNum(L[i]) && onlyMon(L[i + 1] || '')) { M.push(L[i].replace('.', '') + '. ' + L[i + 1]); i++; }
    else if (onlyWd(L[i])) continue;
    else M.push(L[i]);
  }
  const out = []; let cur = null;
  for (const l of M) {
    if (isDate(l)) { if (cur) out.push(cur); cur = l; }
    else if (cur != null) { if (/^([01]?\d|2[0-3])[:.][0-5]\d/.test(l)) cur += ' ' + l; else if ((cur.match(/ \| /g) || []).length < 2) cur += ' | ' + l; }
  }
  if (cur) out.push(cur);
  return out;
}
function parseTour(text, startStr, band) {
  const out = []; let yr = +(startStr || todayStr()).slice(0, 4), lastM = +(startStr || todayStr()).slice(5, 7);
  const monRe = Object.keys(MON).sort((a, b) => b.length - a.length).join('|');
  for (let line of tourBlocks(text, band)) {
    if (band) line = line.replace(new RegExp(band.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'ig'), ' ');
    line = line.replace(/\s+/g, ' ').trim(); if (line.length < 5) continue;
    let d = null, m = null, y = null, mt;
    if ((mt = line.match(/\b(20\d\d)-(\d{1,2})-(\d{1,2})\b/))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; }
    else if ((mt = line.match(/\b(\d{1,2})\.\s?(\d{1,2})\.(?:\s?(\d{2,4}))?/))) { d = +mt[1]; m = +mt[2]; y = mt[3] ? +mt[3] : null; }
    else if ((mt = line.match(new RegExp('\\b(\\d{1,2})\\.?\\s(' + monRe + ')\\.?(?:\\s(\\d{4}))?', 'i')))) { d = +mt[1]; m = MON[mt[2].toLowerCase()]; y = mt[3] ? +mt[3] : null; }
    else if ((mt = line.match(new RegExp('\\b(' + monRe + ')\\.?\\s(\\d{1,2})(?:st|nd|rd|th)?,?(?:\\s(\\d{4}))?', 'i')))) { m = MON[mt[1].toLowerCase()]; d = +mt[2]; y = mt[3] ? +mt[3] : null; }
    else if ((mt = line.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/))) { d = +mt[1]; m = +mt[2]; y = mt[3] ? +mt[3] : null; }
    if (!d || !m || m > 12 || d > 31) continue;
    if (y && y < 100) y += 2000;
    if (!y) { if (m < lastM - 2) yr++; y = yr; } else yr = y;
    lastM = m;
    const tm = line.replace(mt[0], ' ').match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\s?(uhr|h)?\b/i);
    let rest = line.replace(mt[0], ' ');
    if (tm) rest = rest.replace(tm[0], ' ');
    rest = rest.replace(WD, ' ').replace(/\b(tickets?|ausverkauft|sold out|info|mehr|more|buy|kaufen|vip|zusatzshow|neu|new)\b/gi, ' ')
      .replace(/^[\s\-–—|•·,:@]+|[\s\-–—|•·,:@]+$/g, '').trim();
    if (!rest) continue;
    let parts = rest.split(/\s*(?:[|•·–—@\t]|\s-\s|,)\s*/).map(x => x.trim()).filter(Boolean);
    const CTRY = /^(de|at|ch|nl|be|fr|it|pl|cz|dk|se|no|uk|gb|es|lu|d|a|deutschland|germany|österreich|austria|schweiz|switzerland|suisse|frankreich|france|niederlande|netherlands|holland|belgien|belgium|italien|italy|italia|spanien|spain|españa|polen|poland|tschechien|czechia|czech republic|dänemark|denmark|schweden|sweden|norwegen|norway|großbritannien|united kingdom|england|luxemburg|luxembourg|ungarn|hungary|portugal|kroatien|croatia|slowenien|slovenia|finnland|finland|irland|ireland|usa|united states)$/i;
    parts = parts.filter(x => !(CTRY.test(x) || /^\(?[A-Z]{2}\)?$/.test(x)) || parts.length < 2);
    let city = parts[0] || '', venue = parts.slice(1).join(', ');
    // „Venue, Stadt“: steht ein typisches Hallenwort vorne, tauschen
    if (/halle|arena|club|hall|theater|theatre|stadion|stadium|stade|stadio|festival|park|palladium|garage|werk|fabrik|zenith|kulturzentrum|live|music|tempodrom|festhalle|huxleys|columbia|batschkapp|kantine|muffathalle|docks/i.test(city) && venue) [city, venue] = [venue.split(',').pop().trim(), [city, ...venue.split(',').slice(0, -1)].join(', ').replace(/,\s*$/, '')];
    city = city.replace(/\s*\((?:[A-Z]{1,3})\)$/, '');
    out.push({ date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, time: tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : '', city, venue });
  }
  const from = startStr || '';
  return out.filter(x => x.date >= from).sort((a, b) => a.date.localeCompare(b.date));
}
let tFound = [];
$('tfStart').value = todayStr();
$('tfSearch').addEventListener('click', () => {
  const n = $('tfName').value.trim(); if (!n) { $('tfName').focus(); return; }
  window.open('https://www.google.com/search?q=' + encodeURIComponent(n + ' Tour ' + ($('tfStart').value || todayStr()).slice(0, 4) + ' Tourdaten'), '_blank', 'noopener');
});
$('tfParse').addEventListener('click', () => {
  tFound = parseTour($('tfText').value, $('tfStart').value, $('tfName').value.trim());
  if (!tFound.length) { $('tfRes').innerHTML = '<li class="m">Keine Termine erkannt. Jede Zeile braucht ein Datum, z. B. „14.03. Köln – Palladium“.</li>'; return; }
  $('tfRes').innerHTML = `<li class="m"><b>${tFound.length} Termine erkannt.</b> Bitte kurz prüfen. Stadt und Venue kannst du direkt ändern.</li>` + tFound.map((x, i) => `<li class="tfRow"><label class="sw"><input type="checkbox" data-tf="${i}" checked> <b>${esc(new Date(x.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: '2-digit' }))}${x.time ? ' · ' + x.time : ''}</b></label>
    <div class="row2"><input data-tfc="${i}" value="${esc(x.city)}" placeholder="Stadt"><input data-tfv="${i}" value="${esc(x.venue)}" placeholder="Venue"></div></li>`).join('') + '<li><button id="tfAdd" class="primary">✓ In den Tourplan übernehmen</button></li>';
});
$('tfRes').addEventListener('click', async e => {
  if (e.target.id !== 'tfAdd') return;
  const btn = e.target, pick = [];
  document.querySelectorAll('[data-tf]').forEach(cb => { if (cb.checked) { const i = +cb.dataset.tf; pick.push({ ...tFound[i], city: document.querySelector(`[data-tfc="${i}"]`).value.trim(), venue: document.querySelector(`[data-tfv="${i}"]`).value.trim() }); } });
  btn.disabled = true; let n = 0, miss = [];
  const tn = $('tfName').value.trim();
  for (const x of pick) {
    if (!x.city || tour.some(s => s.date === x.date && s.city === x.city)) continue;
    btn.textContent = `Suche Adressen … ${n + 1}/${pick.length}`;
    let g = [];
    for (let k = 0; k < 2 && !g.length; k++) {
      if (k) await new Promise(r => setTimeout(r, 1500));
      try { g = await geocode([x.venue, x.city].filter(Boolean).join(', ')); } catch {}
      if (!g.length && x.venue) try { g = await geocode(x.city); } catch {}
    }
    if (!g.length) miss.push(x.city);
    tour.push({ id: 's' + Date.now() + n, date: x.date, time: x.time || '20:00', city: x.city, venue: x.venue, addr: g[0] ? [g[0].name, g[0].sub].filter(Boolean).join(', ') : '', notes: (tn ? tn + ' · ' : '') + 'Konzert' + (x.time ? ' ' + x.time + ' Uhr' : ''), lat: g[0]?.lat ?? null, lon: g[0]?.lon ?? null, show: true });
    n++;
  }
  saveTour();
  $('tfRes').innerHTML = `<li class="m">✓ ${n} Konzerte im Tourplan. Nach jedem Konzert lädt die App die Route zum nächsten.${miss.length ? '<br>⚠ Ort nicht gefunden: ' + esc(miss.join(', ')) + ' (bitte Adresse unten ergänzen)' : ''}</li>`;
});

// Nach dem Konzert: Route zum nächsten Stopp in die Navigation
let tourAuto = load('tourAuto', {}), tourMove = 0;
function showEnd(s) { const t = new Date(s.date + 'T' + (s.time || '20:00')).getTime(); return t + 3 * H; }   // Konzert + ca. 3 h (Show, Abbau)
function tourCheck() {
  if (!set.sTourAuto || nav) return;
  const now = Date.now(), list = [...tour].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  for (let i = 0; i < list.length - 1; i++) {
    const s = list[i], nx = list[i + 1];
    if (!s.show && !s.time) continue;
    const end = showEnd(s); if (now < end || now > end + 20 * H || tourAuto[s.id]) continue;
    const go = async () => {
      tourAuto[s.id] = true; save('tourAuto', tourAuto); $('tourCard').hidden = true;
      let p = nx.lat ? { lat: nx.lat, lon: nx.lon } : null;
      if (!p) { try { const g = await geocode(nx.addr || [nx.venue, nx.city].filter(Boolean).join(', ')); if (g.length) p = { lat: g[0].lat, lon: g[0].lon }; } catch {} }
      if (!p) { info('Nächster Stopp nicht gefunden: ' + nx.city); return; }
      showView('map'); startNav({ ...p, name: nx.venue || nx.city });
      say(`Gute Show! Route nach ${nx.city} ist geladen.`, false);
    };
    $('tourTxt').textContent = `🎸 Konzert in ${s.city} ist vorbei. Nächster Stopp: ${nx.city}${nx.venue ? ' · ' + nx.venue : ''} (${new Date(nx.date + 'T12:00').toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })}${nx.time ? ', ' + nx.time : ''}).`;
    $('tourGo').onclick = go; $('tourNo').onclick = () => { tourAuto[s.id] = true; save('tourAuto', tourAuto); $('tourCard').hidden = true; };
    $('tourCard').hidden = false;
    // fährt der Bus los (20 s über 10 km/h), Route automatisch laden
    if (me && (me.speed || 0) * 3.6 > 10 && now - me.t < 20000) { if (!tourMove) tourMove = now; else if (now - tourMove > 20000) go(); } else tourMove = 0;
    return;
  }
  $('tourCard').hidden = true;
}
setInterval(tourCheck, 10000); setTimeout(tourCheck, 3000);

/* ---------- Start ---------- */
speedUpdate(); renderCams(); renderReports(); renderTraffic(); renderTour(); renderDrive();
if (traffic.roads.length && Date.now() - traffic.t > 5 * MIN) loadTraffic();
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

// Für Tests: window.__nl erlaubt das Einspeisen einer Position

/* ---------- Alles exportieren / importieren (z. B. vom iPhone aufs iPad) ---------- */
const SKIP_KEYS = new Set(['nl.cams', 'nl.traffic', 'nl.osmStatus']);   // Zwischenspeicher, lädt jedes Gerät selbst
function backupSummary(items) {
  const get = k => { try { return JSON.parse(items['nl.' + k] || 'null'); } catch { return null; } };
  const parts = [];
  if (get('settings')) parts.push('Einstellungen');
  const d = get('drivelog'); if (d?.length) parts.push(d.length + (d.length === 1 ? ' Lenkzeit-Eintrag' : ' Lenkzeit-Einträge'));
  const t = get('tour'); if (t?.length) parts.push(t.length + (t.length === 1 ? ' Tour-Stopp' : ' Tour-Stopps'));
  const r = get('reports'); if (r?.length) parts.push(r.length + (r.length === 1 ? ' Meldung' : ' Meldungen'));
  return parts.join(', ') || 'keine Daten';
}
$('allExport').addEventListener('click', async () => {
  const items = {};
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith('nl.') && !SKIP_KEYS.has(k)) items[k] = localStorage.getItem(k); }
  const json = JSON.stringify({ app: 'nightliner-copilot', v: 1, t: Date.now(), items });
  const name = 'nightliner-daten-' + todayStr() + '.json';
  const file = new File([json], name, { type: 'application/json' });
  const download = () => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name;
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  };
  $('allState').textContent = 'Gesichert: ' + backupSummary(items) + '.';
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) await navigator.share({ files: [file], title: 'Nightliner Daten' });
    else download();
  } catch (e) { if (e.name !== 'AbortError') download(); }
});
$('allImportBtn').addEventListener('click', () => $('allImport').click());
$('allImport').addEventListener('change', async () => {
  const f = $('allImport').files[0]; $('allImport').value = '';
  if (!f) return;
  try {
    const d = JSON.parse(await f.text());
    if (d.app !== 'nightliner-copilot' || !d.items || typeof d.items !== 'object') throw new Error('keine Nightliner-Datei');
    const items = Object.fromEntries(Object.entries(d.items).filter(([k, v]) => k.startsWith('nl.') && !SKIP_KEYS.has(k) && typeof v === 'string'));
    const when = new Date(d.t).toLocaleString('de-DE', { dateStyle: 'short', timeStyle: 'short' });
    if (!confirm(`Daten vom ${when} übernehmen?\n\n${backupSummary(items)}\n\nDie bisherigen Daten auf diesem Gerät werden ersetzt.`)) return;
    for (const k of Object.keys(localStorage)) if (k.startsWith('nl.') && !SKIP_KEYS.has(k)) localStorage.removeItem(k);
    for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
    $('allState').textContent = 'Übernommen. App startet neu …';
    setTimeout(() => location.reload(), 800);
  } catch (e) { $('allState').textContent = 'Import nicht möglich: ' + e.message + '. Bitte die Datei „nightliner-daten-….json“ wählen.'; }
});
$('voiceBtn').addEventListener('click', () => setVoiceMode({ full: 'tone', tone: 'text', text: 'full' }[voiceMode]));
$('voiceBtn').textContent = VMODES[voiceMode].icon;

/* ---------- Ruhige Ansicht beim Navigieren: Nebensachen erst nach Tippen auf die Karte ---------- */
let uiTimer = null;
function showUi(ms = 8000) {
  if (!document.body.classList.contains('navigating')) return;
  const was = document.body.classList.contains('ui-show');
  document.body.classList.add('ui-show');
  if (!was) setTimeout(() => map.resize(), 0);
  clearTimeout(uiTimer);
  uiTimer = setTimeout(hideUi, ms);
}
function hideUi() {
  if (!$('altPanel').hidden || document.querySelector('dialog[open]')) { uiTimer = setTimeout(hideUi, 4000); return; }   // Auswahl offen: noch nicht ausblenden
  if (document.body.classList.contains('ui-show')) { document.body.classList.remove('ui-show'); setTimeout(() => map.resize(), 0); }
}
map.on('click', e => {
  if (!document.body.classList.contains('navigating')) return;
  const tg = e.originalEvent?.target; if (tg?.closest?.('.maplibregl-marker') && !tg.closest('.me')) return;     // Tipp auf Blitzer/Schild: nur dessen Info
  if (document.body.classList.contains('ui-show')) hideUi(); else showUi();
});
// Wer die Knöpfe benutzt, bekommt mehr Zeit
for (const id of ['sideBar', 'mapBar', 'navBanner', 'tabs', 'top', 'altPanel']) $(id)?.addEventListener('pointerdown', () => { if (document.body.classList.contains('ui-show')) showUi(); });
new MutationObserver(() => { if (!document.body.classList.contains('navigating')) { clearTimeout(uiTimer); if (document.body.classList.contains('ui-show')) { document.body.classList.remove('ui-show'); } setTimeout(() => map.resize(), 0); } })
  .observe(document.body, { attributes: true, attributeFilter: ['class'] });
let uiHintShown = false;
window.__nl = { parseTour: (t, f, b) => parseTour(t, f, b), tourCheck: () => tourCheck(), setTour: t => { tour = t; saveTour(); }, map, parseCoords, showAlternatives, chooseAlt, alts: () => altTrips, recalcWithVias, offerPoint, planRoute, checkBusRoute, wayProblem, startNav, stopNav, nav: () => nav, onPos, checkWarnings, calcDrive, driveReport, mailCheck, setLog: l => { dlog = l; saveDrive(); }, hillUpdate, speedUpdate, neuralSpeak, readyIds, warmNeural, loadHills, loadParking, parkUpdate, buddy, showUi, hideUi, setSections: a => { sections = a; }, sec: () => sec, computePlan, tAt, navStats: () => navStats, speakSegs, quipFor, daypart, setVoiceMode, laneHint, tightReason, loadLanes, loadTurnChecks, edgeAtIdx, computeCurves, loadRoadworks, hazards, navSegments, ccAt, loadCountries, autoDrive, dlog: () => dlog, state: () => ({ me, cams, restr, reports, traffic }), setCams: c => { cams = c; renderCams(); }, setRestr: r => { restr = r; renderRestrictions(); } };


/* ---------- PKW-Modus: Lenkzeit aus, Essen auf der Karte ---------- */
function vehicleUi() {
  document.body.classList.toggle('car', isCar());
  if (isCar() && $('v-drive').classList.contains('active')) showView('map');
  foodRefresh(true);
  bus3d();
}
const FOOD_KEY = t => {
  const b = (t.brand || t.name || '').toLowerCase(), c = (t.cuisine || '').toLowerCase();
  if (/mcdonald/.test(b)) return { e: '🍔', k: 'mc', n: "McDonald's" };
  if (/burger king/.test(b)) return { e: '👑', k: 'bk', n: 'Burger King' };
  if (/kfc|kentucky/.test(b)) return { e: '🍗', k: 'kfc', n: 'KFC' };
  if (/pizza/.test(c) || /pizz/.test(b)) return { e: '🍕', k: 'pizza', n: 'Pizzeria' };
  if (/kebab|d[öo]ner|turkish/.test(c) || /d[öo]ner|kebab/.test(b)) return { e: '🥙', k: 'doener', n: 'Döner' };
  return null;
};
const foodCache = new Map(); let foodMarkers = [], foodBusy = false, foodTimer = null;
function foodTiles() {
  const b = map.getBounds(), T = 0.05, out = [];
  for (let la = Math.floor(b.getSouth() / T); la <= Math.floor(b.getNorth() / T); la++)
    for (let lo = Math.floor(b.getWest() / T); lo <= Math.floor(b.getEast() / T); lo++) out.push([la, lo]);
  return out.length > 16 ? null : out.map(([la, lo]) => ({ id: la + ':' + lo, s: la * T, w: lo * T, n: (la + 1) * T, e: (lo + 1) * T }));
}
async function foodRefresh(force) {
  foodMarkers.splice(0).forEach(m => m.remove());
  if (!isCar() || !set.sFood || map.getZoom() < 12.5) return;
  const tiles = foodTiles(); if (!tiles) return;
  const need = tiles.filter(t => !foodCache.has(t.id));
  if (need.length && !foodBusy) {
    foodBusy = true;
    try {
      const s = Math.min(...need.map(t => t.s)), w = Math.min(...need.map(t => t.w)), n = Math.max(...need.map(t => t.n)), e = Math.max(...need.map(t => t.e));
      const bb = `(${s},${w},${n},${e})`;
      const q = `[out:json][timeout:20];(nwr["amenity"~"fast_food|restaurant"]["brand"~"McDonald|Burger King|KFC",i]${bb};nwr["amenity"~"fast_food|restaurant"]["cuisine"~"pizza|kebab|doner|döner",i]${bb};nwr["amenity"~"fast_food|restaurant"]["name"~"pizz|döner|doner|kebab",i]${bb};);out center tags 400;`;
      const { j } = await overpass(q);
      for (const t of need) foodCache.set(t.id, []);
      for (const el of j.elements) {
        const lat = el.lat ?? el.center?.lat, lon = el.lon ?? el.center?.lon, tg = el.tags || {}, f = FOOD_KEY(tg); if (!f || lat == null) continue;
        const id = Math.floor(lat / 0.05) + ':' + Math.floor(lon / 0.05); if (!foodCache.has(id)) continue;
        foodCache.get(id).push({ lat, lon, f, name: tg.name || f.n, hours: tg.opening_hours || '', drive: tg.drive_through === 'yes', web: tg.website || tg['contact:website'] || '' });
      }
    } catch (e) { foodBusy = false; clearTimeout(foodTimer); foodTimer = setTimeout(foodRefresh, 6000); return; } finally { foodBusy = false; }
  }
  if (!isCar() || !set.sFood) return;
  const c = map.getCenter(), ref = { lat: c.lat, lon: c.lng }, chain = x => ['mc', 'bk', 'kfc'].includes(x.f.k);
  const all = tiles.flatMap(t => foodCache.get(t.id) || []).sort((a, b) => dist(ref, a) - dist(ref, b));
  const list = [...all.filter(chain).slice(0, 25), ...all.filter(x => !chain(x)).slice(0, 45)];
  for (const x of list) {
    const el = document.createElement('div'); el.className = 'food food-' + x.f.k; el.textContent = x.f.e;
    const pop = `<b>${esc(x.f.e + ' ' + x.name)}</b>${x.hours ? '<br>🕒 ' + esc(x.hours) : ''}${x.drive ? '<br>🚗 Drive-in' : ''}<div class="here"><button data-here="dest" data-name="${esc(x.name)}" data-lat="${x.lat}" data-lon="${x.lon}">Hinfahren</button>${nav ? `<button data-here="via" data-lat="${x.lat}" data-lon="${x.lon}">Als Zwischenstopp</button>` : ''}</div>`;
    foodMarkers.push(new maplibregl.Marker({ element: el }).setLngLat([x.lon, x.lat]).setPopup(new maplibregl.Popup({ offset: 16, maxWidth: '260px' }).setHTML(pop)).addTo(map));
  }
}
map.on('moveend', () => { clearTimeout(foodTimer); foodTimer = setTimeout(foodRefresh, 700); });
setTimeout(vehicleUi, 500);
Object.assign(window.__nl, { foodRefresh, foodCache, vehicleUi });
}
