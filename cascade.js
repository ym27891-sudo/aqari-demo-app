/* cascade.js — شريط واحد بيتحوّل مع النزول: منطقة ← كمبوند ← عمارة.
   صف واحد بس في نفس المكان، والجدول تحت بيفضل يضيق مع كل اختيار. */
(function () {
  var HOST_ID = 'aqCascade';
  var LETTERS = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  var ST = { level: 'zone', zone: null, compound: null, building: null };

  var RULES = {
    'أبراج اللؤلؤة - مدينة النخيل': { zone: 'مدينة النخيل', compound: 'أبراج اللؤلؤة' },
    'كمبوند الأصيل': { zone: 'مدينة النخيل', compound: 'كمبوند الأصيل' },
    'حي الواحة - مشروع جنات': { zone: 'حي الواحة', compound: 'مشروع جنات', second: 'كمبوند الواحة جرين' },
    'كمبوند الندى': { zone: 'حي الواحة', compound: 'كمبوند الندى' },
    'حي الحدائق - مدينة الزهور': { zone: 'مدينة الزهور', compound: 'حي الحدائق' },
    'مشروع البحيرة - مدينة الشمس': { zone: 'مدينة الشمس', compound: 'مشروع البحيرة', second: 'كمبوند الرمال' }
  };

  function money(n) {
    n = Number(n) || 0;
    if (n >= 1e9) return (n / 1e9).toFixed(1) + ' مليار';
    if (n >= 1e6) return (n / 1e6).toFixed(1) + ' مليون';
    if (n >= 1e3) return Math.round(n / 1e3) + ' ألف';
    return String(Math.round(n));
  }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]; }); }
  function chunk(count, parts) {
    var base = Math.floor(count / parts), rem = count % parts, out = [], i = 0;
    for (var j = 0; j < parts; j++) { var sz = base + (j < rem ? 1 : 0); out.push([i, i + sz]); i += sz; }
    return out;
  }

  /* بيرجّع id الوحدة → {zone, compound, building} */
  function buildMap(units) {
    var groups = {};
    var map = {};
    units = units.filter(function (u) {
      /* وحدات اتضافت من الشيت: المنطقة والكومباوند مكتوبين عليها، والعمارة هي اسم العمارة نفسه. فاضي = مستقلة */
      if (u && (u.hier || (u.zone && String(u.zone).trim()) || (u.compound && String(u.compound).trim()))) {
        map[u.id] = { zone: String(u.zone || '').trim() || 'بدون منطقة', compound: String(u.compound || '').trim() || 'بدون كمبوند', building: String(u.area || '').trim() || 'عمارة أ' };
        return false;
      }
      return true;
    });
    units.forEach(function (u) {
      var a = String(u.area || 'بدون منطقة').trim();
      (groups[a] = groups[a] || []).push(u);
    });
    Object.keys(groups).forEach(function (raw) {
      var list = groups[raw].slice().sort(function (x, y) {
        return (Number(x.time) || 0) - (Number(y.time) || 0) || String(x.id).localeCompare(String(y.id));
      });
      var rule = RULES[raw] || { zone: raw, compound: raw };
      var halves = [];
      if (rule.second && list.length >= 4) {
        var cut = Math.ceil(list.length / 2);
        halves.push({ compound: rule.compound, items: list.slice(0, cut) });
        halves.push({ compound: rule.second, items: list.slice(cut) });
      } else {
        halves.push({ compound: rule.compound, items: list });
      }
      halves.forEach(function (h) {
        var n = h.items.length;
        var parts = chunk(n, Math.max(2, Math.ceil(n / 6)));
        parts.forEach(function (p, bi) {
          var name = 'عمارة ' + (LETTERS[bi] || (bi + 1));
          for (var i = p[0]; i < p[1]; i++) map[h.items[i].id] = { zone: rule.zone, compound: h.compound, building: name };
        });
      });
    });
    return map;
  }

  /* خريطة ثابتة id → {منطقة، كمبوند، عمارة}. مش بنكتب على الوحدات نفسها
     لأن الجدول بيعيد بناء dataStore كل مرة، فالعلامات كانت بتضيع. */
  var MAP = {};
  var MAP_IDS = 0;
  function srcUnits() { return Array.isArray(window.dataStore) ? window.dataStore : []; }
  function ensureMap(units) {
    units = units || srcUnits();
    if (!units.length) return;
    if (units.length === MAP_IDS && MAP[units[0].id] && MAP[units[units.length - 1].id]) return;
    var m = buildMap(units), out = {};
    for (var k in m) out[k] = m[k];
    MAP = out; window.__aqMap = MAP; MAP_IDS = units.length;
  }
  window.__aqOf = function (p) {
    if (!p || p.id == null) return null;
    if (!MAP[p.id]) ensureMap();
    return MAP[p.id] || null;
  };

  function tree(units) {
    var z = {};
    units.forEach(function (u) {
      var t = MAP[u.id] || { zone: 'بدون منطقة', compound: 'بدون كمبوند', building: 'عمارة أ' };
      var Z = z[t.zone] = z[t.zone] || { units: [], compounds: {} };
      Z.units.push(u);
      var C = Z.compounds[t.compound] = Z.compounds[t.compound] || { units: [], buildings: {} };
      C.units.push(u);
      (C.buildings[t.building] = C.buildings[t.building] || []).push(u);
    });
    return z;
  }

  function css() {
    if (document.getElementById(HOST_ID + '-css')) return;
    var st = document.createElement('style');
    st.id = HOST_ID + '-css';
    st.textContent = [
      '#' + HOST_ID + '{direction:rtl;font-family:inherit;margin-bottom:5px;display:flex;align-items:center;gap:8px;min-height:30px;padding:3px 0;border-bottom:1px solid #ece8df}',
      '#' + HOST_ID + ' .aqc-back{flex:0 0 auto;width:22px;height:22px;border-radius:7px;border:1px solid #e2ddd2;background:#f7f5ef;color:#5b5952;font-size:12px;line-height:1;display:flex;align-items:center;justify-content:center;cursor:pointer;font-family:inherit;padding:0}',
      '#' + HOST_ID + ' .aqc-back:hover{background:#efebe2;border-color:#cfc9bb}',
      '#' + HOST_ID + ' .aqc-lbl{flex:0 0 auto;font-size:10px;font-weight:900;color:#a5a19a;letter-spacing:.2px}',
      '#' + HOST_ID + ' .aqc-chips{display:flex;gap:6px;flex-wrap:wrap;flex:1;min-width:0}',
      '#' + HOST_ID + ' .aqc-ctx{flex:0 0 auto;font-size:10px;font-weight:800;color:#8a8781;white-space:nowrap;padding-left:2px}',
      '#' + HOST_ID + ' .aqc-chip{display:inline-flex;align-items:center;gap:6px;border:1px solid #e2ddd2;background:#fff;border-radius:8px;padding:3px 8px;cursor:pointer;font-family:inherit;font-size:11px;font-weight:800;color:#3b3a36;white-space:nowrap;transition:background .12s,border-color .12s}',
      '#' + HOST_ID + ' .aqc-chip:hover{background:#f7f5ef;border-color:#cfc9bb}',
      '#' + HOST_ID + ' .aqc-chip.on{background:#4f6f8f;border-color:#4f6f8f;color:#fff}',
      '#' + HOST_ID + ' .aqc-chip .c{font-size:9.5px;font-weight:700;opacity:.7}',
      '#' + HOST_ID + ' .aqc-chip.on .c{opacity:.9}',
      'body.dark #' + HOST_ID + '{border-bottom-color:#1e293b}',
      'body.dark #' + HOST_ID + ' .aqc-chip{background:#111827;border-color:#334155;color:#e2e8f0}',
      'body.dark #' + HOST_ID + ' .aqc-chip.on{background:#4f6f8f;border-color:#4f6f8f;color:#fff}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function agg(units) { var c = 0, v = 0; units.forEach(function (u) { c++; v += Number(u.price) || 0; }); return { c: c, v: v }; }

  function chip(label, a, on, fn) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'aqc-chip' + (on ? ' on' : '');
    b.title = label + ' — ' + a.c + ' وحدة بإجمالي ' + money(a.v);
    b.innerHTML = '<span>' + esc(label) + '</span><span class="c">' + a.c + ' وحدة</span><span class="c">' + money(a.v) + '</span>';
    b.onclick = fn;
    return b;
  }

  function apply() {
    window.__aqCascade = ST.zone ? { zone: ST.zone, compound: ST.compound, building: ST.building } : null;
    try { if (typeof window.renderTable === 'function') window.renderTable(); } catch (e) {}
    render();
  }

  function pickZone(z) {
    ST.zone = z; ST.compound = null; ST.building = null; ST.level = 'compound';
    var comps = Object.keys(TREE[z].compounds);
    if (!comps.length) { ST.level = 'building'; }
    else if (comps.length === 1) { ST.compound = comps[0]; ST.level = 'building'; if (Object.keys(TREE[z].compounds[comps[0]].buildings).length <= 1) ST.building = Object.keys(TREE[z].compounds[comps[0]].buildings)[0] || null; }
    apply();
  }
  function pickCompound(c) {
    ST.compound = c; ST.building = null; ST.level = 'building';
    var bs = Object.keys(TREE[ST.zone].compounds[c].buildings);
    if (bs.length <= 1) ST.building = bs[0] || null;
    apply();
  }
  function pickBuilding(b) { ST.building = b; apply(); }

  function back() {
    if (ST.building) { ST.building = null; }
    else if (ST.level === 'building') { ST.compound = null; ST.level = 'compound'; }
    else if (ST.level === 'compound') { ST.zone = null; ST.level = 'zone'; }
    else return;
    apply();
  }

  var TREE = {};

  function render() {
    var host = document.getElementById(HOST_ID);
    if (!host) return;
    var units = srcUnits();
    if (!units.length) return;
    ensureMap(units);
    TREE = tree(units);
    css();
    host.innerHTML = '';

    if (ST.level !== 'zone') {
      var b = document.createElement('button');
      b.type = 'button'; b.className = 'aqc-back'; b.title = 'رجوع خطوة'; b.textContent = '‹';
      b.onclick = back;
      host.appendChild(b);
    }

    var lbl = document.createElement('span');
    lbl.className = 'aqc-lbl';
    lbl.textContent = ST.level === 'zone' ? 'المنطقة' : (ST.level === 'compound' ? 'الكمبوند' : 'العمارة');
    host.appendChild(lbl);

    /* سياق الاختيار الحالي كنص صغير: بيوريك جوه إيه من غير ما يبقى صف تاني */
    if (ST.zone) {
      var ctx = document.createElement('span');
      ctx.className = 'aqc-ctx';
      ctx.textContent = ST.zone + (ST.compound ? ' › ' + ST.compound : '') + ' ›';
      host.appendChild(ctx);
    }

    var chips = document.createElement('div');
    chips.className = 'aqc-chips';
    host.appendChild(chips);

    if (ST.level === 'zone') {
      Object.keys(TREE).forEach(function (z) {
        chips.appendChild(chip(z, agg(TREE[z].units), ST.zone === z, function () { pickZone(z); }));
      });
    } else if (ST.level === 'compound') {
      var Z = TREE[ST.zone];
      chips.appendChild(chip('كل ' + ST.zone, agg(Z.units), !ST.compound, function () { ST.compound = null; ST.building = null; apply(); }));
      Object.keys(Z.compounds).forEach(function (c) {
        chips.appendChild(chip(c, agg(Z.compounds[c].units), ST.compound === c, function () { pickCompound(c); }));
      });
    } else {
      var C = (ST.compound && TREE[ST.zone]) ? TREE[ST.zone].compounds[ST.compound] : null;
      if (!C) { /* مفيش كمبوند: نعرض العمارات على مستوى المنطقة */ 
        var all = {}; Object.keys(TREE[ST.zone].compounds).forEach(function (cn) { var cc = TREE[ST.zone].compounds[cn]; Object.keys(cc.buildings).forEach(function (bn) { (all[bn] = all[bn] || []).push.apply(all[bn], cc.buildings[bn]); }); });
        chips.appendChild(chip('كل ' + ST.zone, agg(TREE[ST.zone].units), !ST.building, function () { ST.building = null; apply(); }));
        Object.keys(all).forEach(function (bn) {
          chips.appendChild(chip(bn, agg(all[bn]), ST.building === bn, function () { pickBuilding(bn); }));
        });
      } else {
        chips.appendChild(chip('كل ' + ST.compound, agg(C.units), !ST.building, function () { ST.building = null; apply(); }));
        Object.keys(C.buildings).forEach(function (bn) {
          chips.appendChild(chip(bn, agg(C.buildings[bn]), ST.building === bn, function () { pickBuilding(bn); }));
        });
      }
    }
  }

  function mount() {
    var tabs = document.getElementById('buildingTabs');
    if (!tabs || !tabs.parentNode) return false;
    if (tabs.style.display !== 'none') tabs.style.display = 'none';
    if (!document.getElementById(HOST_ID)) {
      var host = document.createElement('div');
      host.id = HOST_ID;
      tabs.parentNode.insertBefore(host, tabs);
    }
    render();
    return true;
  }

  function boot() {
    var ticks = 0;
    var t = setInterval(function () {
      ticks++;
      var app = document.getElementById('appSection');
      if (app && !app.classList.contains('hidden')) mount();
      if (ticks > 240) clearInterval(t);
    }, 500);
    setInterval(function () {
      var app = document.getElementById('appSection');
      if (app && !app.classList.contains('hidden')) { if (!document.getElementById(HOST_ID)) mount(); }
    }, 2000);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
