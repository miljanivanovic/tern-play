/**
 * Tern Play on Google Apps Script.
 * Serves the game page (read from a file in Drive) and stores players and plays in a Google Sheet.
 * Deploy as a web app: Execute as Me, Who has access Anyone.
 * Page: <web app url>      TV board: <web app url>?v=tv      Leads: the spreadsheet below
 */
var SPREADSHEET_ID = '1YljerbTEPfulUp8D-vQT5DG2GE63TZTpSHMT1t5xrvY';
var HTML_FILE_ID = '1BL3xolJ9rcGNQqp3IXviH7rpHuTDkiuZ';
var HTML_FILE_NAME = 'tern-play-page.html';
var PLAYER_COLS = ['id', 'name', 'mobile', 'email', 'company', 'consentAt', 'createdAt', 'event', 'home', 'cheques'];
var PLAY_COLS = ['id', 'playerId', 'name', 'company', 'game', 'score', 'event', 'createdAt', 'details'];
var DEFAULTS = { prizeLine: 'Top Overall Score wins a 2000 AED voucher redeemable when you pay rent using Tern', event: 'Event 1' };
var OLD_PRIZE = 'Top scores win a prize at the stand';

var HTML_CACHE_SECONDS = 21600; // 6 hours; open <web app url>?refresh=1 after uploading a new page

function doGet(e) {
  var mode = (e && e.parameter && e.parameter.v) ? String(e.parameter.v).replace(/[^a-z]/g, '') : '';
  if (e && e.parameter && e.parameter.refresh) {
    var cache = CacheService.getScriptCache(), n = Number(cache.get('html:n') || 0), keys = ['html:n'];
    for (var i = 0; i < n; i++) keys.push('html:' + i);
    cache.removeAll(keys);
  }
  var html = pageHtml_().replace('__MODE__', mode);
  return HtmlService.createHtmlOutput(html)
    .setTitle('Tern Play')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

// JSON API for the page hosted on GitHub Pages: POST {"fn":"getPlays","args":["Event 1"]} -> {"result":...} or {"error":"..."}
function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    var fns = { getConfig: getConfig, getPlays: getPlays, addPlayer: addPlayer, addPlay: addPlay };
    var fn = String(body.fn || '');
    if (!fns.hasOwnProperty(fn)) throw new Error('Unknown function');
    out = { result: fns[fn].apply(null, Array.isArray(body.args) ? body.args : []) };
  } catch (err) {
    out = { error: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function pageHtml_() {
  var cache = CacheService.getScriptCache();
  var n = cache.get('html:n');
  if (n) {
    var parts = [];
    for (var i = 0; i < Number(n); i++) { var c = cache.get('html:' + i); if (c == null) { parts = null; break; } parts.push(c); }
    if (parts) return parts.join('');
  }
  var html = htmlFile_().getBlob().getDataAsString('UTF-8');
  var CH = 60000, count = Math.ceil(html.length / CH), obj = {};
  for (var j = 0; j < count; j++) obj['html:' + j] = html.substr(j * CH, CH);
  obj['html:n'] = String(count);
  try { cache.putAll(obj, HTML_CACHE_SECONDS); } catch (err) {}
  return html;
}

// Newest file called tern-play-page.html that this account can see; falls back to the fixed id.
function htmlFile_() {
  var best = null;
  try {
    var it = DriveApp.searchFiles("title = '" + HTML_FILE_NAME + "' and trashed = false");
    while (it.hasNext()) { var f = it.next(); if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f; }
  } catch (err) {}
  return best || DriveApp.getFileById(HTML_FILE_ID);
}

function ss_() { return SpreadsheetApp.openById(SPREADSHEET_ID); }
function sheet_(name, header) {
  var ss = ss_();
  var sh = ss.getSheetByName(name);
  if (!sh) { sh = ss.insertSheet(name); sh.appendRow(header); sh.setFrozenRows(1); }
  else if (sh.getLastColumn() < header.length) sh.getRange(1, 1, 1, header.length).setValues([header]);
  return sh;
}
function clean_(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max || 200); }

function getConfig() {
  var sh = sheet_('Config', ['key', 'value']);
  var vals = sh.getDataRange().getValues();
  var cfg = { prizeLine: DEFAULTS.prizeLine, event: DEFAULTS.event, opensAt: '', closesAt: '' };
  var seen = {};
  for (var i = 1; i < vals.length; i++) {
    var k = String(vals[i][0]); seen[k] = true;
    if (k === 'prizeLine' || k === 'event') { var v = clean_(vals[i][1], 120); if (v && v !== OLD_PRIZE) cfg[k] = v; }
    if (k === 'opensAt' || k === 'closesAt') cfg[k] = dubaiToIso_(vals[i][1]);
  }
  var rows = [];
  if (!seen.prizeLine) rows.push(['prizeLine', DEFAULTS.prizeLine]);
  if (!seen.event) rows.push(['event', DEFAULTS.event]);
  if (!seen.opensAt) rows.push(['opensAt', '']);
  if (!seen.closesAt) rows.push(['closesAt', '']);
  if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, 2).setValues(rows);
  cfg.sheetUrl = ss_().getUrl();
  return cfg;
}

