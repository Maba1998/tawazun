/* توازن — تطبيق متابعة السكري. كل البيانات محفوظة على الجهاز فقط. */
'use strict';
const KEY = 'tawazun.v1';
const MG = 18.0182;
const DEF = {
  version: 1,
  settings: { unit: 'mgdl', targetLow: 70, targetHigh: 180, name: '', doctor: '', range: 30 },
  readings: [],
  labs: []
};
let S = loadState();
let view = 'home';
let entry = null;

function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return JSON.parse(JSON.stringify(DEF));
    const s = JSON.parse(raw);
    return Object.assign(JSON.parse(JSON.stringify(DEF)), s, {
      settings: Object.assign({}, DEF.settings, s.settings || {})
    });
  } catch (e) {
    return JSON.parse(JSON.stringify(DEF));
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(S)); }
  catch (e) { toast('تعذّر الحفظ على هذا الجهاز'); }
}
const $ = (s) => document.querySelector(s);
const $$ = (s) => Array.from(document.querySelectorAll(s));
function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
function pad(n) { return n < 10 ? '0' + n : '' + n; }

/* ---------- units & status ---------- */
function isMmol() { return S.settings.unit === 'mmol'; }
function unitText() { return isMmol() ? 'mmol/L' : 'mg/dL'; }
function show(mg) { return isMmol() ? Math.round((mg / MG) * 10) / 10 : Math.round(mg); }
function store(shown) { return isMmol() ? Math.round(shown * MG) : Math.round(shown); }
function valText(mg) {
  const v = show(mg);
  return isMmol() ? v.toFixed(1) : String(v);
}
function otherUnit(mg) {
  return isMmol() ? Math.round(mg) + ' mg/dL' : (Math.round((mg / MG) * 10) / 10).toFixed(1) + ' mmol/L';
}
const STATUS = {
  vlo: { key: 'vlo', label: 'منخفض جداً', cls: 'lo', color: '#33689F', bg: '#EAF1F9' },
  lo:  { key: 'lo',  label: 'منخفض',       cls: 'lo', color: '#33689F', bg: '#EAF1F9' },
  ok:  { key: 'ok',  label: 'داخل النطاق', cls: 'ok', color: '#0E7A68', bg: '#E7F3EF' },
  hi:  { key: 'hi',  label: 'مرتفع',       cls: 'hi', color: '#BF7711', bg: '#FDF2E1' },
  vhi: { key: 'vhi', label: 'مرتفع جداً',  cls: 'vhi', color: '#BE3C29', bg: '#FBEBE7' }
};
function statusOf(mg) {
  const lo = S.settings.targetLow, hi = S.settings.targetHigh;
  if (mg < 54) return STATUS.vlo;
  if (mg < lo) return STATUS.lo;
  if (mg <= hi) return STATUS.ok;
  if (mg <= 250) return STATUS.hi;
  return STATUS.vhi;
}
const CTX = { fasting: 'صائم', before: 'قبل الأكل', after: 'بعد الأكل', random: 'عشوائي' };

/* ---------- dates ---------- */
const AR_D = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { weekday: 'long', day: 'numeric', month: 'long' });
const AR_D2 = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { day: 'numeric', month: 'long', year: 'numeric' });
const AR_T = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { hour: 'numeric', minute: '2-digit', hour12: true });
const AR_M = new Intl.DateTimeFormat('ar-LY-u-nu-latn', { month: 'long' });
function dkey(d) { const x = new Date(d); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); }
function todayKey() { return dkey(new Date()); }
function startOfDay(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function daysAgo(n) { const x = new Date(); x.setDate(x.getDate() - n); x.setHours(0, 0, 0, 0); return x; }
function fmtDay(ts) {
  const k = dkey(ts);
  if (k === todayKey()) return 'اليوم · ' + AR_D.format(new Date(ts));
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (k === dkey(y)) return 'أمس · ' + AR_D.format(new Date(ts));
  return AR_D.format(new Date(ts));
}
function fmtTime(ts) { return AR_T.format(new Date(ts)); }
function fmtDateFull(ts) { return AR_D2.format(new Date(ts)); }
function shortRange(a, b) {
  const d1 = new Date(a), d2 = new Date(b);
  const m1 = AR_M.format(d1), m2 = AR_M.format(d2);
  if (dkey(d1) === dkey(d2)) return d1.getDate() + ' ' + m1;
  return m1 === m2 ? d1.getDate() + '–' + d2.getDate() + ' ' + m1 : d1.getDate() + ' ' + m1 + ' – ' + d2.getDate() + ' ' + m2;
}
function monthKey(ts) { const d = new Date(ts); return d.getFullYear() + '-' + pad(d.getMonth() + 1); }

/* ---------- stats ---------- */
function readingsIn(days) {
  const from = daysAgo(days).getTime();
  return S.readings.filter((r) => new Date(r.ts).getTime() >= from).sort((a, b) => new Date(a.ts) - new Date(b.ts));
}
function mean(arr) { return arr.length ? arr.reduce((a, b) => a + b.value, 0) / arr.length : 0; }
function gmi(mg) { return 3.31 + 0.02392 * mg; }
function tir(arr) {
  if (!arr.length) return 0;
  const lo = S.settings.targetLow, hi = S.settings.targetHigh;
  return Math.round((arr.filter((r) => r.value >= lo && r.value <= hi).length / arr.length) * 100);
}
function latest() {
  if (!S.readings.length) return null;
  return S.readings.slice().sort((a, b) => new Date(b.ts) - new Date(a.ts))[0];
}
function byDay(arr) {
  const m = new Map();
  arr.forEach((r) => {
    const k = dkey(r.ts);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(r);
  });
  return m;
}

/* ---------- toast ---------- */
let toastT = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.add('hidden'), 2600);
}

/* ---------- insights ---------- */
function detectPeriods() {
  const arr = readingsIn(90);
  if (arr.length < 6) return [];
  const days = byDay(arr);
  const keys = Array.from(days.keys()).sort();
  const hi = S.settings.targetHigh, lo = S.settings.targetLow;
  const flags = keys.map((k) => {
    const rs = days.get(k);
    const avg = mean(rs);
    const hiCount = rs.filter((r) => r.value > hi).length;
    return { k, rs, avg, high: avg > hi || hiCount >= 2, low: avg < lo || rs.filter((r) => r.value < lo).length >= 2 };
  });
  function runs(prop) {
    const out = []; let cur = null;
    flags.forEach((f) => {
      if (f[prop]) { if (!cur) cur = { days: [f] }; else cur.days.push(f); }
      else if (cur) { out.push(cur); cur = null; }
    });
    if (cur) out.push(cur);
    return out.filter((r) => r.days.length >= 2);
  }
  function build(run, type) {
    const ids = new Set();
    let ctxCount = {};
    run.days.forEach((d) => d.rs.forEach((r) => { ids.add(r.id); ctxCount[r.ctx] = (ctxCount[r.ctx] || 0) + 1; }));
    const all = mean(arr);
    const periodVals = arr.filter((r) => ids.has(r.id));
    const avgVal = mean(periodVals);
    const impact = gmi(avgVal) - gmi(all);
    const dom = Object.keys(ctxCount).sort((a, b) => ctxCount[b] - ctxCount[a])[0] || 'random';
    const from = run.days[0].k, to = run.days[run.days.length - 1].k;
    return {
      type, impact, ctx: dom, count: ids.size, days: run.days.length,
      from: new Date(from + 'T12:00:00'), to: new Date(to + 'T12:00:00'), avgVal,
      peak: Math.max.apply(null, run.days.map((d) => Math.max.apply(null, d.rs.map((r) => r.value))))
    };
  }
  const highs = runs('high').map((r) => build(r, 'high'));
  const lows = runs('low').map((r) => build(r, 'low'));
  return highs.concat(lows).sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact));
}

