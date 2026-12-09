// Shared commission data layer (edit copy only). Loads lazily, writes only on explicit user save.
// Without any saved edit, forSale() returns null so every report keeps showing exactly what it shows today.
import './commission_core.js';
const C = globalThis.CommissionCore;
const FS_URL = 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
const TABLE_PATH = ['settings', 'commissionTable'];
const OV_PREFIX = 'commissionOverrides_';

const S = { years: new Set(), yearLoading: {}, loaded: false, loading: null, denied: false, error: null, versions: [C.defaultVersion0()], overrides: {}, reads: 0, writes: 0 };
const listeners = [];

async function realIO() {
  const [{ db, auth }, fs] = await Promise.all([import('./firebase-config.js'), import(FS_URL)]);
  const who = () => (auth && auth.currentUser && (auth.currentUser.email || auth.currentUser.uid)) || '';
  return {
    async getTable() { const s = await fs.getDoc(fs.doc(db, ...TABLE_PATH)); return { n: 1, data: s.exists() ? s.data() : null }; },
    async getOverrides(year) {
      const pre = OV_PREFIX + year + '-';
      const q = fs.query(fs.collection(db, 'settings'), fs.where(fs.documentId(), '>=', pre), fs.where(fs.documentId(), '<', pre + '\uf8ff'));
      const s = await fs.getDocs(q); const out = {}; s.docs.forEach(d => { out[d.id.slice(OV_PREFIX.length)] = d.data(); });
      return { n: Math.max(1, s.docs.length), data: out };
    },
    async saveVersion(build) {
      const ref = fs.doc(db, ...TABLE_PATH);
      return fs.runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        const cur = snap.exists() ? snap.data().versions : [C.defaultVersion0()];
        const next = build(cur);
        tx.set(ref, { versions: next, updatedAt: new Date().toISOString(), updatedBy: who() });
        return next;
      });
    },
    async setOverride(monthKey, saleId, value) {
      const ref = fs.doc(db, 'settings', OV_PREFIX + monthKey);
      const payload = { sales: { [saleId]: value === null ? fs.deleteField() : Object.assign({}, value, { at: new Date().toISOString(), by: who() }) } };
      await fs.setDoc(ref, payload, { mergeFields: [new fs.FieldPath('sales', saleId)] });
    },
  };
}
let _io = null;
const IO = async () => (globalThis.__COMM_IO || (_io = _io || await realIO()));
const mapErr = (e) => ({ ok: false, code: e && e.code || 'error', message: e && e.code === 'permission-denied' ? 'غير مسموح بالحفظ في قاعدة البيانات الحالية. لم يتم تغيير أي شيء.' : 'تعذر الحفظ. لم يتم تغيير أي شيء.' });
const notify = () => listeners.forEach(f => { try { f(); } catch (e) {} });

export async function load(force) {
  if (S.loaded && !force) return S;
  if (S.loading) return S.loading;
  S.loading = (async () => {
    try {
      const io = await IO();
      const y0 = String(new Date().getFullYear());
      const [t, o] = await Promise.all([io.getTable(), io.getOverrides(y0)]);
      S.reads += t.n + o.n; S.years.add(y0);
      S.versions = t.data && Array.isArray(t.data.versions) && t.data.versions.length ? t.data.versions : [C.defaultVersion0()];
      S.overrides = o.data || {};
      S.denied = false; S.error = null; S.loaded = true;
    } catch (e) { S.denied = !!(e && e.code === 'permission-denied'); S.error = e; }
    S.loading = null; notify(); return S;
  })();
  return S.loading;
}
export async function ensureYear(y) {
  y = String(y); if (S.years.has(y)) return S;
  if (S.yearLoading[y]) return S.yearLoading[y];
  S.yearLoading[y] = (async () => {
    try { const io = await IO(); const o = await io.getOverrides(y); S.reads += o.n; Object.assign(S.overrides, o.data || {}); S.years.add(y); }
    catch (e) { S.denied = !!(e && e.code === 'permission-denied'); S.error = e; }
    delete S.yearLoading[y]; notify(); return S;
  })();
  return S.yearLoading[y];
}
export const hasEdits = () => S.versions.length > 1 || Object.keys(S.overrides).some(m => S.overrides[m] && S.overrides[m].sales && Object.keys(S.overrides[m].sales).length);
const monthOf = (p) => String(p.statusDate || p.date || p.saleDate || '').slice(0, 7);
export const overrideFor = (p) => { const m = S.overrides[monthOf(p)]; return (m && m.sales && m.sales[p.id]) || null; };

