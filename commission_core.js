// Pure commission logic. No Firebase, no DOM. Display-only math.
(function (root) {
  const MILLION = 1e6;
  const MAX_VERSIONS = 200;

  // DEMO: synthetic amounts only, EGP per 1,000,000 of price: [personal, company(campaign column), indirect]
  const PDF_ROWS = [
    ['sales', 'سيلز', 'فريق مبيعات', 9000, 7000, 3500, 'sales'],
    ['tl', 'تيم ليدر', 'تيم ليدر', 4500, 3500, 1800, 'tl'],
    ['salesmgr', 'مدير مبيعات', 'موظف تجريبي ١', 3500, 3500, 1700],
    ['opsmgr', 'اوبريشن مانجر', 'موظف تجريبي ٢', 250, 250, 250],
    ['admin', 'أدمن', 'موظف تجريبي ٣', 180, 180, 90],
    ['marketing', 'ماركتينج', 'موظف تجريبي ٤', 120, 400, 120],
    ['it', 'IT', 'موظف تجريبي ٥', 80, 80, 40],
    ['rec1', 'ريسيبشن', 'موظف تجريبي ٦', 90, 90, 45],
    ['rec2', 'ريسيبشن', 'موظف تجريبي ٧', 90, 90, 45],
    ['rec3', 'ريسيبشن', 'موظف تجريبي ٨', 130, 130, 65],
    ['acc', 'حسابات', 'موظف تجريبي ٩', 250, 250, 125],
    ['design', 'ديزاينر', 'موظف تجريبي ١٠', 250, 250, 125],
    ['hr', 'HR Manager', 'موظف تجريبي ١١', 400, 400, 400],
  ];
  function defaultVersion0() {
    const pm = (v) => ({ mode: 'perMillion', value: v });
    return {
      effectiveFrom: 0,
      rows: PDF_ROWS.map(r => ({
        id: r[0], title: r[1], name: r[2], active: true, note: '', role: r[6] || null,
        personal: pm(r[3]), company: pm(r[4]), indirect: pm(r[5]),
      })),
      brokers: { company: pm(20000), freelancer: pm(12000) },
    };
  }

  const isBlank = (s) => !String(s == null ? '' : s).trim();
  const round = Math.round;

  function amountFor(spec, price) {
    if (spec == null) return 0;
    if (typeof spec === 'number') spec = { mode: 'perMillion', value: spec };
    const v = Number(spec.value) || 0;
    if (spec.mode === 'fixed') return round(v);
    return round((Number(price) || 0) / MILLION * v);
  }
  // percent of price <-> EGP per million
  const pctToPerMillion = (pct) => round(Number(pct) * 10000 * 1000) / 1000;
  const perMillionToPct = (v) => Number(v) / 10000;

  // Cairo midnight of YYYY-MM-DD as epoch ms (handles DST through Intl).
  function cairoMidnight(dateStr) {
    const [y, m, d0] = String(dateStr).slice(0, 10).split('-').map(Number); const d = d0 || 1;
    let guess = Date.UTC(y, m - 1, d, 0, 0, 0);
    for (let i = 0; i < 2; i++) {
      const parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).formatToParts(new Date(guess));
      const g = {}; parts.forEach(p => g[p.type] = Number(p.value));
      const asUTC = Date.UTC(g.year, g.month - 1, g.day, g.hour, g.minute, g.second);
      guess -= (asUTC - Date.UTC(y, m - 1, d, 0, 0, 0));
    }
    return guess;
  }
  const soldDate = (p) => String(p.statusDate || p.date || p.saleDate || '').slice(0, 10);
  // exact instant when known, otherwise start of the sold date (Cairo)
  function saleInstant(p) {
    const ts = Number(p.statusTimestamp);
    if (ts > 0) return ts;
    const d = soldDate(p);
    return d ? cairoMidnight(d) : null;
  }

  // [lo, hi] = earliest and latest moment the sale may have happened, from the precision of the stored date
  function saleWindow(p) {
    const ts = Number(p.statusTimestamp);
    if (ts > 0) return { lo: ts, hi: ts, precision: 'exact' };
    const d = soldDate(p);
    if (!d) return null;
    if (d.length === 7) {
      const [y, m] = d.split('-').map(Number);
      const next = m === 12 ? (y + 1) + '-01-01' : y + '-' + String(m + 1).padStart(2, '0') + '-01';
      return { lo: cairoMidnight(d + '-01'), hi: cairoMidnight(next) - 1, precision: 'month' };
    }
    const nxt = new Date(cairoMidnight(d) + 36 * 3600 * 1000);
    const nd = nxt.getUTCFullYear() + '-' + String(nxt.getUTCMonth() + 1).padStart(2, '0') + '-' + String(nxt.getUTCDate()).padStart(2, '0');
    // next calendar day in Cairo: take noon of d + 24h to be DST safe
    const base = cairoMidnight(d);
    const nextDay = new Date(base + 30 * 3600 * 1000); // lands on next day in Cairo (DST shift <= 1h)
    const ds = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(nextDay);
    return { lo: base, hi: cairoMidnight(ds) - 1, precision: 'day' };
  }

  function pickVersion(versions, instantMs) {
    let best = null;
    for (const v of versions) if (v.effectiveFrom <= instantMs && (!best || v.effectiveFrom >= best.effectiveFrom)) best = v;
    return best;
  }

  // adds a version; effectiveFrom strictly increasing, even for two edits in the same ms
  function appendVersion(versions, rows, brokers, nowMs) {
    if (versions.length >= MAX_VERSIONS) throw new Error('VERSION_CAP');
    const last = versions[versions.length - 1];
    const eff = Math.max(nowMs, last.effectiveFrom + 1);
    const copy = JSON.parse(JSON.stringify({ rows, brokers }));
    return versions.concat([{ effectiveFrom: eff, rows: copy.rows, brokers: copy.brokers }]);
  }

  function splitNames(s) {
    return String(s || '').split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(Boolean);
  }
  function allocateSales(p, total) {
    const names = splitNames(p.salesName);
    if (names.length <= 1) return [{ name: names[0] || '', amount: total }];
    if (names.length === 2) {
      const firstT = p.sharedFirstPct !== undefined && p.sharedFirstPct !== null ? parseFloat(p.sharedFirstPct) : 50;
      const firstC = p.sharedCommFirstPct !== undefined && p.sharedCommFirstPct !== null ? parseFloat(p.sharedCommFirstPct) : firstT;
      const a = round(total * firstC / 100);
      return [{ name: names[0], amount: a }, { name: names[1], amount: total - a }];
    }
    const each = round(total / names.length);
    const out = names.map(n => ({ name: n, amount: each }));
    out[out.length - 1].amount = total - each * (names.length - 1);
    return out;
  }

  // TL amount is stored once per sale. Same team (or one team): the lead gets it once.
  // Two different teams with exactly two salespeople (user rule, 25 Nov 2026): the TL amount is split between the two team leads
  // by the SAME percent as the Sales commission split (first salesperson's team = first share). Parts always add up to the total.
  // Two different teams but not exactly two salespeople: no rule, kept as one unallocated amount and flagged.
  function allocateTL(p, tlTotal) {
    const t1 = p.dealTeamId || p.dealTeamName || p.teamName || '', t2 = p.secondDealTeamId || p.secondDealTeamName || '';
    const n1 = p.dealTeamName || p.teamName || '', n2 = p.secondDealTeamName || '';
    if (!t2 || t2 === t1 || n2 === n1) return { rule: 'single', parts: [{ team: n1 || t1, amount: tlTotal }] };
    const sp = allocateSales(p, 1000000), names = splitNames(p.salesName);
    if (names.length === 2 && sp.length === 2) {
      const firstT = p.sharedFirstPct !== undefined && p.sharedFirstPct !== null ? parseFloat(p.sharedFirstPct) : 50;
      const firstC = p.sharedCommFirstPct !== undefined && p.sharedCommFirstPct !== null ? parseFloat(p.sharedCommFirstPct) : firstT;
      const a = round(tlTotal * firstC / 100);
      return { rule: 'split_by_sales_share', firstPct: firstC, parts: [{ team: n1 || t1, amount: a }, { team: n2 || t2, amount: tlTotal - a }] };
    }
    return { rule: 'ambiguous_two_teams', parts: [{ team: (n1 || t1) + ' + ' + (n2 || t2), amount: tlTotal, unallocated: true }] };
  }
  const normT = (x) => String(x || '').trim().toLowerCase().replace(/\s+/g, ' ');
  // the share of a stored/effective TL total that belongs to one team lead. null = this sale is not a split sale for that team (use the total as is).
  function tlShare(p, tlTotal, teamName) {
    const al = allocateTL(p, tlTotal);
    if (al.rule !== 'split_by_sales_share') return null;
    const k = normT(teamName); if (!k) return null;
    const hit = al.parts.find((x) => normT(x.team) === k);
    return hit ? hit.amount : null;
  }

  const num = (x) => (typeof x === 'number' ? x : Number(String(x == null ? 0 : x).replace(/[^0-9.\-]/g, '')) || 0);
  const col = (src) => (src === 'personal' ? 'personal' : src === 'company' ? 'company' : src === 'indirect' ? 'indirect' : null);

  /**
   * computeSale(sale, versions, override)
   * override: { rows: {rowId: spec|null}, broker: {type:'company'|'freelancer', spec?:spec}|null }
   *   rows[id] = null  -> recipient removed for this sale only.
   */
  function computeSale(p, versions, override) {
    override = override || {};
    const out = { code: p.code, source: p.commissionSource || null, flags: [], rows: [], allocation: [], broker: 0, total: 0, frozen: false };
    const src = p.commissionSource;
    const price = Number(p.priceAtSale) || num(p.price);
    const win = saleWindow(p);
    const instant = win ? win.lo : null;
    if (!src || instant == null) { out.flags.push(!src ? 'NO_SOURCE' : 'NO_SOLD_DATE'); return out; }
    if (src === 'board' || src === 'target_only') { out.flags.push('ZERO_BY_RULE'); return out; }
    const c = col(src);
    if (!c) { out.flags.push('UNKNOWN_SOURCE'); return out; }
    if (win.precision === 'month') out.flags.push('MONTH_ONLY_DATE');
    out.datePrecision = win.precision;
    const hasSnap = p.salesComm !== undefined && p.salesComm !== null;
    // if a default change falls inside the window in which the sale may have happened, the order is unknown:
    // never rewrite: keep the stored snapshot (and the earlier version for rows without a snapshot)
    const verLo = pickVersion(versions, win.lo), verHi = pickVersion(versions, win.hi);
    const uncertain = verLo !== verHi;
    if (uncertain) out.flags.push('ORDER_UNCERTAIN');
    const ver = verLo;
    const firstChange = versions.length > 1 ? versions[1].effectiveFrom : Infinity;
    const useSnapshot = hasSnap && (win.lo < firstChange || uncertain);
    out.frozen = useSnapshot;
    out.versionFrom = ver.effectiveFrom;
    const ov = override.rows || {};
    // who the other staff recipients are: explicit per-sale roster > a version the user saved (sale after it) > nobody (PDF seed is only a template)
    const rosterSource = override.roster ? 'sale' : ((ver.effectiveFrom > 0 && !uncertain) ? 'version' : 'unassigned');
    out.rosterSource = rosterSource;
    if (rosterSource === 'unassigned') out.flags.push('STAFF_UNASSIGNED');
    const pushRow = (r, amount, basis, mode) => out.rows.push({ id: r.id, title: r.title, name: r.name, amount, basis, mode: mode || 'perMillion' });
    for (const r of ver.rows) {
      const isCore = r.role === 'sales' || r.role === 'tl';
      if (!isCore && rosterSource !== 'version') continue;
      if (!r.active || isBlank(r.name)) { out.flags.push('EXCLUDED:' + r.id); continue; }
      if (Object.prototype.hasOwnProperty.call(ov, r.id) && ov[r.id] === null) { out.flags.push('REMOVED_FOR_SALE:' + r.id); continue; }
      let amount, basis;
      if (ov[r.id]) { amount = amountFor(ov[r.id], price); basis = 'override'; }
      else if (useSnapshot && r.role === 'sales') { amount = round(num(p.salesComm !== undefined ? p.salesComm : p.commission)); basis = 'snapshot'; }
      else if (useSnapshot && r.role === 'tl') { amount = round(num(p.tlComm !== undefined ? p.tlComm : p.teamCommission)); basis = 'snapshot'; }
      else { amount = amountFor(r[c], price); basis = ver.effectiveFrom === 0 ? 'default v0' : 'default v' + versions.indexOf(ver); }
      pushRow(r, amount, basis, (ov[r.id] || r[c]).mode);
      if (r.role === 'sales') out.allocation = allocateSales(p, amount);
      if (r.role === 'tl') { out.tlAllocation = allocateTL(p, amount); if (out.tlAllocation.rule === 'ambiguous_two_teams') out.flags.push('TL_TWO_TEAMS_UNALLOCATED'); }
    }
    if (rosterSource === 'sale') {
      for (const e of override.roster.rows || []) {
        if (!e || e.active === false || isBlank(e.name)) { out.flags.push('EXCLUDED:' + (e && e.id)); continue; }
        const tpl = ver.rows.find((x) => x.id === e.id);
        const spec = e.spec || (tpl ? tpl[c] : null);
        if (!spec) { out.flags.push('NO_AMOUNT:' + e.id); continue; }
        pushRow({ id: e.id, title: e.title || '', name: e.name }, amountFor(spec, price), 'per-sale roster', spec.mode);
      }
    }
    { const ovn = override.notes || {}, pay = override.payout || {};
      out.rows.forEach((x) => { const tpl = ver.rows.find((y) => y.id === x.id); const re = rosterSource === 'sale' ? (override.roster.rows || []).find((y) => y.id === x.id) : null;
        x.note = ovn[x.id] !== undefined ? ovn[x.id] : (re ? (re.note || '') : (tpl ? (tpl.note || '') : ''));
        if ((x.id === 'sales' || x.id === 'tl') && pay[x.id] && pay[x.id].name) x.payoutName = pay[x.id].name; }); }
    // broker: stored snapshot is truth unless an explicit override picks exactly one type
    if (override.broker) {
      const t = override.broker.type;
      if (t !== 'company' && t !== 'freelancer') throw new Error('BROKER_TYPE');
      if (src !== 'indirect') out.flags.push('BROKER_ON_NON_INDIRECT');
      out.broker = amountFor(override.broker.spec || ver.brokers[t], price);
      out.brokerBasis = 'override:' + t;
    } else {
      out.broker = round(num(p.brokerCommission));
      out.brokerBasis = out.broker ? 'snapshot' : 'none';
      if (out.broker && src !== 'indirect') out.flags.push('BROKER_ON_NON_INDIRECT');
    }
    out.total = out.rows.reduce((s, r) => s + r.amount, 0) + out.broker;
    return out;
  }

  // in-memory emulations of the Firestore write paths used by the plan
  function makeStore() {
    const docs = {};
    return {
      docs,
      async runTransaction(fn, hooks) {
        for (let attempt = 0; attempt < 5; attempt++) {
          const snap = JSON.parse(JSON.stringify(docs));
          const tx = {
            get: (k) => snap[k] ? JSON.parse(JSON.stringify(snap[k])) : null,
            set: (k, v) => { tx._w = tx._w || {}; tx._w[k] = v; },
            _readRev: {},
          };
          Object.keys(snap).forEach(k => tx._readRev[k] = snap[k]._rev || 0);
          const r = await fn(tx);
          if (hooks && hooks.beforeCommit) await hooks.beforeCommit(attempt);
          const conflict = Object.keys(tx._readRev).some(k => (docs[k] ? docs[k]._rev || 0 : 0) !== tx._readRev[k]);
          if (conflict) continue;
          Object.keys(tx._w || {}).forEach(k => { docs[k] = Object.assign({}, tx._w[k], { _rev: (docs[k] ? docs[k]._rev || 0 : 0) + 1 }); });
          return { r, attempts: attempt + 1 };
        }
        throw new Error('TX_FAILED');
      },
      updateFieldPath(key, path, value) { // setDoc merge / updateDoc dotted path
        docs[key] = docs[key] || {};
        let o = docs[key]; const ks = path.split('.');
        ks.slice(0, -1).forEach(k => { o[k] = o[k] || {}; o = o[k]; });
        o[ks[ks.length - 1]] = value;
      },
    };
  }

  const api = { PDF_ROWS, defaultVersion0, amountFor, pctToPerMillion, perMillionToPct, saleInstant, cairoMidnight, pickVersion,
    appendVersion, allocateSales, allocateTL, tlShare, saleWindow, computeSale, makeStore, MAX_VERSIONS };
  if (typeof module !== 'undefined') module.exports = api; else root.CommissionCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