/* ---------- charts ---------- */
function sparkSvg(values, w, h) {
  if (!values.length) return '';
  const pad = 6, min = Math.min.apply(null, values) - 0.2, max = Math.max.apply(null, values) + 0.2;
  const X = (i) => w - pad - (i * (w - 2 * pad) / Math.max(1, values.length - 1));
  const Y = (v) => pad + (max - v) * (h - 2 * pad) / Math.max(0.1, max - min);
  let d = '';
  values.forEach((v, i) => { d += (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1) + ' '; });
  const area = d + 'L' + X(values.length - 1).toFixed(1) + ' ' + (h - pad) + ' L' + X(0).toFixed(1) + ' ' + (h - pad) + ' Z';
  return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '">' +
    '<path d="' + area + '" fill="#0E7A68" opacity=".10"/>' +
    '<path d="' + d + '" fill="none" stroke="#0E7A68" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
    '<circle cx="' + X(0).toFixed(1) + '" cy="' + Y(values[0]).toFixed(1) + '" r="3.2" fill="#0E7A68"/></svg>';
}
function gaugeSvg(mg) {
  const st = statusOf(mg);
  const cx = 100, cy = 104, r = 76, MIN = 40, MAX = 300, A0 = 150, SW = 240;
  const pt = (a) => { const t = a * Math.PI / 180; return [cx + r * Math.cos(t), cy + r * Math.sin(t)]; };
  const path = (a1, a2) => {
    const p1 = pt(a1), p2 = pt(a2), lg = (a2 - a1) > 180 ? 1 : 0;
    return 'M' + p1[0].toFixed(2) + ' ' + p1[1].toFixed(2) + ' A' + r + ' ' + r + ' 0 ' + lg + ' 1 ' + p2[0].toFixed(2) + ' ' + p2[1].toFixed(2);
  };
  const ang = (v) => A0 + clamp((v - MIN) / (MAX - MIN), 0, 1) * SW;
  const lo = S.settings.targetLow, hi = S.settings.targetHigh;
  const a = ang(mg) * Math.PI / 180, kx = cx + r * Math.cos(a), ky = cy + r * Math.sin(a);
  return '<svg width="200" height="128" viewBox="0 0 200 132" style="display:block;margin:0 auto">' +
    '<path d="' + path(A0, A0 + SW) + '" fill="none" stroke="#EFEAE6" stroke-width="13" stroke-linecap="round"/>' +
    '<path d="' + path(ang(lo), ang(hi)) + '" fill="none" stroke="#CFE9E1" stroke-width="13" stroke-linecap="round"/>' +
    '<path d="' + path(A0, ang(mg)) + '" fill="none" stroke="' + st.color + '" stroke-width="13" stroke-linecap="round"/>' +
    '<circle cx="' + kx.toFixed(1) + '" cy="' + ky.toFixed(1) + '" r="9.5" fill="#fff" stroke="' + st.color + '" stroke-width="4"/></svg>';
}
function historyChart(days, h) {
  const arr = readingsIn(days);
  if (!arr.length) return '<div class="empty">لا توجد قراءات في هذه الفترة</div>';
  const W = 322, H = h || 168, L = 8, R = 30, T = 10, B = 18;
  const yMin = 40, yMax = 300;
  const Y = (v) => T + (yMax - v) * (H - T - B) / (yMax - yMin);
  const daysMap = byDay(arr);
  const keys = [];
  for (let i = days - 1; i >= 0; i--) keys.push(dkey(daysAgo(i)));
  const step = (W - L - R) / keys.length;
  const X = (i) => W - R - ((i + 0.5) * step);
  const lo = S.settings.targetLow, hi = S.settings.targetHigh;
  let s = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="display:block">';
  s += '<rect x="' + L + '" y="' + Y(hi).toFixed(1) + '" width="' + (W - L - R) + '" height="' + (Y(lo) - Y(hi)).toFixed(1) + '" fill="#EAF5F1" rx="4"/>';
  [lo, hi, 250].forEach((v) => {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + (v === hi || v === lo ? '#BFDCD3' : '#EFEAE6') + '" stroke-width="1" stroke-dasharray="' + (v === 250 ? '3 4' : '0') + '"/>';
    s += '<text x="' + (W - R + 4) + '" y="' + (Y(v) + 3.2).toFixed(1) + '" fill="#96A19E" font-size="8.5" font-family="Noto Sans Arabic">' + v + '</text>';
  });
  let line = '';
  keys.forEach((k, i) => {
    const rs = daysMap.get(k);
    if (!rs) return;
    const vals = rs.map((r) => r.value);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    const col = avg > 250 ? '#BE3C29' : (avg > hi ? '#BF7711' : (avg < lo ? '#33689F' : '#0E7A68'));
    const bw = Math.max(2.2, Math.min(5, step * 0.45));
    s += '<line x1="' + X(i).toFixed(1) + '" x2="' + X(i).toFixed(1) + '" y1="' + Y(Math.max.apply(null, vals)).toFixed(1) + '" y2="' + Y(Math.min.apply(null, vals)).toFixed(1) + '" stroke="' + col + '" stroke-width="' + bw.toFixed(1) + '" stroke-linecap="round" opacity=".35"/>';
    s += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(avg).toFixed(1) + '" r="2.6" fill="' + col + '"/>';
    line += (line ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(avg).toFixed(1) + ' ';
  });
  s += '<path d="' + line + '" fill="none" stroke="#0A5A4E" stroke-width="1.1" opacity=".5" stroke-linejoin="round"/>';
  s += '</svg>';
  return s;
}

/* ---------- home ---------- */
function renderHome() {
  const r90 = readingsIn(90), r7 = readingsIn(7), last = latest();
  const today = S.readings.filter((r) => dkey(r.ts) === todayKey());
  const periods = detectPeriods();
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'صباح الخير' : (hour < 17 ? 'مساء الخير' : 'مساء الخير');
  const name = S.settings.name ? '، ' + esc(S.settings.name) : '';
  const g = r90.length ? gmi(mean(r90)) : null;

  let h = '<div class="appbar"><div><div class="hello">' + greet + name + '</div>' +
    '<div class="title">' + (today.length || last ? 'اليوم' : 'أهلاً بك') + '</div></div>' +
    '<div class="avatar">' + esc((S.settings.name || 'ت').slice(0, 1)) + '</div></div>';

  if (!last) {
    h += '<div class="card" style="padding:22px 18px"><div class="empty" style="padding:6px">' +
      '<b>ابدأ بأول قراءة</b>سجّل قراءة السكر لتظهر لك المتوسطات، والرسم البياني، وتقدير التراكمي. كل شيء يبقى على جهازك.</div>' +
      '<button class="btn" onclick="openEntry()">تسجيل قراءة</button></div>';
    h += '<div class="card flat tight"><div class="tiny" style="text-align:center;line-height:1.8">' +
      'الأداة للمتابعة فقط، ولا تعطي جرعات دواء ولا تشخيصاً. راجع طبيبك في أي قرار علاجي.</div></div>';
    $('#view-home').innerHTML = h;
    return;
  }

  const st = statusOf(last.value);
  h += '<div class="card" style="padding:12px 16px 10px">' +
    '<div class="row" style="align-items:flex-start">' +
      '<div class="pill ' + st.cls + '"><span class="dot"></span>' + st.label + '</div>' +
      '<div class="tiny" style="text-align:left"><span style="color:#5E6C69;font-weight:600">آخر قراءة</span><br>' +
      CTX[last.ctx] + ' · ' + fmtTime(last.ts) + '</div></div>' +
    '<div style="position:relative;height:128px;margin:2px 0 0">' + gaugeSvg(last.value) +
      '<div style="position:absolute;top:44px;left:0;right:0;text-align:center">' +
      '<div class="num" style="font:600 46px/1 \'Noto Kufi Arabic\',sans-serif;letter-spacing:-1.5px">' + valText(last.value) + '</div>' +
      '<div class="unit" style="margin-top:6px">' + unitText() + ' · ' + otherUnit(last.value) + '</div></div></div>' +
    '<div class="row" style="padding:0 4px">' +
      '<div class="tiny">منخفض <span class="num">&lt;' + S.settings.targetLow + '</span></div>' +
      '<div class="tiny" style="color:#0A5A4E;font-weight:600">الهدف <span class="num">' + S.settings.targetLow + '–' + S.settings.targetHigh + '</span></div>' +
      '<div class="tiny">مرتفع <span class="num">&gt;' + S.settings.targetHigh + '</span></div></div></div>';

  h += '<div class="card flat" style="padding:10px 8px;display:flex">' +
    '<div style="flex:1;text-align:center;border-left:1px solid var(--hair)"><div class="lbl">متوسط 7 أيام</div>' +
      '<div class="num" style="font:600 18px \'Noto Kufi Arabic\',sans-serif;margin-top:3px">' + (r7.length ? valText(mean(r7)) : '—') + '</div></div>' +
    '<div style="flex:1;text-align:center;border-left:1px solid var(--hair)"><div class="lbl">داخل النطاق</div>' +
      '<div class="num" style="font:600 18px \'Noto Kufi Arabic\',sans-serif;margin-top:3px;color:#0A5A4E">' + (r7.length ? tir(r7) + '%' : '—') + '</div></div>' +
    '<div style="flex:1;text-align:center"><div class="lbl">قراءات اليوم</div>' +
      '<div class="num" style="font:600 18px \'Noto Kufi Arabic\',sans-serif;margin-top:3px">' + today.length + '</div></div></div>';

  const months = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const k = monthKey(d);
    const rs = S.readings.filter((r) => monthKey(r.ts) === k);
    if (rs.length >= 5) months.push(gmi(mean(rs)));
  }
  const labLast = S.labs.slice().sort((a, b) => new Date(b.date) - new Date(a.date))[0];
  h += '<div class="card flat" style="padding:12px 16px">' +
    '<div class="row"><div class="lbl">التراكمي المتوقع <span style="color:#96A19E">· GMI</span></div>' +
      '<div class="tiny">' + (labLast ? 'آخر تحليل <span class="num">' + labLast.a1c + '%</span> · ' + fmtDateFull(labLast.date) : 'لا تحليل مخبري بعد') + '</div></div>' +
    '<div class="row" style="margin-top:7px;align-items:flex-end"><div style="display:flex;align-items:baseline;gap:9px">' +
      '<div class="num" style="font:600 30px/1 \'Noto Kufi Arabic\',sans-serif">' + (g ? g.toFixed(1) + '<span style="font-size:15px">%</span>' : '—') + '</div>' +
      (months.length >= 2 ? '<div class="pill ' + (months[0] <= months[months.length - 1] ? 'ok' : 'hi') + '">' +
        '<span class="num">' + (months[0] - months[months.length - 1] > 0 ? '+' : '') + (months[0] - months[months.length - 1]).toFixed(1) + '</span> خلال 30 يوم</div>' : '') +
      '</div>' + (months.length >= 2 ? sparkSvg(months.slice().reverse(), 96, 38) : '') + '</div></div>';

  const top = periods[0];
  if (top) {
    const hiType = top.type === 'high';
    h += '<div class="card" style="padding:13px 15px;background:linear-gradient(160deg,#FFF9F0,#FFFDF9);border:1px solid #F3E3C9;box-shadow:0 8px 22px rgba(191,119,17,.08)">' +
      '<div style="display:flex;gap:11px;align-items:flex-start"><div style="flex:0 0 32px;height:32px;border-radius:11px;background:#FBEBCF;display:flex;align-items:center;justify-content:center">' +
      '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#BF7711" stroke-width="1.8" stroke-linecap="round"><path d="M12 3v3M12 18v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M3 12h3M18 12h3M4.9 19.1L7 17M17 7l2.1-2.1"/><circle cx="12" cy="12" r="3.4"/></svg></div>' +
      '<div style="flex:1"><div class="sect">' + (hiType ? top.days + ' أيام متتالية ' + CTX[top.ctx] + ' فوق ' + S.settings.targetHigh : top.days + ' أيام متتالية منخفضة') + '</div>' +
      '<div style="font:400 12px/1.6 \'Noto Sans Arabic\';color:#6B5537;margin-top:3px">' +
      (hiType ? 'لو استمر النمط، التقدير يميل إلى <span class="num" style="font-weight:600">' + gmi(top.avgVal).toFixed(1) + '%</span>. ' : '') +
      'سجّل قراءة ' + (hiType ? 'قبل الغداء' : 'قبل النوم') + ' لمعرفة السبب.</div></div></div></div>';
  }

  if (today.length) {
    const three = today.slice().sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 3).reverse();
    h += '<div><div class="row" style="padding:0 4px 7px"><div class="sect">قراءات اليوم</div>' +
      '<button class="tiny" style="color:#0A5A4E;font-weight:600" onclick="go(\'history\')">السجل ←</button></div><div style="display:flex;gap:9px">';
    three.forEach((r) => {
      const s2 = statusOf(r.value);
      h += '<button class="card flat" style="flex:1;padding:8px 6px;text-align:center;border:1px solid ' + s2.bg + ';background:' + (s2.key === 'ok' ? '#F8FCFB' : s2.bg) + '" onclick="openEntry(\'' + r.id + '\')">' +
        '<div class="tiny">' + fmtTime(r.ts) + '</div>' +
        '<div class="num" style="font:600 19px \'Noto Kufi Arabic\',sans-serif;margin:1px 0 3px;color:' + s2.color + '">' + valText(r.value) + '</div>' +
        '<div style="font:500 10px \'Noto Sans Arabic\';color:' + s2.color + '">' + CTX[r.ctx] + '</div></button>';
    });
    h += '</div></div>';
  }
  $('#view-home').innerHTML = h;
}