export function compute(p) { return C.computeSale(p, S.versions, overrideFor(p) || {}); }

// What a report should show for a sale, or null to keep today's behaviour.
const rerender = () => { try { globalThis.updateReportData && globalThis.updateReportData(); } catch (e) {} try { globalThis.calculateAgentStatsVIP && globalThis.calculateAgentStatsVIP(); } catch (e) {} };
export function yearStatus(y) {
  y = String(y);
  if (S.error && !S.loading && !S.yearLoading[y] && (!S.loaded || !S.years.has(y))) return 'error';
  if (!S.loaded || !S.years.has(y)) return S.error && !S.loading ? 'error' : 'loading';
  return 'ready';
}
export function retry() { S.error = null; S.denied = false; S.loaded = false; S.years = new Set(); S.yearLoading = {}; S.loading = null; rerender(); }
// What a report should show for a sale. null = nothing to change. {pending:true,state:'loading'|'error'} = edits not known yet: the caller must not present the stored value as final.
export function forSale(p) {
  const yy = monthOf(p).slice(0, 4);
  if (/^\d{4}$/.test(yy)) {
    const st = yearStatus(yy);
    if (st !== 'ready') {
      if (st === 'loading' && !S.loading && !S.yearLoading[yy]) { (S.loaded ? ensureYear(yy) : load().then(() => ensureYear(yy))).then(rerender); }
      return { pending: true, state: st };
    }
  }
  const ov = overrideFor(p);
  if (!ov && S.versions.length < 2) return null;
  const r = compute(p);
  if (r.flags.includes('NO_SOURCE') || r.flags.includes('NO_SOLD_DATE') || r.flags.includes('ZERO_BY_RULE')) return null;
  const sales = r.rows.find(x => x.id === 'sales'), tl = r.rows.find(x => x.id === 'tl');
  if (!sales || !tl) return null;
  if (r.flags.includes('TL_TWO_TEAMS_UNALLOCATED')) return null; // two teams but not exactly 2 salespeople: no rule, keep stored values
  if (!ov && (r.frozen || r.versionFrom === 0)) return null; // old / uncertain sales keep their stored snapshot
  return { sales: sales.amount, tl: tl.amount, broker: r.broker, edited: !!ov, basis: ov ? 'override' : 'version', flags: r.flags, tlAllocation: r.tlAllocation, allocation: r.allocation };
}

// TL amount one team lead should see for a sale. total = forSale().tl when edits apply, else the stored amount. Split sales give that lead's share only.
export function tlFor(p, teamName, storedTotal) {
  const ce = forSale(p);
  const pending = !!(ce && ce.pending);
  const total = (ce && !pending) ? ce.tl : storedTotal;
  const sh = C.tlShare(p, total, teamName);
  return { pending, state: pending ? ce.state : undefined, split: sh !== null, amount: sh === null ? total : sh };
}
export async function saveDefaults(expectedLen, rows, brokers) {
  try {
    const io = await IO();
    const next = await io.saveVersion((cur) => {
      if (cur.length !== expectedLen) throw Object.assign(new Error('stale'), { code: 'stale' });
      return C.appendVersion(cur, rows, brokers, Date.now());
    });
    S.versions = next; S.writes++; notify(); return { ok: true, versions: next };
  } catch (e) { if (e && e.code === 'stale') return { ok: false, code: 'stale', message: 'الجدول اتغير من مكان تاني. حدّث الصفحة وراجع قبل الحفظ.' }; return mapErr(e); }
}
export async function saveOverride(p, value) {
  try {
    const io = await IO(); const m = monthOf(p);
    if (!/^\d{4}-\d{2}$/.test(m)) return { ok: false, code: 'no-month', message: 'البيعة بدون شهر بيع.' };
    await io.setOverride(m, p.id, value);
    S.overrides[m] = S.overrides[m] || { sales: {} }; S.overrides[m].sales = S.overrides[m].sales || {};
    if (value === null) delete S.overrides[m].sales[p.id]; else S.overrides[m].sales[p.id] = value;
    S.writes++; notify(); return { ok: true };
  } catch (e) { return mapErr(e); }
}
export const state = () => S;
export const onChange = (f) => listeners.push(f);
globalThis.__commEff = { forSale, tlFor, load, ensureYear, yearStatus, retry, hasEdits, compute, state, onChange };
export default globalThis.__commEff;