// Config cells hold Dubai time as text like 2026-11-28 14:00 (a real date cell works too).
function dubaiToIso_(v) {
  if (v instanceof Date && !isNaN(v)) {
    var local = Utilities.formatDate(v, 'Asia/Dubai', "yyyy-MM-dd'T'HH:mm:ss");
    return new Date(local + '+04:00').toISOString();
  }
  var m = String(v || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/);
  if (!m) return '';
  var d = new Date(m[1] + '-' + m[2] + '-' + m[3] + 'T' + m[4] + ':' + m[5] + ':00+04:00');
  return isNaN(d) ? '' : d.toISOString();
}
function assertOpen_() {
  var cfg = getConfig();
  var now = Date.now();
  if (cfg.opensAt && now < Date.parse(cfg.opensAt)) throw new Error('The games are not open yet');
  if (cfg.closesAt && now > Date.parse(cfg.closesAt)) throw new Error('The games have closed');
}

function getPlays(event) {
  event = clean_(event, 120);
  var cache = CacheService.getScriptCache();
  var key = 'plays:' + event;
  var hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var sh = sheet_('Plays', PLAY_COLS);
  var vals = sh.getDataRange().getValues();
  var out = [];
  for (var i = 1; i < vals.length; i++) {
    var r = vals[i];
    if (String(r[6]) !== event) continue;
    var det = {};
    try { det = r[8] ? JSON.parse(String(r[8])) : {}; } catch (err) { det = {}; }
    var row = { id: String(r[0]), playerId: String(r[1]), name: String(r[2]), company: String(r[3]), game: String(r[4]), score: Number(r[5]), createdAt: String(r[7]) };
    if (typeof det.tie === 'number') row.tie = det.tie;
    if (typeof det.correct === 'number') row.correct = det.correct;
    out.push(row);
  }
  var json = JSON.stringify(out);
  if (json.length < 90000) cache.put(key, json, 5);
  return out;
}

function addPlayer(d) {
  d = d || {};
  var name = clean_(d.name, 80), mobile = clean_(d.mobile, 30), email = clean_(d.email, 120), company = clean_(d.company, 80);
  if (name.length < 2) throw new Error('Name is required');
  if (mobile.replace(/\D/g, '').length < 7) throw new Error('Mobile is required');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw new Error('Email is not valid');
  if (!d.consentAt) throw new Error('Consent is required');
  assertOpen_();
  var event = clean_(d.event, 120) || DEFAULTS.event;
  var now = new Date().toISOString();
  var id = Utilities.getUuid();
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var sh = sheet_('Players', PLAYER_COLS);
    var vals = sh.getDataRange().getValues();
    var em = email.toLowerCase(), mb = mobile.replace(/\D/g, '').slice(-9);
    for (var i = 1; i < vals.length; i++) {
      if (String(vals[i][7]) !== event) continue;
      var rowMobile = String(vals[i][2]).replace(/\D/g, '').slice(-9);
      if (String(vals[i][3]).toLowerCase() === em || (mb && rowMobile === mb)) return { id: String(vals[i][0]), existing: true };
    }
    sh.appendRow([id, name, mobile, email, company, now, now, event, clean_(d.home, 10), clean_(d.cheques, 10)]);
  }
  finally { lock.releaseLock(); }
  return { id: id };
}

var GAMES = { math: [0, 900], borders: [0, 3600], reaction: [80, 60000] };
function addPlay(d) {
  d = d || {};
  var game = String(d.game || '');
  if (!GAMES[game]) throw new Error('Unknown game');
  var score = Math.round(Number(d.score));
  if (!isFinite(score) || score < GAMES[game][0] || score > GAMES[game][1]) throw new Error('Score out of range');
  if (game === 'reaction' && score < 120) throw new Error('Reaction average too fast');
  var playerId = clean_(d.playerId, 60);
  if (!playerId) throw new Error('Register first');
  assertOpen_();
  var now = new Date().toISOString();
  var id = Utilities.getUuid();
  var event = clean_(d.event, 120) || DEFAULTS.event;
  var details = '';
  try { details = JSON.stringify(d.details || {}).slice(0, 4000); } catch (err) { details = ''; }
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { sheet_('Plays', PLAY_COLS).appendRow([id, playerId, clean_(d.name, 60), clean_(d.company, 80), game, score, event, now, details]); }
  finally { lock.releaseLock(); }
  CacheService.getScriptCache().remove('plays:' + event);
  return { id: id };
}