/* ---------- history ---------- */
function renderHistory() {
  const days = S.settings.range || 30;
  const arr = readingsIn(days);
  const avg = arr.length ? mean(arr) : 0;
  let h = '<div class="appbar" style="padding-bottom:0"><div class="title sm">السجل</div>' +
    '<div style="display:flex;gap:8px">' +
    '<button class="icon-btn" onclick="openEntry()" aria-label="إضافة"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button>' +
    '<button class="icon-btn" onclick="exportCsv()" aria-label="تصدير"><svg viewBox="0 0 24 24"><path d="M12 4v11M8 11l4 4 4-4M5 20h14"/></svg></button></div></div>';

  h += '<div class="seg">' +
    [7, 30, 90].map((d) => '<button class="' + (days === d ? 'on' : '') + '" onclick="setRange(' + d + ')">' + d + ' يوم</button>').join('') + '</div>';

  h += '<div class="card" style="padding:11px 14px 6px"><div class="row" style="margin-bottom:4px">' +
    '<div><div class="sect">القراءات اليومية</div><div class="tiny" style="margin-top:2px">' +
    (arr.length ? arr.length + ' قراءة · متوسط <span class="num" style="font-weight:600;color:#0A5A4E">' + valText(avg) + '</span> ' + unitText() : 'لا قراءات') +
    '</div></div><div style="display:flex;gap:10px;align-items:center">' +
    '<div style="display:flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:50%;background:#0E7A68"></span><span class="tiny">داخل النطاق</span></div>' +
    '<div style="display:flex;align-items:center;gap:4px"><span style="width:8px;height:8px;border-radius:50%;background:#BF7711"></span><span class="tiny">مرتفع</span></div>' +
    '</div></div>' + historyChart(days, 168) +
    '<div class="row" style="margin-top:2px;padding:0 2px"><span class="tiny">' + fmtDateFull(daysAgo(days - 1)) + '</span>' +
    '<span class="tiny">' + fmtDateFull(daysAgo(Math.floor(days / 2))) + '</span>' +
    '<span class="tiny">' + fmtDateFull(new Date()) + '</span></div></div>';

  if (!arr.length) {
    h += '<div class="card"><div class="empty"><b>لا توجد قراءات بعد</b>سجّل قراءة من زر + بالأسفل.</div></div>';
  } else {
    const map = byDay(arr);
    const keys = Array.from(map.keys()).sort().reverse();
    let list = '<div class="card flat" style="padding:4px 16px 8px">';
    keys.forEach((k) => {
      const rs = map.get(k).slice().sort((a, b) => new Date(b.ts) - new Date(a.ts));
      const dAvg = mean(rs);
      list += '<div class="dayhdr"><div class="sect">' + fmtDay(new Date(k + 'T12:00:00')) + '</div>' +
        '<div class="tiny">متوسط <span class="num" style="font-weight:600;color:#1E2A28">' + valText(dAvg) + '</span></div></div>';
      rs.forEach((r, i) => {
        const s2 = statusOf(r.value);
        list += '<button class="rec" style="width:100%;' + (i === 0 ? 'border-top:none' : '') + '" onclick="openEntry(\'' + r.id + '\')">' +
          '<div style="display:flex;align-items:center;gap:10px"><span class="bar" style="background:' + s2.color + '"></span>' +
          '<span class="t">' + fmtTime(r.ts) + '</span><span class="tag">' + CTX[r.ctx] + '</span></div>' +
          '<div class="v" style="color:' + (s2.key === 'ok' ? '#1E2A28' : s2.color) + '">' + valText(r.value) + '</div></button>';
      });
    });
    h += list + '</div>';
  }
  $('#view-history').innerHTML = h;
}
function setRange(d) { S.settings.range = d; save(); renderHistory(); }

/* ---------- a1c ---------- */
function monthlyGmi() {
  const out = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i);
    const k = monthKey(d);
    const rs = S.readings.filter((r) => monthKey(r.ts) === k);
    out.push({ k, label: AR_M.format(d), value: rs.length >= 5 ? gmi(mean(rs)) : null, n: rs.length });
  }
  return out;
}
function a1cChart() {
  const W = 322, H = 96, L = 8, R = 26, T = 10, B = 18;
  const months0 = monthlyGmi();
  const vals = months0.filter((m) => m.value != null).map((m) => m.value)
    .concat(S.labs.map((l) => l.a1c));
  const yMin = Math.min(6.4, Math.min.apply(null, vals.length ? vals : [6.4]) - 0.3);
  const yMax = Math.max(7.6, Math.max.apply(null, vals.length ? vals : [7.6]) + 0.3);
  const Y = (v) => T + (yMax - clamp(v, yMin, yMax)) * (H - T - B) / (yMax - yMin);
  const months = months0;
  const X = (i) => W - R - (i * (W - L - R) / 5);
  let s = '<svg width="100%" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" style="display:block">';
  s += '<rect x="' + L + '" y="' + Y(7).toFixed(1) + '" width="' + (W - L - R) + '" height="' + (Y(yMin) - Y(7)).toFixed(1) + '" fill="#EAF5F1" rx="3"/>';
  [7, 8].forEach((v) => {
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + (v === 7 ? '#BFDCD3' : '#EFEAE6') + '" stroke-width="1" stroke-dasharray="' + (v === 8 ? '3 4' : '0') + '"/>';
    s += '<text x="' + (W - R + 4) + '" y="' + (Y(v) + 3.2).toFixed(1) + '" fill="#96A19E" font-size="8.5" font-family="Noto Sans Arabic">' + v + '%</text>';
  });
  let line = '', started = false;
  months.forEach((m, i) => {
    if (m.value == null) return;
    line += (started ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(m.value).toFixed(1) + ' ';
    started = true;
  });
  if (line) s += '<path d="' + line + '" fill="none" stroke="#0E7A68" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>';
  months.forEach((m, i) => {
    if (m.value != null) s += '<circle cx="' + X(i).toFixed(1) + '" cy="' + Y(m.value).toFixed(1) + '" r="2.6" fill="#0E7A68"/>';
  });
  const labs = S.labs.filter((l) => new Date(l.date).getTime() > Date.now() - 190 * 864e5);
  labs.forEach((l) => {
    const d = new Date(l.date);
    const idx = 5 - ((new Date().getMonth() - d.getMonth() + 12) % 12);
    if (idx < 0 || idx > 5) return;
    const x = X(idx), y = Y(l.a1c);
    s += '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.4" fill="#1E2A28" stroke="#fff" stroke-width="2"/>';
    s += '<text x="' + x.toFixed(1) + '" y="' + (y - 8).toFixed(1) + '" fill="#1E2A28" font-size="9" font-weight="600" text-anchor="middle" font-family="Noto Kufi Arabic">' + l.a1c + '%</text>';
  });
  months.forEach((m, i) => {
    s += '<text x="' + X(i).toFixed(1) + '" y="' + (H - 5) + '" fill="#96A19E" font-size="8.5" text-anchor="middle" font-family="Noto Sans Arabic">' + m.label + '</text>';
  });
  return s + '</svg>';
}
function renderA1c() {
  const r90 = readingsIn(90);
  const g = r90.length >= 5 ? gmi(mean(r90)) : null;
  const daysSpan = r90.length ? Math.round((Date.now() - new Date(r90[0].ts).getTime()) / 864e5) : 0;
  const periods = detectPeriods();
  const labs = S.labs.slice().sort((a, b) => new Date(b.date) - new Date(a.date));

  let h = '<div class="appbar" style="padding-bottom:0"><div><div class="hello">السكري التراكمي</div>' +
    '<div class="title sm">التراكمي</div></div>' +
    '<button class="icon-btn" onclick="showAbout()" aria-label="معلومات"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 8.5v.01M12 11.5v5"/></svg></button></div>';

  h += '<div class="card" style="padding:12px 18px 10px;background:linear-gradient(165deg,#FFFFFF,#F7FBF9)">' +
    '<div class="row" style="align-items:flex-start"><div><div class="lbl">التراكمي المتوقع · GMI</div>' +
    '<div style="display:flex;align-items:baseline;gap:10px;margin-top:2px">' +
    '<div class="num" style="font:600 42px/1 \'Noto Kufi Arabic\',sans-serif;letter-spacing:-1.5px">' + (g ? g.toFixed(1) + '<span style="font-size:18px">%</span>' : '—') + '</div>' +
    (g ? '<div class="pill ' + (g <= 7 ? 'ok' : 'hi') + '">' + (g <= 7 ? 'داخل الهدف' : 'أعلى من 7%') + '</div>' : '') + '</div></div>' +
    '<div style="text-align:left"><div class="tiny">تقدير من</div><div class="num" style="font:600 13px \'Noto Kufi Arabic\',sans-serif;margin-top:2px">' + r90.length + ' قراءة</div>' +
    '<div class="tiny">آخر ' + (daysSpan || 0) + ' يوم</div></div></div>' +
    '<div style="margin-top:10px"><div style="position:relative;height:9px;border-radius:6px;background:linear-gradient(to left,#BE3C29,#BF7711 34%,#0E7A68 62%,#0E7A68 100%)"></div>' +
    '<div style="position:relative;height:0">' + (g ? '<div style="position:absolute;top:-5px;right:' + clamp((g - 6) / 4 * 100, 2, 97).toFixed(1) + '%;width:4px;height:19px;border-radius:3px;background:#1E2A28;box-shadow:0 0 0 2px #fff"></div>' : '') + '</div>' +
    '<div class="row" style="margin-top:7px"><span class="tiny">6%</span><span class="tiny" style="color:#0A5A4E;font-weight:600">الهدف أقل من 7%</span><span class="tiny">10%</span></div></div>' +
    (g && daysSpan < 14 ? '<div class="tiny" style="margin-top:8px;color:#BF7711">التقدير أدق بعد 14 يوماً من القراءات.</div>' : '') + '</div>';

  h += '<div class="card" style="padding:11px 14px 6px"><div class="row" style="margin-bottom:4px"><div class="sect">آخر 6 أشهر</div>' +
    '<div style="display:flex;gap:12px"><div style="display:flex;align-items:center;gap:4px"><span style="width:9px;height:2px;background:#0E7A68"></span><span class="tiny">تقدير</span></div>' +
    '<div style="display:flex;align-items:center;gap:4px"><span style="width:7px;height:7px;border-radius:50%;background:#1E2A28"></span><span class="tiny">تحليل مخبري</span></div></div></div>' +
    a1cChart() + '</div>';

  if (periods.length) {
    h += '<div class="card flat" style="padding:11px 16px 4px"><div class="row" style="margin-bottom:2px"><div class="sect">ما يرفع التقدير</div>' +
      '<div class="tiny">آخر 90 يوم</div></div>';
    periods.slice(0, 2).forEach((p) => {
      const pos = p.impact >= 0;
      h += '<div class="imp"><div class="imp-badge num" style="background:' + (pos ? '#FDF2E1;color:#BF7711' : '#EAF1F9;color:#33689F') + '">' +
        (pos ? '+' : '') + p.impact.toFixed(1) + '</div><div style="flex:1">' +
        '<div style="font:600 12px \'Noto Sans Arabic\'">' + shortRange(p.from, p.to) + ' · ' + p.count + ' قراءة ' + (p.type === 'high' ? 'فوق ' + S.settings.targetHigh : 'تحت ' + S.settings.targetLow) + '</div>' +
        '<div class="tiny" style="margin-top:2px">' + (p.type === 'high' ? 'متوسط الفترة ' + gmi(p.avgVal).toFixed(1) + '% مقابل ' + g.toFixed(1) + '% للفترة كلها' : 'انخفاض متكرر · راجع طبيبك') + '</div></div></div>';
    });
    h += '</div>';
  }

  h += '<div class="card flat" style="padding:10px 16px 2px"><div class="row" style="margin-bottom:2px"><div class="sect">تحاليل مخبرية</div>' +
    '<button class="tiny" style="color:#0A5A4E;font-weight:600" onclick="openLab()">إضافة +</button></div>';
  if (!labs.length) h += '<div class="empty" style="padding:14px 0">لم تُسجّل تحليلاً مخبرياً بعد. أضف نتيجة HbA1c من المختبر لتظهر مع التقدير.</div>';
  labs.forEach((l) => {
    h += '<button class="rec" style="width:100%;text-align:right" onclick="openLab(\'' + l.id + '\')">' +
      '<div><div style="font:600 12.5px \'Noto Sans Arabic\'">' + fmtDateFull(l.date) + '</div>' +
      '<div class="tiny" style="margin-top:2px">' + esc(l.lab || 'تحليل مخبري') + '</div></div>' +
      '<div class="num" style="font:600 17px \'Noto Kufi Arabic\',sans-serif">' + l.a1c + '%</div></button>';
  });
  h += '</div>';
  h += '<div class="tiny" style="text-align:center;padding:0 8px">التقدير محسوب من متوسط قراءاتك بطريقة GMI، وهو تقدير لا يغني عن تحليل مخبري.</div>';
  $('#view-a1c').innerHTML = h;
}

/* ---------- settings ---------- */
function renderSettings() {
  const s = S.settings;
  const lo = show(s.targetLow), hi = show(s.targetHigh);
  let h = '<div class="appbar" style="padding-bottom:0"><div class="title sm">الإعدادات</div>' +
    '<div class="tiny">النسخة 1.0</div></div>';

  h += '<div class="card flat" style="padding:14px 16px"><div class="sect" style="margin-bottom:10px">بياناتك</div>' +
    '<label class="lbl">الاسم</label>' +
    '<div class="field" style="margin:6px 0 12px"><input id="set-name" value="' + esc(s.name) + '" placeholder="اسمك" oninput="setName(this.value)"></div>' +
    '<label class="lbl">رقم الطبيب (اختياري)</label>' +
    '<div class="field" style="margin-top:6px"><input id="set-doc" value="' + esc(s.doctor) + '" placeholder="09x-xxxxxxx" inputmode="tel" oninput="setDoctor(this.value)"></div></div>';

  h += '<div class="card flat" style="padding:14px 16px"><div class="row"><div class="sect">الوحدة</div>' +
    '<div class="seg" style="width:170px;padding:3px"><button class="' + (!isMmol() ? 'on' : '') + '" onclick="setUnit(\'mgdl\')">mg/dL</button>' +
    '<button class="' + (isMmol() ? 'on' : '') + '" onclick="setUnit(\'mmol\')">mmol/L</button></div></div>' +
    '<div class="row" style="margin-top:14px"><div class="sect">نطاق الهدف</div><div class="tiny">' + unitText() + '</div></div>' +
    '<div style="display:flex;gap:9px;margin-top:8px">' +
    '<div class="field" style="flex:1"><span class="k">الأدنى</span><input class="num" id="set-low" type="number" inputmode="decimal" value="' + lo + '" onchange="setTargets(this.value,null)"></div>' +
    '<div class="field" style="flex:1"><span class="k">الأعلى</span><input class="num" id="set-high" type="number" inputmode="decimal" value="' + hi + '" onchange="setTargets(null,this.value)"></div></div>' +
    '<div class="tiny" style="margin-top:8px">يُستخدم النطاق في العدّاد والرسم البياني وتنبيهات القراءات.</div></div>';

  h += '<div class="card flat" style="padding:6px 16px">' +
    '<div class="row" style="padding:10px 0;border-bottom:1px solid var(--hair)"><div><div style="font:600 12.5px \'Noto Sans Arabic\'">نسخة احتياطية (JSON)</div>' +
    '<div class="tiny" style="margin-top:2px">ملف واحد يحمل كل القراءات والتحاليل</div></div>' +
    '<button class="chip" onclick="exportJson()">تصدير</button></div>' +
    '<div class="row" style="padding:10px 0;border-bottom:1px solid var(--hair)"><div><div style="font:600 12.5px \'Noto Sans Arabic\'">استرجاع نسخة</div>' +
    '<div class="tiny" style="margin-top:2px">يستبدل البيانات الحالية بالملف</div></div>' +
    '<button class="chip" onclick="pickImport()">اختيار ملف</button></div>' +
    '<div class="row" style="padding:10px 0;border-bottom:1px solid var(--hair)"><div><div style="font:600 12.5px \'Noto Sans Arabic\'">تصدير Excel/CSV</div>' +
    '<div class="tiny" style="margin-top:2px">جدول القراءات والتحاليل</div></div>' +
    '<button class="chip" onclick="exportCsv()">تصدير</button></div>' +
    '<div class="row" style="padding:10px 0;border-bottom:1px solid var(--hair)"><div><div style="font:600 12.5px \'Noto Sans Arabic\'">تقرير PDF</div>' +
    '<div class="tiny" style="margin-top:2px">اطبع الصفحة أو احفظها PDF</div></div>' +
    '<button class="chip" onclick="window.print()">طباعة</button></div>' +
    '<div class="row" style="padding:10px 0"><div><div style="font:600 12.5px \'Noto Sans Arabic\'">حذف كل البيانات</div>' +
    '<div class="tiny" style="margin-top:2px">لا يمكن التراجع</div></div>' +
    '<button class="chip" style="color:#BE3C29;border-color:#F2D3CB" onclick="wipe()">حذف</button></div></div>';

  h += '<div class="card flat" style="padding:14px 16px"><div class="sect">عن التطبيق</div>' +
    '<div class="tiny" style="margin-top:8px;line-height:1.9">توازن أداة متابعة شخصية للسكري. لا يعطي جرعات دواء ولا تشخيصاً، ولا يغني عن طبيبك. ' +
    'التقدير التراكمي محسوب بمعادلة GMI المنشورة: 3.31 + 0.02392 × متوسط القراءات mg/dL.</div>' +
    '<div class="tiny" style="margin-top:8px">كل البيانات محفوظة على جهازك في هذا المتصفح. لا تُرسل لأي جهة. صدّر نسخة احتياطية قبل تغيير الرابط أو الجهاز.</div>' +
    '<div class="tiny" style="margin-top:8px">للتثبيت على الجوال: افتح الرابط في Chrome ثم القائمة ← «إضافة إلى الشاشة الرئيسية».</div></div>';
  $('#view-settings').innerHTML = h;
}
function setName(v) { S.settings.name = v.trim(); save(); }
function setDoctor(v) { S.settings.doctor = v.trim(); save(); }
function setUnit(u) { S.settings.unit = u; save(); render(); }
function setTargets(low, high) {
  const parse = (v) => { const n = parseFloat(v); return isNaN(n) ? null : store(n); };
  if (low != null) { const n = parse(low); if (n && n >= 40 && n <= 200) S.settings.targetLow = n; }
  if (high != null) { const n = parse(high); if (n && n >= 100 && n <= 400) S.settings.targetHigh = n; }
  if (S.settings.targetLow >= S.settings.targetHigh - 20) {
    S.settings.targetHigh = S.settings.targetLow + 60;
    toast('عُدّل النطاق ليكون الأدنى أقل من الأعلى');
  }
  save(); render();
}

/* ---------- sheet helpers ---------- */
function showSheet(title, html) {
  $('#entry-title').textContent = title;
  $('#entry-body').innerHTML = html;
  $('#entry-sheet').classList.remove('hidden');
  $('#entry-sheet').querySelector('.sheet-body').scrollTop = 0;
}
function closeSheet() { $('#entry-sheet').classList.add('hidden'); }
function openSafetySheet(html) {
  $('#safety-body').innerHTML = html;
  $('#safety-sheet').classList.remove('hidden');
}
function closeSafety() { $('#safety-sheet').classList.add('hidden'); }

/* ---------- entry ---------- */
function guessCtx() {
  const h = new Date().getHours();
  if (h >= 5 && h < 10) return 'fasting';
  if (h >= 11 && h < 15) return 'after';
  if (h >= 17 && h < 22) return 'after';
  return 'before';
}
function openEntry(id) {
  const r = id ? S.readings.find((x) => x.id === id) : null;
  const now = new Date();
  entry = {
    id: id || null,
    value: r ? valText(r.value) : '',
    ctx: r ? r.ctx : guessCtx(),
    note: r ? (r.note || '') : '',
    date: r ? dkey(r.ts) : dkey(now),
    time: r ? pad(new Date(r.ts).getHours()) + ':' + pad(new Date(r.ts).getMinutes()) : pad(now.getHours()) + ':' + pad(now.getMinutes())
  };
  renderEntry();
  $('#entry-sheet').classList.remove('hidden');
  $('#entry-delete').classList.toggle('on', !!id);
}
function renderEntry() {
  const v = parseFloat(entry.value);
  const mg = isNaN(v) ? null : store(v);
  const st = mg ? statusOf(mg) : null;
  const stLabel = st ? st.label : 'أدخل القيمة';
  const stCls = st ? st.cls : 'neutral';
  const pos = mg ? clamp((mg - 40) / 260, 0, 1) : null;

  let h = '<div class="value-panel"><div style="display:flex;justify-content:center">' +
    '<div class="pill ' + stCls + '">' + (st ? '<span class="dot"></span>' : '') + stLabel + '</div></div>' +
    '<div class="value-num" style="margin:6px 0 2px;font-size:52px">' + (entry.value || '<span style="color:#C9D3D0">0</span>') + '</div>' +
    '<div class="value-sub">' + unitText() + (mg ? ' · ' + otherUnit(mg) : '') + '</div>' +
    '<div class="seg" style="margin:12px 18px 0"><button class="' + (!isMmol() ? 'on' : '') + '" onclick="setEntryUnit(\'mgdl\')">mg/dL</button>' +
    '<button class="' + (isMmol() ? 'on' : '') + '" onclick="setEntryUnit(\'mmol\')">mmol/L</button></div>' +
    '<div class="range"><div class="zone" style="right:' + (S.settings.targetLow - 40) / 260 * 100 + '%;width:' + (S.settings.targetHigh - S.settings.targetLow) / 260 * 100 + '%"></div>' +
    (pos != null ? '<div class="marker" style="right:calc(' + (pos * 100).toFixed(1) + '% - 2px);background:' + st.color + '"></div>' : '') + '</div>' +
    '<div class="row" style="margin-top:7px"><span class="tiny">منخفض</span>' +
    '<span class="tiny" style="color:#0A5A4E;font-weight:600">الهدف ' + S.settings.targetLow + '–' + S.settings.targetHigh + '</span>' +
    '<span class="tiny">مرتفع</span></div></div>';

  h += '<div><div class="lbl" style="margin:2px 4px 7px">متى كانت القراءة؟</div><div style="display:flex;gap:6px">' +
    ['fasting', 'before', 'after', 'random'].map((k) =>
      '<button class="chip ' + (entry.ctx === k ? 'on' : '') + '" style="flex:1;padding:9px 4px;font-size:11px" onclick="setCtx(\'' + k + '\')">' + CTX[k] + '</button>').join('') +
    '</div></div>';

  h += '<div style="display:flex;gap:8px">' +
    '<label class="field" style="flex:1.35;padding:9px 12px;position:relative;overflow:hidden">' +
    '<svg viewBox="0 0 24 24"><rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M8 3v4M16 3v4M3.5 10h17"/></svg>' +
    '<span class="v">' + dateLabel(entry.date) + '</span>' +
    '<input type="date" value="' + entry.date + '" onchange="setEntryDate(this.value)" style="position:absolute;inset:0;opacity:0;width:100%;height:100%"></label>' +
    '<label class="field" style="flex:1;padding:9px 12px;position:relative;overflow:hidden">' +
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>' +
    '<span class="v num">' + timeLabel(entry.time) + '</span>' +
    '<input type="time" value="' + entry.time + '" onchange="setEntryTime(this.value)" style="position:absolute;inset:0;opacity:0;width:100%;height:100%"></label></div>';

  h += '<div class="field"><svg viewBox="0 0 24 24"><path d="M4 5h16M4 12h16M4 19h10"/></svg>' +
    '<input id="entry-note" value="' + esc(entry.note) + '" placeholder="ملاحظة (اختياري) · مثال: بعد وجبة عشاء كبيرة" style="font:400 12px \'Noto Sans Arabic\'" oninput="entry.note=this.value"></div>';

  h += '<div class="keys">' +
    ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((k) => '<button class="key num" onclick="press(\'' + k + '\')">' + k + '</button>').join('') +
    '<button class="key fn num" onclick="press(\'.\')">.</button>' +
    '<button class="key num" onclick="press(\'0\')">0</button>' +
    '<button class="key fn" onclick="back()" aria-label="حذف"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#6B7B78" stroke-width="1.8" stroke-linecap="round"><path d="M9 5h11a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H9L3 12z"/><path d="M12 9.5l4 5M16 9.5l-4 5"/></svg></button></div>';

  h += '<button class="btn" onclick="saveEntry()" style="margin-top:2px">حفظ القراءة</button>' +
    '<div class="tiny" style="text-align:center;margin-top:2px">تُحفظ على جهازك فقط · يمكن تصدير نسخة احتياطية في أي وقت</div>';
  $('#entry-body').innerHTML = h;
}
function dateLabel(k) {
  if (!k) return '';
  const d = new Date(k + 'T12:00:00');
  return dkey(d) === todayKey() ? 'اليوم · ' + AR_D.format(d) : AR_D.format(d);
}
function timeLabel(t) {
  if (!t) return '';
  const p = t.split(':');
  const d = new Date(); d.setHours(+p[0], +p[1], 0, 0);
  return AR_T.format(d);
}
function setEntryDate(v) { if (v) { entry.date = v; renderEntry(); } }
function setEntryTime(v) { if (v) { entry.time = v; renderEntry(); } }
function setEntryUnit(u) {
  const v = parseFloat(entry.value);
  if (!isNaN(v)) {
    const mg = store(v);
    S.settings.unit = u;
    entry.value = valText(mg);
  } else {
    S.settings.unit = u;
  }
  save(); renderEntry();
}
function setCtx(c) { entry.ctx = c; renderEntry(); }
function press(k) {
  if (k === '.' && (isMmol() === false || entry.value.includes('.'))) return;
  if (entry.value.length >= (isMmol() ? 5 : 3)) return;
  entry.value += k;
  renderEntry();
  const b = $('#entry-body').querySelector('.value-num');
  if (b) b.scrollIntoView({ block: 'nearest' });
}
function back() { entry.value = entry.value.slice(0, -1); renderEntry(); }
function saveEntry() {
  const v = parseFloat(entry.value);
  if (isNaN(v) || v <= 0) { toast('أدخل قيمة القراءة'); return; }
  const mg = store(v);
  if (mg < 20 || mg > 600) { toast('القيمة خارج المدى المتوقع (20–600 mg/dL)'); return; }
  const d = entry.date + 'T' + (entry.time || '12:00') + ':00';
  const ts = new Date(d);
  if (isNaN(ts.getTime())) { toast('تحقق من التاريخ والوقت'); return; }
  if (entry.id) {
    const r = S.readings.find((x) => x.id === entry.id);
    if (r) { r.value = mg; r.ts = ts.toISOString(); r.ctx = entry.ctx; r.note = entry.note.trim(); }
  } else {
    S.readings.push({ id: uid(), value: mg, ts: ts.toISOString(), ctx: entry.ctx, note: entry.note.trim() });
  }
  save(); closeSheet(); render();
  const st = statusOf(mg);
  if (st.key === 'vhi' || st.key === 'vlo' || st.key === 'lo') showSafety(mg, st);
  else toast(entry.id ? 'تم تحديث القراءة' : 'تم حفظ القراءة');
}
function deleteEntry() {
  if (!entry || !entry.id) return;
  if (!confirm('حذف هذه القراءة؟')) return;
  S.readings = S.readings.filter((r) => r.id !== entry.id);
  save(); closeSheet(); render(); toast('حُذفت القراءة');
}

/* ---------- safety ---------- */
function showSafety(mg, st) {
  const tel = S.settings.doctor ? 'tel:' + S.settings.doctor.replace(/[^\d+]/g, '') : null;
  let title, steps, note;
  if (st.key === 'vlo') {
    title = 'قراءة منخفضة جداً — تصرّف الآن';
    steps = [
      'تناول 15 غراماً من سكر سريع المفعول الآن (نصف كوب عصير، أو 3 ملاعق سكر في ماء).',
      'أعد القياس بعد 15 دقيقة.',
      'إن بقيت تحت ' + S.settings.targetLow + ' كرّر الخطوة، وإن لم تتحسن أو ظهر دوار أو تعرّق شديد اطلب مساعدة طبية فوراً.',
      'لا تقُد السيارة ولا تبذل مجهوداً حتى تعود القراءة للنطاق.'
    ];
    note = 'الانخفاض الشديد قد يكون خطراً. من حولك يجب أن يعرفوا أعراضه.';
  } else if (st.key === 'lo') {
    title = 'قراءة منخفضة — تحرّك الآن';
    steps = [
      'تناول 15 غراماً من سكر سريع المفعول (نصف كوب عصير أو 3 ملاعق سكر في ماء).',
      'أعد القياس بعد 15 دقيقة.',
      'إن بقيت تحت ' + S.settings.targetLow + ' كرّر، وإن استمرت اطلب مساعدة طبية.',
      'سجّل ما حدث (وقت آخر دواء أو وجبة) لتراجعه مع طبيبك.'
    ];
    note = 'لا تغيّر جرعة دوائك من نفسك.';
  } else {
    title = 'قراءة مرتفعة جداً — تصرّف الآن';
    steps = [
      'أعد القياس بعد 15 دقيقة للتأكد من النتيجة.',
      'اشرب ماء وتجنّب المجهود، وسجّل الأعراض إن وجدت.',
      'إن تكررت فوق 250 أو ظهر غثيان أو تنفس سريع أو نعاس شديد، اطلب رعاية طبية عاجلة.',
      'لا تغيّر جرعة دوائك من نفسك. راجع طبيبك.'
    ];
    note = 'الارتفاع الشديد المتكرر يحتاج مراجعة خطة العلاج مع طبيبك.';
  }
  let h = '<div class="card" style="padding:14px 18px 12px;background:linear-gradient(170deg,#FFFFFF,#FEF7F5)">' +
    '<div style="display:flex;justify-content:center"><div class="pill ' + st.cls + '"><span class="dot"></span>' + st.label + '</div></div>' +
    '<div style="text-align:center;margin:8px 0 2px"><span class="num" style="font:600 54px/1 \'Noto Kufi Arabic\',sans-serif;color:' + st.color + '">' + valText(mg) + '</span></div>' +
    '<div style="text-align:center;font:500 12px \'Noto Sans Arabic\';color:#8B6A64">' + unitText() + ' · ' + otherUnit(mg) + '</div></div>';
  h += '<div class="warn-card"><div style="display:flex;align-items:center;gap:9px">' +
    '<div style="flex:0 0 30px;height:30px;border-radius:10px;background:#F3D6CF;display:flex;align-items:center;justify-content:center">' +
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#A93422" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4.5 21 20H3z"/><path d="M12 10v4.5M12 17.4v.1"/></svg></div>' +
    '<div style="font:600 13.5px \'Noto Kufi Arabic\',sans-serif;color:#8E2C1D">' + title + '</div></div>' +
    '<div style="margin-top:7px">' + steps.map((s, i) => '<div class="wl"><span class="wk">' + (i + 1) + '</span><span>' + s + '</span></div>').join('') + '</div></div>';
  h += '<div class="tiny" style="text-align:center;padding:0 8px">' + note + '</div>';
  h += '<div style="flex:1"></div>';
  h += '<button class="btn" onclick="closeSafety()">فهمت</button>';
  h += '<button class="btn ghost" onclick="' + (tel ? 'location.href=\'' + tel + '\'' : 'closeSafety();go(\'settings\');toast(\'أضف رقم طبيبك في الإعدادات\')') + '">' +
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="#0A5A4E" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 3.5h3l1.5 4-2 1.5a12 12 0 0 0 6 6l1.5-2 4 1.5v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5z"/></svg>' +
    'اتصل بالطبيب</button>';
  h += '<div class="tiny" style="text-align:center">هذا تنبيه عام وليس تشخيصاً أو وصفة. لا يغني عن رأي طبيبك.</div>';
  openSafetySheet(h);
}

/* ---------- labs ---------- */
function openLab(id) {
  const l = id ? S.labs.find((x) => x.id === id) : null;
  const d = l ? dkey(l.date) : dkey(new Date());
  const h = '<div class="card flat" style="padding:14px 16px">' +
    '<label class="lbl">التاريخ</label><div class="field" style="margin:6px 0 12px"><input id="lab-date" type="date" value="' + d + '"></div>' +
    '<label class="lbl">التراكمي %</label><div class="field" style="margin:6px 0 12px"><input id="lab-val" type="number" step="0.1" inputmode="decimal" value="' + (l ? l.a1c : '') + '" placeholder="7.4"></div>' +
    '<label class="lbl">المختبر (اختياري)</label><div class="field" style="margin-top:6px"><input id="lab-name" value="' + esc(l ? (l.lab || '') : '') + '" placeholder="اسم المختبر"></div></div>' +
    '<button class="btn" onclick="saveLab(' + (id ? '\'' + id + '\'' : 'null') + ')">حفظ التحليل</button>' +
    (id ? '<button class="btn danger" onclick="deleteLab(\'' + id + '\')">حذف التحليل</button>' : '');
  showSheet(id ? 'تعديل تحليل' : 'إضافة تحليل مخبري', h);
  $('#entry-delete').classList.add('ghost-hide');
}
function saveLab(id) {
  const date = $('#lab-date').value;
  const val = parseFloat($('#lab-val').value);
  const name = $('#lab-name').value.trim();
  if (!date) { toast('اختر التاريخ'); return; }
  if (isNaN(val) || val < 3 || val > 20) { toast('أدخل قيمة تراكمي صحيحة (3–20%)'); return; }
  if (id) {
    const l = S.labs.find((x) => x.id === id);
    if (l) { l.date = new Date(date + 'T12:00:00').toISOString(); l.a1c = val; l.lab = name; }
  } else {
    S.labs.push({ id: uid(), date: new Date(date + 'T12:00:00').toISOString(), a1c: val, lab: name });
  }
  save(); closeSheet(); render(); toast('حُفظ التحليل');
}
function deleteLab(id) {
  if (!confirm('حذف هذا التحليل؟')) return;
  S.labs = S.labs.filter((x) => x.id !== id);
  save(); closeSheet(); render(); toast('حُذف التحليل');
}

/* ---------- data ---------- */
function download(name, text, type) {
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function exportJson() {
  const data = { app: 'tawazun', version: 1, exportedAt: new Date().toISOString(), settings: S.settings, readings: S.readings, labs: S.labs };
  download('tawazun-backup-' + todayKey() + '.json', JSON.stringify(data, null, 2), 'application/json');
  toast('نُزّل ملف النسخة الاحتياطية');
}
function exportCsv() {
  const rows = [['النوع', 'التاريخ', 'الوقت', 'القيمة mg/dL', 'القيمة mmol/L', 'الوقت من الأكل', 'ملاحظة']];
  S.readings.slice().sort((a, b) => new Date(a.ts) - new Date(b.ts)).forEach((r) => {
    const d = new Date(r.ts);
    rows.push(['قراءة', dkey(d), pad(d.getHours()) + ':' + pad(d.getMinutes()), Math.round(r.value), (r.value / MG).toFixed(1), CTX[r.ctx], (r.note || '').replace(/[\r\n]+/g, ' ')]);
  });
  S.labs.forEach((l) => {
    const d = new Date(l.date);
    rows.push(['تحليل مخبري', dkey(d), '', 'A1c ' + l.a1c + '%', '', l.lab || '', '']);
  });
  const csv = '\ufeff' + rows.map((r) => r.map((c) => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\r\n');
  download('tawazun-' + todayKey() + '.csv', csv, 'text/csv');
  toast('نُزّل ملف CSV');
}
function pickImport() { $('#import-file').click(); }
function doImport(file) {
  const fr = new FileReader();
  fr.onload = () => {
    try {
      const d = JSON.parse(String(fr.result));
      if (!d || !Array.isArray(d.readings)) throw new Error('bad');
      if (!confirm('استرجاع النسخة سيستبدل كل البيانات الحالية. متابعة؟')) return;
      S = {
        version: 1,
        settings: Object.assign({}, DEF.settings, d.settings || {}),
        readings: d.readings.filter((r) => r && r.ts && r.value).map((r) => ({
          id: r.id || uid(), value: Math.round(r.value), ts: new Date(r.ts).toISOString(), ctx: CTX[r.ctx] ? r.ctx : 'random', note: r.note || ''
        })),
        labs: (d.labs || []).filter((l) => l && l.date && l.a1c).map((l) => ({ id: l.id || uid(), date: new Date(l.date).toISOString(), a1c: l.a1c, lab: l.lab || '' }))
      };
      save(); render(); toast('استُرجعت البيانات');
    } catch (e) {
      toast('الملف غير صالح');
    }
  };
  fr.readAsText(file);
}
function wipe() {
  if (!confirm('حذف كل القراءات والتحاليل؟ لا يمكن التراجع.')) return;
  if (!confirm('تأكيد أخير: حذف كل البيانات؟')) return;
  S = JSON.parse(JSON.stringify(DEF));
  save(); render(); toast('حُذفت كل البيانات');
}
function showAbout() {
  showSheet('عن التطبيق', '<div class="card flat" style="padding:16px"><div class="sect">توازن · النسخة 1.0</div>' +
    '<div class="tiny" style="margin-top:10px;line-height:1.9">أداة شخصية لمتابعة قراءات السكر والتراكمي. لا تعطي جرعات دواء ولا تشخيصاً ولا تغني عن طبيبك.</div>' +
    '<div class="tiny" style="margin-top:10px;line-height:1.9">التقدير التراكمي بمعادلة GMI المنشورة: 3.31 + 0.02392 × متوسط القراءات mg/dL. وهو تقدير من القراءات، وقد يختلف عن تحليل المختبر.</div>' +
    '<div class="tiny" style="margin-top:10px;line-height:1.9">النطاق الافتراضي 70–180 mg/dL، ويمكن تغييره من الإعدادات. البيانات محفوظة على جهازك فقط.</div></div>' +
    '<button class="btn ghost" onclick="closeSheet()">إغلاق</button>');
  $('#entry-delete').classList.add('ghost-hide');
}

/* ---------- nav ---------- */
function go(tab) {
  view = tab;
  ['home', 'history', 'a1c', 'settings'].forEach((t) => {
    $('#view-' + t).classList.toggle('hidden', t !== tab);
  });
  $$('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === tab));
  render();
  window.scrollTo(0, 0);
}
function render() {
  if (view === 'home') renderHome();
  else if (view === 'history') renderHistory();
  else if (view === 'a1c') renderA1c();
  else renderSettings();
}

/* ---------- init ---------- */
$$('.tab').forEach((b) => b.addEventListener('click', () => go(b.dataset.tab)));
$('#fab').addEventListener('click', () => openEntry());
$('#entry-close').addEventListener('click', closeSheet);
$('#entry-delete').addEventListener('click', deleteEntry);
$('#safety-close').addEventListener('click', closeSafety);
$('#entry-sheet').addEventListener('click', (e) => { if (e.target.id === 'entry-sheet') closeSheet(); });
$('#safety-sheet').addEventListener('click', (e) => { if (e.target.id === 'safety-sheet') closeSafety(); });
$('#import-file').addEventListener('change', (e) => { if (e.target.files[0]) doImport(e.target.files[0]); e.target.value = ''; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeSheet(); closeSafety(); } });

go('home');
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
