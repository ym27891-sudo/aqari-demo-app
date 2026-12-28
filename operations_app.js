import { db, auth } from './firebase-config.js';
import {
    collection,
    doc,
    getDoc,
    getDocs,
    setDoc,
    addDoc,
    query,
    orderBy,
    limit,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
/* حساب فني مش شخص: الصفحة دي مش بتحمل auth.js، فبنعرّف نفس الفلتر محليًا.
   الحساب الفني (support) ممنوع يظهر في أي قايمة أشخاص: مرتبات، عمولات، كشوف، تيمات. */
if (typeof window.isTechAccount !== 'function') {
    window.isTechAccount = function (u) {
        if (!u) return false;
        if (u.isTechnicalAccount === true) return true;
        var r = String(u.role || '').trim().toLowerCase();
        var m = String(u.email || '').trim().toLowerCase();
        var n = String(u.username || '').trim().toLowerCase();
        return r === 'support' || m.indexOf('support@') === 0 || n === 'support';
    };
}
if (typeof window.onlyPeople !== 'function') {
    window.onlyPeople = function (arr) {
        return (Array.isArray(arr) ? arr : []).filter(function (u) { return !window.isTechAccount(u); });
    };
}

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"'`]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' }[c]));

// ==========================================
// 1. الدوال المساعدة والحالة العامة
// ==========================================
const LOCAL_STORAGE_OPS_KEY = 'aqari_demo1e387::aqari_operations_master_store_v2';
const LOCAL_VAULT_KEY = 'aqari_demo1e387::aqari_ops_vault_v1';
const ALL_CAMPAIGNS_KEY = '__ALL_CAMPAIGNS__';

const formatMoney = (num, decimals = 0) => {
    const n = Number(num) || 0;
    return n.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals
    });
};

const calcPct = (num, den) => {
    const n = Number(num) || 0;
    const d = Number(den) || 0;
    if (d <= 0) return '0%';
    return Math.round((n / d) * 100) + '%';
};

const MONTH_LABELS = {
    1: 'يناير (1)', 2: 'فبراير (2)', 3: 'مارس (3)', 4: 'أبريل (4)',
    5: 'مايو (5)', 6: 'يونيو (6)', 7: 'يوليو (7)', 8: 'أغسطس (8)',
    9: 'سبتمبر (9)', 10: 'أكتوبر (10)', 11: 'نوفمبر (11)', 12: 'ديسمبر (12)'
};

const state = {
    activeTab: 'sales',
    currentUserName: 'الإدارة',
    teams: [],
    users: [],
    properties: [],
    cancellations: [],
    kpiStore: {},         // docId -> data
    campaignStore: {},    // docId -> data
    campAgentStore: {},   // `${cleanCampId}_${agentId}_${year}_${month}` -> { leads, calls, visits }
    dailyLogsStore: [],   // array of { id, date, year, month, agentId, agentName, freshLeadsDone, totalCalls, visits, duplicate, delayLate, personal, createdBy }
    campaignNames: [],
    backupsList: [],

    // فلاتر قسم السيلز والتيمات
    selectedTeamId: 'ALL',
    selectedAgentId: 'TEAM_TOTAL',
    salesYear: new Date().getFullYear(),
    salesMonths: [new Date().getMonth() + 1],
    fromDate: '',
    toDate: '',

    // فلاتر قسم الكامبين
    selectedCampaign: ALL_CAMPAIGNS_KEY,
    campYear: new Date().getFullYear(),
    campMonths: [new Date().getMonth() + 1],

    kpiForm: {
        freshLeadsTarget: 150,
        freshLeadsDone: 0,
        totalCalls: 0,
        visits: 0,
        duplicate: 0,
        delayLate: 0,
        personal: 0,
        reservation: 0,
        cancelReservation: 0,
        doneDeal: 0,
        amountTarget: 0,
        amountDone: 0
    },

    campForm: {
        platform: 'Facebook - WhatsApp - Instagram - Tiktok',
        answer: 0,
        noAnswer: 0,
        notInterested: 0,
        followUp: 0,
        interested: 0,
        visits: 0,
        reservation: 0,
        doneDeal: 0,
        totalCost: 0,
        totalRevenue: 0
    },

    lineChartInstance: null,
    pieChartInstance: null,
    autoSaveTimer: null
};

// قراءة وحفظ فوري في LocalStorage + settings/operationsData لضمان عدم ضياع أي رقم أبداً
function loadFromLocalCache() {
    try {
        const raw = localStorage.getItem(LOCAL_STORAGE_OPS_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed.kpiStore) state.kpiStore = { ...parsed.kpiStore, ...state.kpiStore };
        if (parsed.campaignStore) state.campaignStore = { ...parsed.campaignStore, ...state.campaignStore };
        if (parsed.campAgentStore) state.campAgentStore = { ...parsed.campAgentStore, ...state.campAgentStore };
        if (Array.isArray(parsed.dailyLogsStore)) state.dailyLogsStore = parsed.dailyLogsStore;
        if (Array.isArray(parsed.campaignNames)) {
            parsed.campaignNames.forEach(c => {
                if (c && !state.campaignNames.includes(c)) state.campaignNames.push(c);
            });
        }
    } catch (e) {}
}

function saveToLocalCacheImmediately() {
    try {
        localStorage.setItem(LOCAL_STORAGE_OPS_KEY, JSON.stringify({
            kpiStore: state.kpiStore,
            campaignStore: state.campaignStore,
            campAgentStore: state.campAgentStore,
            dailyLogsStore: state.dailyLogsStore,
            campaignNames: state.campaignNames,
            updatedAt: new Date().toISOString()
        }));
    } catch (e) {}
}

/* ===== حماية من الفراغ الكاذب =====
   لو قراءة السيرفر فشلت أو رجعت من الكاش فاضي، بنستخدم آخر نسخة كاملة محفوظة على الجهاز
   وبنعرض شريط واضح فيه وقت النسخة وزرار إعادة محاولة. مفيش جدول فاضي من غير سبب ظاهر. */
const OPS_DATA_CACHE_KEY = 'aqari_demo1e387::aqari_ops_data_cache_v1';

function saveOpsDataCache() {
    try {
        localStorage.setItem(OPS_DATA_CACHE_KEY, JSON.stringify({
            properties: state.properties,
            teams: state.teams,
            cancellations: state.cancellations,
            savedAt: new Date().toISOString()
        }));
    } catch (e) {
        console.warn('ops data cache save skipped:', e && e.message);
    }
}

function restoreOpsDataCache() {
    try {
        const raw = localStorage.getItem(OPS_DATA_CACHE_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw);
        if (!p || !Array.isArray(p.properties) || p.properties.length === 0) return null;
        return {
            properties: p.properties,
            teams: Array.isArray(p.teams) ? p.teams : [],
            cancellations: Array.isArray(p.cancellations) ? p.cancellations : [],
            savedAt: p.savedAt || ''
        };
    } catch (e) {
        return null;
    }
}

function opsTimeText(iso) {
    try {
        const d = new Date(iso);
        if (isNaN(d.getTime())) return '';
        const p = (n) => String(n).padStart(2, '0');
        return p(d.getDate()) + '/' + p(d.getMonth() + 1) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    } catch (e) { return ''; }
}

function showOpsDataBanner(kind, savedAt) {
    try {
        let d = document.getElementById('opsDataBar');
        if (!d) {
            d = document.createElement('div');
            d.id = 'opsDataBar';
            (document.body || document.documentElement).appendChild(d);
        }
        d.style.cssText = 'position:fixed;left:0;right:0;bottom:0;z-index:2147483000;background:' +
            (kind === 'cache' ? '#7a5a1f' : '#7a2e2e') +
            ';color:#fff;text-align:center;padding:8px;font:700 13px sans-serif;display:block';
        d.textContent = '';
        const s = document.createElement('span');
        const when = opsTimeText(savedAt);
        s.textContent = (kind === 'cache'
            ? 'الداتا مجبتش من السيرفر. الأرقام المعروضة من آخر نسخة محفوظة' + (when ? ' (' + when + ')' : '') + '.'
            : 'الداتا مجبتش من السيرفر ومفيش نسخة محفوظة على الجهاز، فالأرقام تحت مش كاملة.') + ' ';
        d.appendChild(s);
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = '🔄 إعادة المحاولة';
        b.style.cssText = 'background:#fff;color:#3a1d1d;border:0;border-radius:6px;padding:4px 10px;font:700 13px sans-serif;cursor:pointer';
        b.onclick = function () { hideOpsDataBanner(); loadAllOperationsData(); };
        d.appendChild(b);
        opsSyncBannerPadding();
    } catch (e) {}
}

/* الشريط مثبّت تحت الشاشة، فلازم الصفحة تسيب مساحة بقدر ارتفاعه
   عشان ما يغطيش آخر صف في الجدول (وبيتحسب تاني على الموبايل لما النص يلف). */
let __opsBodyPadOrig = null;
function opsSyncBannerPadding() {
    try {
        const d = document.getElementById('opsDataBar');
        const body = document.body;
        if (!body) return;
        const showing = !!d && d.style.display !== 'none' && d.offsetHeight > 0;
        if (showing) {
            if (__opsBodyPadOrig === null) __opsBodyPadOrig = body.style.paddingBottom || '';
            body.style.paddingBottom = (d.offsetHeight + 10) + 'px';
        } else if (__opsBodyPadOrig !== null) {
            body.style.paddingBottom = __opsBodyPadOrig;
            __opsBodyPadOrig = null;
        }
    } catch (e) {}
}
try {
    if (!window.__opsBannerResizeBound) {
        window.__opsBannerResizeBound = true;
        window.addEventListener('resize', function () { opsSyncBannerPadding(); });
        window.addEventListener('orientationchange', function () { setTimeout(opsSyncBannerPadding, 150); });
    }
} catch (e) {}

function hideOpsDataBanner() {
    try {
        const d = document.getElementById('opsDataBar');
        if (d) d.style.display = 'none';
        opsSyncBannerPadding();
    } catch (e) {}
}

async function syncMasterOperationsSettingsDoc() {
    saveToLocalCacheImmediately();
    const badge = document.getElementById('opsAutoSaveStatus');
    if (badge) badge.innerText = 'جاري الحفظ التلقائي... ⏳';

    try {
        await setDoc(doc(db, 'settings', 'operationsData'), {
            kpiStore: state.kpiStore,
            campaignStore: state.campaignStore,
            campAgentStore: state.campAgentStore,
            dailyLogsStore: state.dailyLogsStore,
            campaignNames: state.campaignNames,
            updatedAt: new Date().toISOString(),
            updatedBy: state.currentUserName
        }, { merge: true });

        if (badge) badge.innerText = 'تم الحفظ تلقائياً ✅';
    } catch (e) {
        console.warn('Cloud settings sync warning:', e);
        if (badge) badge.innerText = 'محفوظ محلياً ✅';
    }
}

function triggerDebouncedAutoSave(type) {
    if (type === 'sales') {
        const year = state.salesYear;
        const month = state.salesMonths[0] || (new Date().getMonth() + 1);
        const docId = state.selectedAgentId === 'TEAM_TOTAL'
            ? `TEAM_${state.selectedTeamId}_${year}_${month}`
            : `${state.selectedAgentId}_${year}_${month}`;
        state.kpiStore[docId] = {
            ...state.kpiForm,
            year,
            month,
            updatedAt: new Date().toISOString(),
            updatedBy: state.currentUserName
        };
    } else if (type === 'campaign' && state.selectedCampaign !== ALL_CAMPAIGNS_KEY) {
        const campName = state.selectedCampaign;
        const year = state.campYear;
        const month = state.campMonths[0] || (new Date().getMonth() + 1);
        const docId = `${cleanCampId(campName)}_${year}_${month}`;
        state.campaignStore[docId] = {
            ...state.campForm,
            campaignName: campName,
            year,
            month,
            updatedAt: new Date().toISOString(),
            updatedBy: state.currentUserName
        };
    }

    saveToLocalCacheImmediately();
    const badge = document.getElementById('opsAutoSaveStatus');
    if (badge) badge.innerText = 'جاري الحفظ... ⏳';

    if (state.autoSaveTimer) clearTimeout(state.autoSaveTimer);
    state.autoSaveTimer = setTimeout(() => {
        syncMasterOperationsSettingsDoc();
    }, 600);
}

// ==========================================
// 2. التحقق من الصلاحية وتحميل البيانات
// ==========================================
onAuthStateChanged(auth, async (user) => {
    const statusEl = document.getElementById('opsUserStatusText');
    if (!user) {
        alert('🔒 يرجى تسجيل الدخول أولاً');
        window.location.href = 'index.html';
        return;
    }

    try {
        const [usersSnap, rolesSnap] = await Promise.all([
            getDocs(collection(db, 'users')),
            getDocs(collection(db, 'roles'))
        ]);

        const allUsers = usersSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        const allRoles = rolesSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        const myDoc = allUsers.find(u => u.id === user.uid || (u.email && u.email.toLowerCase() === user.email?.toLowerCase()));
        const rawRole = myDoc?.role || 'sales';
        const isSuperAdmin = user.email?.toLowerCase() === 'ym27891@gmail.com' || String(rawRole).trim().toLowerCase() === 'admin';

        let hasOpsPermission = isSuperAdmin;
        let myPerms = {};
        if (!hasOpsPermission) {
            const roleObj = allRoles.find(r => r.name === rawRole);
            myPerms = roleObj && roleObj.perms ? roleObj.perms : {};
            hasOpsPermission = !!(myPerms.canManageOperations);
        }
        globalThis.__opsBrokerEditAll = isSuperAdmin || !!(myPerms.canEditBrokerAll);

        if (!hasOpsPermission) {
            alert('⛔ عفواً، ليس لديك صلاحية الدخول لصفحة الأوبريشن.');
            window.location.href = 'index.html';
            return;
        }

        state.currentUserName = myDoc?.name || user.email || 'أدمن الأوبريشن';
        if (statusEl) {
            statusEl.innerText = `مرحباً: ${state.currentUserName} | مؤمّن بالكامل ✔️`;
        }

        state.users = window.onlyPeople(allUsers);
        await loadAllOperationsData();
    } catch (err) {
        console.error('Operations Init Error:', err);
        if (statusEl) statusEl.innerText = 'تم التحميل';
        await loadAllOperationsData();
    }
});

async function loadAllOperationsData() {
    loadFromLocalCache();

    try {
        const [
            teamsSnap,
            propsSnap,
            cancelsSnap,
            opsSettingsSnap,
            compConfigSnap,
            kpisSnap,
            campsSnap
        ] = await Promise.race([Promise.all([
            getDocs(collection(db, 'teams')),
            getDocs(collection(db, 'properties')),
            getDocs(collection(db, 'cancellations')).catch(() => ({ docs: [] })),
            getDoc(doc(db, 'settings', 'operationsData')).catch(() => null),
            getDoc(doc(db, 'settings', 'companyConfig')).catch(() => null),
            getDocs(collection(db, 'operations_kpis')).catch(() => ({ docs: [] })),
            getDocs(collection(db, 'operations_campaigns')).catch(() => ({ docs: [] }))
        ]), new Promise((_, rej) => setTimeout(() => rej(new Error('ops-load-timeout')), 15000))]);

        const serverReached = !(propsSnap && propsSnap.metadata && propsSnap.metadata.fromCache);
        let rawProps = propsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        let rawTeams = teamsSnap.docs.map(d => ({ id: d.id, ...d.data() }));
        let rawCancels = cancelsSnap.docs.map(d => ({ id: d.id, ...d.data() }));

        /* لو السيرفر مجابش (قراءة من الكاش المحلي أو صفر وحدات) بنعرض آخر نسخة محفوظة مع شريط واضح،
           بدل ما التقارير تطلع فاضية والناس تفتكر إن مفيش بيعات. */
        if (!serverReached || rawProps.length === 0) {
            const saved = restoreOpsDataCache();
            if (saved) {
                rawProps = saved.properties;
                rawTeams = saved.teams;
                rawCancels = saved.cancellations;
                showOpsDataBanner('cache', saved.savedAt);
            } else {
                showOpsDataBanner('failed', null);
            }
        } else {
            hideOpsDataBanner();
        }

        state.teams = rawTeams;
        state.properties = deduplicateProperties(rawProps);
        state.cancellations = rawCancels;

        kpisSnap.docs.forEach(d => {
            state.kpiStore[d.id] = { id: d.id, ...d.data() };
        });

        const campSet = new Set(state.campaignNames);
        campsSnap.docs.forEach(d => {
            const data = d.data();
            state.campaignStore[d.id] = { id: d.id, ...data };
            if (data.campaignName) campSet.add(data.campaignName.trim());
        });

        if (opsSettingsSnap && opsSettingsSnap.exists()) {
            const opsData = opsSettingsSnap.data();
            if (opsData.kpiStore) state.kpiStore = { ...state.kpiStore, ...opsData.kpiStore };
            if (opsData.campaignStore) state.campaignStore = { ...state.campaignStore, ...opsData.campaignStore };
            if (opsData.campAgentStore) state.campAgentStore = { ...state.campAgentStore, ...opsData.campAgentStore };
            if (Array.isArray(opsData.dailyLogsStore) && opsData.dailyLogsStore.length > 0) {
                state.dailyLogsStore = opsData.dailyLogsStore;
            }
            if (Array.isArray(opsData.campaignNames)) {
                opsData.campaignNames.forEach(c => { if (c) campSet.add(String(c).trim()); });
            }
        }

        if (compConfigSnap && compConfigSnap.exists()) {
            const cfg = compConfigSnap.data();
            if (Array.isArray(cfg.savedCampaigns)) {
                cfg.savedCampaigns.forEach(c => { if (c) campSet.add(String(c).trim()); });
            }
            if (cfg.logoBase64) {
                const logoImg = document.getElementById('opsCompanyLogoImg');
                const logoSvg = document.getElementById('opsDefaultLogoSvg');
                if (logoImg && logoSvg) {
                    logoImg.src = cfg.logoBase64;
                    logoImg.classList.remove('hidden');
                    logoSvg.classList.add('hidden');
                }
            }
        }

        state.properties.forEach(p => {
            const cName = p.companyCampaignName || p.campaignName || '';
            if (cName && typeof cName === 'string' && cName.trim()) {
                campSet.add(cName.trim());
            }
        });

        if (campSet.size === 0) campSet.add('حملة إعلانية 1');
        state.campaignNames = Array.from(campSet);
        if (!state.selectedCampaign) {
            state.selectedCampaign = ALL_CAMPAIGNS_KEY;
        }

        saveToLocalCacheImmediately();
        if (serverReached && rawProps.length > 0) saveOpsDataCache();

        if (state.teams.length > 0) {
            state.selectedTeamId = state.teams[0].id;
        } else {
            state.selectedTeamId = 'ALL';
        }
        state.selectedAgentId = 'TEAM_TOTAL';

        const dailyDateInput = document.getElementById('dailyLogDate');
        if (dailyDateInput && !dailyDateInput.value) {
            dailyDateInput.value = new Date().toISOString().slice(0, 10);
        }

        renderSalesMonthsBar();
        renderCampMonthsBar();
        renderTeamsButtons();
        renderTeamMembersButtons();
        populateDailyLogAgentDropdown();
        populateCampMatrixTeamDropdown();
        refreshSalesReportUI();

        renderCampaignSelectDropdown();
        refreshCampaignReportUI();
    } catch (e) {
        console.error('Error loading operations data:', e);
        const saved = restoreOpsDataCache();
        if (saved) {
            state.properties = deduplicateProperties(saved.properties);
            state.teams = saved.teams;
            state.cancellations = saved.cancellations;
            showOpsDataBanner('cache', saved.savedAt);
            try {
                renderSalesMonthsBar();
                renderCampMonthsBar();
                renderTeamsButtons();
                renderTeamMembersButtons();
                populateDailyLogAgentDropdown();
                populateCampMatrixTeamDropdown();
                refreshSalesReportUI();
                renderCampaignSelectDropdown();
                refreshCampaignReportUI();
            } catch (e2) { console.error('ops render after cache restore failed:', e2); }
        } else {
            showOpsDataBanner('failed', null);
        }
    }
}

function deduplicateProperties(list) {
    const map = new Map();
    const norm = (s) => String(s || '').trim().toLowerCase();
    list.forEach(p => {
        const key = norm(p.code) ? `C:${norm(p.code)}` : `ID:${p.id}`;
        if (!map.has(key)) {
            map.set(key, p);
        } else {
            const old = map.get(key);
            const rank = (x) => (x.status === 'تم البيع' ? 3 : (x.status === 'تم الحجز' ? 2 : 1));
            if (rank(p) >= rank(old)) map.set(key, { ...old, ...p });
        }
    });
    return Array.from(map.values());
}

// ==========================================
// 3. التبديل بين التابات الرئيسية
// ==========================================
window.__opsGetProps = () => state.properties;
// current account team of a salesperson by name (same lookup the team filter uses for sales that have no team stored). Read only, uses data already loaded.
window.__opsTeamOfAgent = (name) => {
    const n = String(name || '').trim();
    if (!n || n === 'مجلس الإدارة') return '';
    const u = (state.users || []).find((x) => String(x.name || '').trim() === n);
    if (!u || !u.teamId) return '';
    const t = (state.teams || []).find((x) => x.id === u.teamId || x.name === u.teamId);
    return t ? String(t.name || '') : '';
};
window.switchOpsTab = (tab) => {
    state.activeTab = tab;
    ['sales', 'campaigns', 'vault', 'commissions'].forEach(t => {
        document.getElementById(`opsTab_${t}`)?.classList.toggle('hidden', t !== tab);
        document.getElementById(`tabBtn_${t}`)?.classList.toggle('active', t === tab);
    });
    if (tab === 'sales') refreshSalesReportUI();
    if (tab === 'campaigns') refreshCampaignReportUI();
    if (tab === 'vault') window.loadVaultHistory();
    if (tab === 'commissions' && window.renderOpsCommissions) window.renderOpsCommissions();
};

// ==========================================
// 4. سجل الإدخال اليومي بالتاريخ (Daily Activity Log)
// ==========================================
window.toggleDailyLogPanel = (agentId = null) => {
    const panel = document.getElementById('opsDailyLogPanel');
    if (!panel) return;
    if (agentId) {
        panel.classList.remove('hidden');
        populateDailyLogAgentDropdown(agentId);
        window.renderDailyLogsTable();
        panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
    }
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
        populateDailyLogAgentDropdown();
        window.renderDailyLogsTable();
    }
};

function populateDailyLogAgentDropdown(forceAgentId = null) {
    const sel = document.getElementById('dailyLogAgentSelect');
    if (!sel) return;
    const members = getTeamMembersList(state.selectedTeamId);
    const activeId = forceAgentId || (state.selectedAgentId !== 'TEAM_TOTAL' ? state.selectedAgentId : (members[0]?.id || ''));
    sel.innerHTML = members.map(m => `<option value="${m.id}" ${m.id === activeId ? 'selected' : ''}>${esc(m.name || m.email || 'سيلز')}</option>`).join('');
}

window.addDailyLogEntry = async () => {
    const dateVal = document.getElementById('dailyLogDate')?.value || new Date().toISOString().slice(0, 10);
    const agentId = document.getElementById('dailyLogAgentSelect')?.value;
    if (!agentId) return alert('يرجى اختيار السيلز أولاً');

    const agentObj = state.users.find(u => u.id === agentId);
    const parts = dateVal.split('-');
    const year = Number(parts[0]) || state.salesYear;
    const month = Number(parts[1]) || (state.salesMonths[0] || 1);

    const fresh = Number(document.getElementById('dailyLogFresh')?.value) || 0;
    const calls = Number(document.getElementById('dailyLogCalls')?.value) || 0;
    const visits = Number(document.getElementById('dailyLogVisits')?.value) || 0;
    const duplicate = Number(document.getElementById('dailyLogDuplicate')?.value) || 0;
    const delay = Number(document.getElementById('dailyLogDelay')?.value) || 0;
    const personal = Number(document.getElementById('dailyLogPersonal')?.value) || 0;

    if (fresh === 0 && calls === 0 && visits === 0 && duplicate === 0 && delay === 0 && personal === 0) {
        return alert('يرجى إدخال رقم واحد على الأقل لحفظ اليومية');
    }

    const entry = {
        id: `DL_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        date: dateVal,
        year,
        month,
        agentId,
        agentName: agentObj?.name || agentObj?.email || 'سيلز',
        freshLeadsDone: fresh,
        totalCalls: calls,
        visits,
        duplicate,
        delayLate: delay,
        personal,
        createdBy: state.currentUserName,
        createdAt: new Date().toISOString()
    };

    state.dailyLogsStore.unshift(entry);
    recalculateAgentMonthlyKpiFromDailyLogs(agentId, year, month);

    ['dailyLogFresh', 'dailyLogCalls', 'dailyLogVisits', 'dailyLogDuplicate', 'dailyLogDelay', 'dailyLogPersonal'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.value = '0';
    });

    await syncMasterOperationsSettingsDoc();
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};

window.deleteDailyLogEntry = async (logId) => {
    const idx = state.dailyLogsStore.findIndex(x => x.id === logId);
    if (idx === -1) return;
    const target = state.dailyLogsStore[idx];
    if (!confirm(`حذف يومية (${target.agentName}) بتاريخ ${target.date}؟`)) return;

    state.dailyLogsStore.splice(idx, 1);
    recalculateAgentMonthlyKpiFromDailyLogs(target.agentId, target.year, target.month);
    await syncMasterOperationsSettingsDoc();
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};

function recalculateAgentMonthlyKpiFromDailyLogs(agentId, year, month) {
    const logs = state.dailyLogsStore.filter(l => l.agentId === agentId && Number(l.year) === Number(year) && Number(l.month) === Number(month));
    const docId = `${agentId}_${year}_${month}`;
    const existing = state.kpiStore[docId] || {};

    let fresh = 0, calls = 0, visits = 0, dup = 0, delay = 0, pers = 0;
    logs.forEach(l => {
        fresh += Number(l.freshLeadsDone) || 0;
        calls += Number(l.totalCalls) || 0;
        visits += Number(l.visits) || 0;
        dup += Number(l.duplicate) || 0;
        delay += Number(l.delayLate) || 0;
        pers += Number(l.personal) || 0;
    });

    state.kpiStore[docId] = {
        ...existing,
        agentId,
        year: Number(year),
        month: Number(month),
        freshLeadsTarget: existing.freshLeadsTarget !== undefined ? Number(existing.freshLeadsTarget) : 150,
        freshLeadsDone: fresh,
        totalCalls: calls,
        visits,
        duplicate: dup,
        delayLate: delay,
        personal: pers,
        updatedAt: new Date().toISOString(),
        updatedBy: state.currentUserName
    };
}

window.renderDailyLogsTable = () => {
    const tbody = document.getElementById('opsDailyLogsTableBody');
    if (!tbody) return;

    const selAgentId = document.getElementById('dailyLogAgentSelect')?.value || '';
    const logs = state.dailyLogsStore.filter(l => {
        if (Number(l.year) !== Number(state.salesYear)) return false;
        if (!state.salesMonths.includes(Number(l.month))) return false;
        if (state.selectedAgentId !== 'TEAM_TOTAL') return l.agentId === state.selectedAgentId;
        if (selAgentId) return l.agentId === selAgentId;
        return true;
    });

    if (logs.length === 0) {
        tbody.innerHTML = `<tr><td colspan="10" class="py-5 text-slate-400 text-xs">لا توجد يوميات مسجلة لهذا السيلز في هذا الشهر بعد — أدخل الأرقام بالأعلى واضغط "+ حفظ اليوم".</td></tr>`;
        return;
    }

    tbody.innerHTML = logs.map(l => `
        <tr class="hover:bg-amber-50/40">
            <td class="eng-num text-xs font-black">${esc(l.date)}</td>
            <td class="font-black text-slate-900">${esc(l.agentName)}</td>
            <td class="eng-num text-blue-800">${l.freshLeadsDone}</td>
            <td class="eng-num text-emerald-800">${l.totalCalls}</td>
            <td class="eng-num text-purple-800">${l.visits}</td>
            <td class="eng-num">${l.duplicate}</td>
            <td class="eng-num text-rose-700">${l.delayLate}</td>
            <td class="eng-num">${l.personal}</td>
            <td class="text-xs text-slate-500">${esc(l.createdBy || '-')}</td>
            <td>
                <button type="button" onclick="window.deleteDailyLogEntry('${l.id}')" class="px-2 py-0.5 bg-rose-100 hover:bg-rose-200 text-rose-800 rounded text-xs font-black">🗑️</button>
            </td>
        </tr>
    `).join('');
};

// ==========================================
// 5. إدارة التيمات وأفراد السيلز والفلاتر
// ==========================================
function getTeamMembersList(teamId) {
    const validUsers = state.users.filter(u => {
        const r = String(u.role || '').toLowerCase();
        return r !== 'blocked' && r !== 'pending' && r !== 'customer' && r !== 'client';
    });

    if (!teamId || teamId === 'ALL') return validUsers;
    if (teamId === 'NO_TEAM') return validUsers.filter(u => !u.teamId);

    const teamObj = state.teams.find(t => t.id === teamId);
    return validUsers.filter(u => {
        if (u.teamId === teamId) return true;
        if (teamObj && u.teamId === teamObj.name) return true;
        if (teamObj && Array.isArray(teamObj.members) && (teamObj.members.includes(u.id) || teamObj.members.includes(u.name))) return true;
        return false;
    });
}

/* عدّاد التيمات في الهيدر بيبدأ من نص ثابت في الصفحة، فكان بيلمع قبل الداتا.
   بنفضيه أول ما الملف يشتغل، والرندر بيكتبه بعد ما التيمات توصل. */
try {
    const __badge0 = document.getElementById('opsTeamsCountBadge');
    if (__badge0) __badge0.innerText = '';
} catch (_) {}
function renderTeamsButtons() {
    const container = document.getElementById('opsTeamsContainer');
    const badge = document.getElementById('opsTeamsCountBadge');
    if (!container) return;
    /* البادج كان بيعد التيمات بس والأزرار أكتر منه. بقى يقول اللي معروض فعلاً. */
    if (badge) badge.innerText = state.teams.length ? `${state.teams.length} تيمات + عرض الكل + بدون تيم` : '';

    let html = `
        <button type="button" onclick="window.selectOpsTeam('ALL')" class="ops-chip ${state.selectedTeamId === 'ALL' ? 'is-on' : ''}">
            🏢 كل الشركة (${getTeamMembersList('ALL').length})
        </button>
    `;

    state.teams.forEach(t => {
        const count = getTeamMembersList(t.id).length;
        const active = state.selectedTeamId === t.id;
        html += `
            <button type="button" onclick="window.selectOpsTeam('${t.id}')" class="ops-chip ${active ? 'is-on' : ''}">
                👥 ${esc(t.name || 'تيم')} <span class="text-[10px] opacity-85">(${count})</span>
            </button>
        `;
    });

    const noTeamCount = getTeamMembersList('NO_TEAM').length;
    if (noTeamCount > 0) {
        const activeNo = state.selectedTeamId === 'NO_TEAM';
        html += `
            <button type="button" onclick="window.selectOpsTeam('NO_TEAM')" class="ops-chip ${activeNo ? 'is-on' : ''}">
                👤 بدون تيم (${noTeamCount})
            </button>
        `;
    }

    container.innerHTML = html;
}

window.selectOpsTeam = (teamId) => {
    state.selectedTeamId = teamId;
    state.selectedAgentId = 'TEAM_TOTAL';
    renderTeamsButtons();
    renderTeamMembersButtons();
    populateDailyLogAgentDropdown();
    refreshSalesReportUI();
};

function renderTeamMembersButtons() {
    const container = document.getElementById('opsMembersContainer');
    const allBox = document.getElementById('opsMembersAll');
    const badge = document.getElementById('opsActiveTargetBadge');
    if (!container) return;

    const members = getTeamMembersList(state.selectedTeamId);
    const isTotal = state.selectedAgentId === 'TEAM_TOTAL';

    const allHtml = `
        <button type="button" onclick="window.selectOpsAgent('TEAM_TOTAL')" class="ops-chip is-all ${isTotal ? 'is-on' : ''}" style="height:40px;padding:0 14px">
            📊 التحليل الشامل للتيم ككل (${members.length})
        </button>
    `;
    if (allBox) allBox.innerHTML = allHtml;

    let html = '';
    members.forEach(m => {
        const active = state.selectedAgentId === m.id;
        const nm = String(m.name || m.email || 'سيلز').replace(/"/g, '&quot;');
        html += `
            <button type="button" data-name="${nm.toLowerCase()}" title="${esc(nm)}" onclick="window.selectOpsAgent('${m.id}')" class="ops-chip ${active ? 'is-on' : ''}">
                👤 ${esc(m.name || m.email || 'سيلز')}
            </button>
        `;
    });

    container.innerHTML = html;
    window.filterOpsMembers();
    if (badge) {
        if (isTotal) {
            badge.innerText = 'وضع العرض: التحليل الشامل للتيم';
        } else {
            const ag = members.find(x => x.id === state.selectedAgentId);
            badge.innerText = `تقرير فردي: ${ag?.name || 'سيلز'}`;
        }
    }
}

// بحث بالاسم: يخفي/يظهر الأزرار فقط (لا قراءة من قاعدة البيانات ولا تغيير في الاختيار)
window.filterOpsMembers = (q) => {
    const input = document.getElementById('opsMemberSearch');
    const term = String(q !== undefined ? q : (input ? input.value : '')).trim().toLowerCase();
    const container = document.getElementById('opsMembersContainer');
    const hint = document.getElementById('opsMembersHint');
    if (!container) return;
    const btns = Array.from(container.querySelectorAll('button[data-name]'));
    let shown = 0;
    btns.forEach(b => {
        const ok = !term || (b.getAttribute('data-name') || '').includes(term);
        b.style.display = ok ? '' : 'none';
        if (ok) shown++;
    });
    if (hint) {
        hint.innerText = term
            ? `نتيجة البحث: ${shown} من ${btns.length}`
            : (btns.length > 12 ? `${btns.length} سيلز، الباقي بالتمرير لتحت داخل المربع أو بالبحث` : '');
    }
};

window.selectOpsAgent = (agentId) => {
    state.selectedAgentId = agentId;
    renderTeamMembersButtons();
    populateDailyLogAgentDropdown(agentId !== 'TEAM_TOTAL' ? agentId : null);
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};


// تمييز زر الكوارتر / كل السنة حسب الشهور المختارة فعلاً (مطابقة تامة فقط)
function updateQuarterButtons(kind, months) {
    const set = new Set((months || []).map(Number));
    document.querySelectorAll(`button[data-q="${kind}"]`).forEach(b => {
        const want = String(b.getAttribute('data-months') || '').split(',').map(Number);
        const on = want.length === set.size && want.every(x => set.has(x));
        b.classList.toggle('is-on', on);
    });
}

function renderSalesMonthsBar() {
    const bar = document.getElementById('opsSalesMonthsBar');
    if (!bar) return;
    let html = '';
    for (let m = 1; m <= 12; m++) {
        const sel = state.salesMonths.includes(m);
        html += `
            <button type="button" onclick="window.toggleSalesMonth(${m})" class="py-1.5 px-1 rounded-lg border text-[11px] font-black transition ${sel ? 'bg-blue-700 text-white border-blue-800 shadow-sm' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">
                شهر ${m}
            </button>
        `;
    }
    bar.innerHTML = html;
    updateQuarterButtons('sales', state.salesMonths);
}

window.toggleSalesMonth = (m) => {
    const idx = state.salesMonths.indexOf(m);
    if (idx > -1) {
        if (state.salesMonths.length === 1) return alert('يجب اختيار شهر واحد على الأقل');
        state.salesMonths.splice(idx, 1);
    } else {
        state.salesMonths.push(m);
    }
    state.salesMonths.sort((a, b) => a - b);
    renderSalesMonthsBar();
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};

window.setSalesMonths = (arr) => {
    state.salesMonths = [...arr].sort((a, b) => a - b);
    renderSalesMonthsBar();
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};

window.onSalesFilterChange = () => {
    state.salesYear = Number(document.getElementById('opsYearSelect')?.value) || new Date().getFullYear();
    state.fromDate = document.getElementById('opsFromDate')?.value || '';
    state.toDate = document.getElementById('opsToDate')?.value || '';
    window.renderDailyLogsTable();
    refreshSalesReportUI();
};

window.clearSalesDates = () => {
    const f = document.getElementById('opsFromDate');
    const t = document.getElementById('opsToDate');
    if (f) f.value = '';
    if (t) t.value = '';
    state.fromDate = '';
    state.toDate = '';
    refreshSalesReportUI();
};

// ==========================================
// 6. حساب المبيعات والحجوزات مع حفظ التيم التاريخي للبيعة
// ==========================================
function getPropPrice(p) {
    let price = Number(p.priceAtSale) || Number(p.price) || 0;
    if (price === 0 && typeof p.price === 'string') {
        price = Number(p.price.replace(/[^0-9.]+/g, '')) || 0;
    }
    return price;
}

function isDateMatchingFilter(dateStr, year, monthsArr, fromD, toD) {
    if (!dateStr) return false;
    const cleanDate = String(dateStr).trim().slice(0, 10);
    if (fromD || toD) {
        if (fromD && cleanDate < fromD) return false;
        if (toD && cleanDate > toD) return false;
        return true;
    }
    const parts = cleanDate.split('-');
    if (parts.length < 2) return false;
    const y = Number(parts[0]);
    const m = Number(parts[1]);
    return y === Number(year) && monthsArr.includes(m);
}

function getAgentShareInProperty(p, agentName) {
    if (!agentName) return 0;
    if (p.commissionSource === 'indirect' || p.isBoardSale) return 0;

    const targetNorm = String(agentName).trim().toLowerCase();
    const rawSalesName = String(p.salesName || p.soldBy || '').trim();
    if (!rawSalesName || rawSalesName === 'مجلس الإدارة') return 0;

    const names = rawSalesName
        .split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/)
        .map(n => n.trim().toLowerCase())
        .filter(n => n.length > 0);

    const sharedSecondNorm = String(p.sharedWithName || '').trim().toLowerCase();

    if (names.length >= 2) {
        const firstPct = Number(p.sharedFirstTargetPct ?? p.sharedPercentage ?? p.sharedFirstPct ?? 50);
        const secondPct = Number(p.sharedSecondTargetPct ?? (100 - firstPct));
        if (names[0] === targetNorm) return firstPct / 100;
        if (names[1] === targetNorm) return secondPct / 100;
    } else if (sharedSecondNorm && (names[0] === targetNorm || sharedSecondNorm === targetNorm)) {
        const firstPct = Number(p.sharedFirstTargetPct ?? p.sharedPercentage ?? p.sharedFirstPct ?? 50);
        const secondPct = Number(p.sharedSecondTargetPct ?? (100 - firstPct));
        if (names[0] === targetNorm) return firstPct / 100;
        if (sharedSecondNorm === targetNorm) return secondPct / 100;
    } else if (names[0] === targetNorm || rawSalesName.toLowerCase() === targetNorm) {
        return 1;
    }

    return 0;
}

// فحص ذكي هل البيعة تخص التيم المحدد (مع احترام التيم المسجل وقت البيعة dealTeamId / dealTeamName حتى لو السيلز انتقل لتيم آخر لاحقاً)
function doesPropertyBelongToTeamAtDealTime(p, agentObj, filterTeamId) {
    if (!filterTeamId || filterTeamId === 'ALL') return true;
    const teamObj = state.teams.find(t => t.id === filterTeamId);
    const recordedTeamId = p.dealTeamId || p.teamIdAtSale || p.customTeamId || '';
    const recordedTeamName = p.dealTeamName || p.teamNameAtSale || p.customTeamName || '';

    if (recordedTeamId || recordedTeamName) {
        if (filterTeamId === 'NO_TEAM') {
            return recordedTeamId === 'NO_TEAM' || recordedTeamName === 'بدون تيم';
        }
        if (recordedTeamId && recordedTeamId === filterTeamId) return true;
        if (teamObj && recordedTeamName && recordedTeamName.trim() === String(teamObj.name || '').trim()) return true;
        return false;
    }

    // في حالة البيعات القديمة غير المسجل عليها تيم وقت البيعة، نرجع لتيم السيلز الحالي
    if (filterTeamId === 'NO_TEAM') return !agentObj?.teamId;
    if (agentObj?.teamId === filterTeamId) return true;
    if (teamObj && agentObj?.teamId === teamObj.name) return true;
    return false;
}

function computeAgentSystemMetrics(agentObj, year, monthsArr, fromD = '', toD = '', filterTeamId = null) {
    if (!agentObj) return { reservations: 0, cancels: 0, doneDeals: 0, amountDone: 0, targetAmount: 0 };
    const agentName = agentObj.name || '';

    let reservations = 0;
    let doneDeals = 0;
    let amountDone = 0;

    state.properties.forEach(p => {
        const dStr = p.statusDate || p.date || p.saleDate || p.contractDate || '';
        if (!isDateMatchingFilter(dStr, year, monthsArr, fromD, toD)) return;

        const share = getAgentShareInProperty(p, agentName);
        if (share <= 0) return;

        // إذا كنا نحسب إجمالي تيم معين، نتأكد أن البيعة تمت وقت وجود السيلز في هذا التيم
        if (filterTeamId && !doesPropertyBelongToTeamAtDealTime(p, agentObj, filterTeamId)) {
            return;
        }

        const price = getPropPrice(p);
        if (p.status === 'تم الحجز') {
            reservations += 1;
        } else if (p.status === 'تم البيع') {
            doneDeals += share;
            amountDone += Math.round(price * share);
        }
    });

    let cancels = 0;
    const normName = String(agentName).trim().toLowerCase();
    state.cancellations.forEach(c => {
        const cDate = c.date || c.cancelledAt || c.createdAt || '';
        if (!isDateMatchingFilter(cDate, year, monthsArr, fromD, toD)) return;
        const cAgent = String(c.salesName || c.agentName || c.soldBy || '').trim().toLowerCase();
        if (normName && cAgent.includes(normName)) cancels += 1;
    });

    const monthlyTarget = Number(agentObj.target) || 0;
    const targetAmount = monthlyTarget * Math.max(1, monthsArr.length);

    return {
        reservations,
        cancels,
        doneDeals: Number(doneDeals.toFixed(2)),
        amountDone: Math.round(amountDone),
        targetAmount: Math.round(targetAmount)
    };
}

function getAgentSingleMonthRecord(agentObj, year, month, fromD = '', toD = '', filterTeamId = null) {
    const docId = `${agentObj.id}_${year}_${month}`;
    const saved = state.kpiStore[docId];
    const sys = computeAgentSystemMetrics(agentObj, year, [month], fromD, toD, filterTeamId);
    const monthlyTarget = Number(agentObj.target) || 0;

    return {
        freshLeadsTarget: saved?.freshLeadsTarget !== undefined ? Number(saved.freshLeadsTarget) : 150,
        freshLeadsDone: saved?.freshLeadsDone !== undefined ? Number(saved.freshLeadsDone) : 0,
        totalCalls: saved?.totalCalls !== undefined ? Number(saved.totalCalls) : 0,
        visits: saved?.visits !== undefined ? Number(saved.visits) : 0,
        duplicate: saved?.duplicate !== undefined ? Number(saved.duplicate) : 0,
        delayLate: saved?.delayLate !== undefined ? Number(saved.delayLate) : 0,
        personal: saved?.personal !== undefined ? Number(saved.personal) : 0,
        reservation: (saved?.reservation !== undefined && !fromD && !toD && !filterTeamId && Number(saved.reservation) > 0) ? Number(saved.reservation) : sys.reservations,
        cancelReservation: (saved?.cancelReservation !== undefined && !fromD && !toD && !filterTeamId && Number(saved.cancelReservation) > 0) ? Number(saved.cancelReservation) : sys.cancels,
        doneDeal: (saved?.doneDeal !== undefined && !fromD && !toD && !filterTeamId && Number(saved.doneDeal) > 0) ? Number(saved.doneDeal) : sys.doneDeals,
        amountTarget: (saved?.amountTarget !== undefined && Number(saved.amountTarget) > 0) ? Number(saved.amountTarget) : monthlyTarget,
        amountDone: (saved?.amountDone !== undefined && !fromD && !toD && !filterTeamId && Number(saved.amountDone) > 0) ? Number(saved.amountDone) : sys.amountDone
    };
}

function getAgentMultiMonthRecord(agentObj, year, monthsArr, fromD = '', toD = '', filterTeamId = null) {
    const sum = {
        freshLeadsTarget: 0, freshLeadsDone: 0, totalCalls: 0, visits: 0,
        duplicate: 0, delayLate: 0, personal: 0, reservation: 0,
        cancelReservation: 0, doneDeal: 0, amountTarget: 0, amountDone: 0
    };

    if (fromD || toD) {
        const baseM = monthsArr[0] || (new Date().getMonth() + 1);
        const single = getAgentSingleMonthRecord(agentObj, year, baseM, fromD, toD, filterTeamId);
        const sysRange = computeAgentSystemMetrics(agentObj, year, monthsArr, fromD, toD, filterTeamId);
        return {
            ...single,
            reservation: sysRange.reservations,
            cancelReservation: sysRange.cancels,
            doneDeal: sysRange.doneDeals,
            amountDone: sysRange.amountDone
        };
    }

    monthsArr.forEach(m => {
        const rec = getAgentSingleMonthRecord(agentObj, year, m, '', '', filterTeamId);
        Object.keys(sum).forEach(k => { sum[k] += Number(rec[k]) || 0; });
    });
    sum.doneDeal = Number(sum.doneDeal.toFixed(2));
    return sum;
}

// ==========================================
// 7. رسم واجهة تقارير السيلز والتيمات والكوارتر
// ==========================================
function refreshSalesReportUI() {
    const teamObj = state.teams.find(t => t.id === state.selectedTeamId);
    const teamName = state.selectedTeamId === 'ALL'
        ? 'كل الشركة'
        : (state.selectedTeamId === 'NO_TEAM' ? 'سيلز بدون تيم' : (teamObj?.name || 'التيم'));

    const members = getTeamMembersList(state.selectedTeamId);
    const isTotal = state.selectedAgentId === 'TEAM_TOTAL';
    const year = state.salesYear;
    const months = state.salesMonths;
    const fromD = state.fromDate;
    const toD = state.toDate;

    let periodStr = '';
    if (fromD || toD) {
        periodStr = `${fromD || '...'} إلى ${toD || '...'}`;
    } else if (months.length === 1) {
        const m = months[0];
        const lastDay = new Date(year, m, 0).getDate();
        periodStr = `1-${m} to ${lastDay}-${m}-${year} & Q`;
    } else {
        periodStr = `شهور (${months.join(' + ')}) - ${year}`;
    }

    const headerTitle = document.getElementById('opsReportHeaderTitle');
    const periodLabel = document.getElementById('opsReportPeriodLabel');
    const summaryText = document.getElementById('opsSelectionSummaryText');

    if (periodLabel) periodLabel.innerText = periodStr;

    if (isTotal) {
        if (headerTitle) headerTitle.innerText = `${teamName} KPI's (${periodStr})`;
        if (summaryText) summaryText.innerText = `📊 التحليل المجمع لـ: ${teamName} (${members.length} عضو) | الفترة: ${periodStr}`;

        const teamDocId = `TEAM_${state.selectedTeamId}_${year}_${months[0]}`;
        const savedTeamDoc = months.length === 1 ? state.kpiStore[teamDocId] : null;

        const agg = {
            freshLeadsTarget: 0, freshLeadsDone: 0, totalCalls: 0, visits: 0,
            duplicate: 0, delayLate: 0, personal: 0, reservation: 0,
            cancelReservation: 0, doneDeal: 0, amountTarget: 0, amountDone: 0
        };

        // نجمع أرقام الليدات والمكالمات والزيارات لأعضاء التيم، أما البيعات والحجوزات فتحترم أيضاً البيعات المسجلة تاريخياً باسم هذا التيم حتى لو انتقل السيلز لاحقاً
        members.forEach(m => {
            const rec = getAgentMultiMonthRecord(m, year, months, fromD, toD, state.selectedTeamId);
            Object.keys(agg).forEach(k => { agg[k] += Number(rec[k]) || 0; });
        });

        // إضافة أي بيعة تاريخية مسجلة باسم هذا التيم لسيلز انتقل حالياً لتيم آخر
        if (state.selectedTeamId !== 'ALL') {
            const otherAgents = state.users.filter(u => !members.some(m => m.id === u.id));
            otherAgents.forEach(otherAg => {
                const historicalSys = computeAgentSystemMetrics(otherAg, year, months, fromD, toD, state.selectedTeamId);
                agg.reservation += historicalSys.reservations;
                agg.doneDeal += historicalSys.doneDeals;
                agg.amountDone += historicalSys.amountDone;
            });
        }

        if (agg.amountTarget === 0 && teamObj?.target) {
            agg.amountTarget = (Number(teamObj.target) || 0) * Math.max(1, months.length);
        }
        if (savedTeamDoc) {
            ['freshLeadsDone', 'totalCalls', 'visits', 'duplicate', 'delayLate', 'personal'].forEach(k => {
                if (agg[k] === 0 && Number(savedTeamDoc[k]) > 0) agg[k] = Number(savedTeamDoc[k]);
            });
        }
        agg.doneDeal = Number(agg.doneDeal.toFixed(2));
        state.kpiForm = agg;
    } else {
        // في البروفايل الفردي للسيلز: يحتفظ السيلز بكل بيعاته وحجوزاته الشخصية كاملة بغض النظر عن تنقله بين التيمات
        const ag = state.users.find(u => u.id === state.selectedAgentId);
        const agName = ag?.name || 'سيلز';
        if (headerTitle) headerTitle.innerText = `${agName} - ${teamName} KPI's`;
        if (summaryText) summaryText.innerText = `👤 التقرير الفردي للسيلز: ${agName} (${teamName}) | الفترة: ${periodStr}`;
        state.kpiForm = ag ? getAgentMultiMonthRecord(ag, year, months, fromD, toD, null) : state.kpiForm;
    }

    renderMainKpiTable();
    renderQuarterTableAndChart(members, isTotal, year, months);
    renderTeamComparisonTable(members, isTotal, year, months, fromD, toD);
}

function renderMainKpiTable() {
    const tbody = document.getElementById('opsMainKpiBody');
    if (!tbody) return;
    const d = state.kpiForm;

    tbody.innerHTML = `
        <tr class="hover:bg-slate-50">
            <td>Total Fresh leads <span class="auto-badge">يدوي / يومي</span></td>
            <td><input type="number" class="ops-input eng-num" value="${d.freshLeadsTarget}" oninput="window.updateKpiInput('freshLeadsTarget', this.value)"></td>
            <td><input type="number" class="ops-input eng-num" value="${d.freshLeadsDone}" oninput="window.updateKpiInput('freshLeadsDone', this.value)"></td>
            <td id="rate_fresh" class="eng-num text-blue-900 font-black">${calcPct(d.freshLeadsDone, d.freshLeadsTarget)}</td>
        </tr>
        <tr class="hover:bg-slate-50">
            <td>Total Calls <span class="auto-badge">يدوي / يومي</span></td>
            <td class="text-slate-400">-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.totalCalls}" oninput="window.updateKpiInput('totalCalls', this.value)"></td>
            <td class="text-slate-400">-</td>
        </tr>
        <tr class="hover:bg-slate-50">
            <td>Visit's <span class="auto-badge">يدوي / يومي</span></td>
            <td class="text-slate-400">-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.visits}" oninput="window.updateKpiInput('visits', this.value)"></td>
            <td id="rate_visits" class="eng-num text-blue-900 font-black">${calcPct(d.visits, d.totalCalls)}</td>
        </tr>
        <tr class="hover:bg-slate-50">
            <td>Duplicate <span class="auto-badge">يدوي / يومي</span></td>
            <td class="text-slate-400">-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.duplicate}" oninput="window.updateKpiInput('duplicate', this.value)"></td>
            <td class="text-slate-400">-</td>
        </tr>
        <tr class="hover:bg-slate-50">
            <td>Delay/Late <span class="auto-badge">يدوي / يومي</span></td>
            <td class="text-slate-400">-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.delayLate}" oninput="window.updateKpiInput('delayLate', this.value)"></td>
            <td class="text-slate-400">-</td>
        </tr>
        <tr class="hover:bg-slate-50">
            <td>Personal <span class="auto-badge">يدوي / يومي</span></td>
            <td class="text-slate-400">-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.personal}" oninput="window.updateKpiInput('personal', this.value)"></td>
            <td class="text-slate-400">-</td>
        </tr>
        <tr class="row-yellow">
            <td>Reservation <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td>-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.reservation}" oninput="window.updateKpiInput('reservation', this.value)"></td>
            <td>-</td>
        </tr>
        <tr class="row-red">
            <td>Cancel Reservation <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td>-</td>
            <td><input type="number" class="ops-input eng-num" value="${d.cancelReservation}" oninput="window.updateKpiInput('cancelReservation', this.value)"></td>
            <td>-</td>
        </tr>
        <tr class="row-green">
            <td>Done Deal <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td>-</td>
            <td><input type="number" step="0.5" class="ops-input eng-num" value="${d.doneDeal}" oninput="window.updateKpiInput('doneDeal', this.value)"></td>
            <td>-</td>
        </tr>
        <tr class="bg-slate-100">
            <td>Amount (المبيعات بالجنيه) <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td><input type="number" step="1000" class="ops-input eng-num" value="${d.amountTarget}" oninput="window.updateKpiInput('amountTarget', this.value)"></td>
            <td><input type="number" step="1000" class="ops-input eng-num" value="${d.amountDone}" oninput="window.updateKpiInput('amountDone', this.value)"></td>
            <td id="rate_amount" class="eng-num text-blue-900 font-black">${calcPct(d.amountDone, d.amountTarget)}</td>
        </tr>
    `;

    updateConversionRatesUI();
}

function updateConversionRatesUI() {
    const d = state.kpiForm;
    const c1 = document.getElementById('opsCallToVisitRate');
    const c2 = document.getElementById('opsVisitToCloseRate');
    if (c1) c1.innerText = calcPct(d.visits, d.totalCalls);
    if (c2) c2.innerText = calcPct(d.doneDeal, d.visits);
}

window.updateKpiInput = (field, val) => {
    state.kpiForm[field] = Number(val) || 0;
    const d = state.kpiForm;
    const rf = document.getElementById('rate_fresh');
    const rv = document.getElementById('rate_visits');
    const ra = document.getElementById('rate_amount');
    if (rf) rf.innerText = calcPct(d.freshLeadsDone, d.freshLeadsTarget);
    if (rv) rv.innerText = calcPct(d.visits, d.totalCalls);
    if (ra) ra.innerText = calcPct(d.amountDone, d.amountTarget);
    updateConversionRatesUI();
    triggerDebouncedAutoSave('sales');
};

function renderQuarterTableAndChart(members, isTotal, year, selectedMonths) {
    const tbody = document.getElementById('opsQuarterSummaryBody');
    const tfoot = document.getElementById('opsQuarterSummaryFoot');
    if (!tbody || !tfoot) return;

    let qMonths = [...selectedMonths];
    if (qMonths.length === 1) {
        const m = qMonths[0];
        const startM = Math.floor((m - 1) / 3) * 3 + 1;
        qMonths = [startM, startM + 1, startM + 2];
    }

    const targetAgents = isTotal
        ? members
        : state.users.filter(u => u.id === state.selectedAgentId);

    let totalValue = 0;
    let totalDeals = 0;
    const labels = [];
    const values = [];

    let html = '';
    qMonths.forEach(m => {
        let mVal = 0;
        let mDeals = 0;
        targetAgents.forEach(ag => {
            const rec = getAgentSingleMonthRecord(ag, year, m, '', '', isTotal ? state.selectedTeamId : null);
            mVal += Number(rec.amountDone) || 0;
            mDeals += Number(rec.doneDeal) || 0;
        });
        totalValue += mVal;
        totalDeals += mDeals;

        const mLabel = MONTH_LABELS[m] || `شهر ${m}`;
        labels.push(mLabel);
        values.push(mVal);

        html += `
            <tr class="hover:bg-slate-50">
                <td>${mLabel}</td>
                <td class="eng-num">${formatMoney(mVal)}</td>
                <td class="eng-num">${Number(mDeals.toFixed(2))}</td>
            </tr>
        `;
    });

    tbody.innerHTML = html;
    tfoot.innerHTML = `
        <tr class="sub-navy-head">
            <td>اجمالي المبيعات</td>
            <td class="eng-num">${formatMoney(totalValue)}</td>
            <td class="eng-num">${Number(totalDeals.toFixed(2))}</td>
        </tr>
    `;

    const canvas = document.getElementById('opsQuarterLineChart');
    if (canvas && typeof Chart !== 'undefined') {
        if (state.lineChartInstance) state.lineChartInstance.destroy();
        state.lineChartInstance = new Chart(canvas, {
            type: 'line',
            data: {
                labels,
                datasets: [{
                    label: 'Value (EGP)',
                    data: values,
                    borderColor: '#4f6f8f',
                    backgroundColor: 'rgba(79, 111, 143, 0.18)',
                    borderWidth: 3,
                    pointBackgroundColor: '#b8964a',
                    pointRadius: 5,
                    fill: true,
                    tension: 0.25
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: { legend: { labels: { color: '#25303b' } } },
                scales: {
                    x: { ticks: { color: '#53606a' }, grid: { color: 'rgba(0,0,0,0.08)' } },
                    y: { beginAtZero: true, ticks: { color: '#53606a' }, grid: { color: 'rgba(0,0,0,0.08)' } }
                }
            }
        });
    }
}

function renderTeamComparisonTable(members, isTotal, year, months, fromD, toD) {
    const section = document.getElementById('opsTeamMembersTableSection');
    const tbody = document.getElementById('opsTeamMembersComparisonBody');
    if (!section || !tbody) return;

    if (!isTotal) {
        section.classList.add('hidden');
        return;
    }
    section.classList.remove('hidden');

    if (members.length === 0) {
        tbody.innerHTML = `<tr><td colspan="11" class="py-6 text-slate-400">لا يوجد أعضاء في هذا التيم</td></tr>`;
        return;
    }

    tbody.innerHTML = members.map(m => {
        const k = getAgentMultiMonthRecord(m, year, months, fromD, toD, null);
        const rateAmt = calcPct(k.amountDone, k.amountTarget);
        return `
            <tr class="hover:bg-blue-50/40 transition">
                <td class="font-black text-slate-900 whitespace-nowrap">${esc(m.name || m.email || 'سيلز')}</td>
                <td class="eng-num whitespace-nowrap">${formatMoney(k.freshLeadsDone)} / ${formatMoney(k.freshLeadsTarget)} <span class="text-xs text-slate-500">(${calcPct(k.freshLeadsDone, k.freshLeadsTarget)})</span></td>
                <td class="eng-num">${formatMoney(k.totalCalls)}</td>
                <td class="eng-num whitespace-nowrap">${formatMoney(k.visits)} <span class="text-xs text-slate-500">(${calcPct(k.visits, k.totalCalls)})</span></td>
                <td class="eng-num row-yellow">${formatMoney(k.reservation)}</td>
                <td class="eng-num row-red">${formatMoney(k.cancelReservation)}</td>
                <td class="eng-num row-green">${Number(k.doneDeal.toFixed(2))}</td>
                <td class="eng-num font-bold text-slate-700">${formatMoney(k.amountTarget)}</td>
                <td class="eng-num font-black text-blue-800">${formatMoney(k.amountDone)}</td>
                <td class="eng-num font-black ${Number(k.amountDone) > 0 ? 'text-emerald-700' : 'text-slate-500'}">${rateAmt}</td>
                <td class="no-print">
                    <div class="flex items-center justify-center gap-1.5">
                        <button type="button" onclick="window.toggleDailyLogPanel('${m.id}')" class="bg-amber-500 hover:bg-amber-600 text-slate-950 px-2.5 py-1.5 rounded-lg text-xs font-black shadow-sm transition whitespace-nowrap">
                            📅 يومي
                        </button>
                        <button type="button" onclick="window.selectOpsAgent('${m.id}')" class="bg-blue-600 hover:bg-blue-500 text-white px-2.5 py-1.5 rounded-lg text-xs font-black shadow-sm transition whitespace-nowrap">
                            فتح وتعديل 📋
                        </button>
                    </div>
                </td>
            </tr>
        `;
    }).join('');
}

window.syncCurrentSalesFromSystem = () => {
    const year = state.salesYear;
    const months = state.salesMonths;
    const fromD = state.fromDate;
    const toD = state.toDate;

    if (state.selectedAgentId === 'TEAM_TOTAL') {
        const members = getTeamMembersList(state.selectedTeamId);
        let res = 0, can = 0, deals = 0, amt = 0, targ = 0;
        members.forEach(m => {
            const sys = computeAgentSystemMetrics(m, year, months, fromD, toD, state.selectedTeamId);
            res += sys.reservations;
            can += sys.cancels;
            deals += sys.doneDeals;
            amt += sys.amountDone;
            targ += sys.targetAmount;
        });
        state.kpiForm.reservation = res;
        state.kpiForm.cancelReservation = can;
        state.kpiForm.doneDeal = Number(deals.toFixed(2));
        state.kpiForm.amountDone = amt;
        if (targ > 0) state.kpiForm.amountTarget = targ;
    } else {
        const ag = state.users.find(u => u.id === state.selectedAgentId);
        if (ag) {
            const sys = computeAgentSystemMetrics(ag, year, months, fromD, toD, null);
            state.kpiForm.reservation = sys.reservations;
            state.kpiForm.cancelReservation = sys.cancels;
            state.kpiForm.doneDeal = sys.doneDeals;
            state.kpiForm.amountDone = sys.amountDone;
            if (sys.targetAmount > 0) state.kpiForm.amountTarget = sys.targetAmount;
        }
    }
    renderMainKpiTable();
    triggerDebouncedAutoSave('sales');
    alert('✅ تم سحب أحدث أرقام الحجوزات والبيعات والمبالغ من السيستم بنجاح!');
};

window.saveCurrentSalesReport = async (silent = false) => {
    const year = state.salesYear;
    const month = state.salesMonths[0] || (new Date().getMonth() + 1);
    const isTotal = state.selectedAgentId === 'TEAM_TOTAL';

    try {
        if (isTotal) {
            const docId = `TEAM_${state.selectedTeamId}_${year}_${month}`;
            const payload = {
                ...state.kpiForm,
                teamId: state.selectedTeamId,
                year,
                month,
                updatedAt: new Date().toISOString(),
                updatedBy: state.currentUserName
            };
            state.kpiStore[docId] = payload;
            await syncMasterOperationsSettingsDoc();
            try { await setDoc(doc(db, 'operations_kpis', docId), payload, { merge: true }); } catch (e) {}
            await saveSnapshotToVault('تقرير تيم', `تيم (${state.selectedTeamId}) - شهر ${month}/${year}`, 'operations_kpis', docId, payload);
            if (!silent) alert('✅ تم حفظ وتأمين أرقام التيم في السحابة والجهاز بنجاح!');
        } else {
            const ag = state.users.find(u => u.id === state.selectedAgentId);
            const docId = `${state.selectedAgentId}_${year}_${month}`;
            const payload = {
                ...state.kpiForm,
                agentId: state.selectedAgentId,
                agentName: ag?.name || '',
                teamId: state.selectedTeamId,
                year,
                month,
                updatedAt: new Date().toISOString(),
                updatedBy: state.currentUserName
            };
            state.kpiStore[docId] = payload;
            await syncMasterOperationsSettingsDoc();
            try { await setDoc(doc(db, 'operations_kpis', docId), payload, { merge: true }); } catch (e) {}
            await saveSnapshotToVault('تقرير سيلز', `سيلز (${ag?.name || state.selectedAgentId}) - شهر ${month}/${year}`, 'operations_kpis', docId, payload);
            if (!silent) alert(`✅ تم حفظ وتأمين أرقام (${ag?.name || 'السيلز'}) لشهر ${month}/${year} بنجاح!`);
        }
        refreshSalesReportUI();
    } catch (e) {
        if (!silent) alert('تم الحفظ في الخزنة المحلية ✅');
    }
};

// ==========================================
// 8. تقارير الحملات الإعلانية + التوتال الشامل + مصفوفة السيلز جوه الكامبين
// ==========================================
function renderCampMonthsBar() {
    const bar = document.getElementById('opsCampMonthsBar');
    if (!bar) return;
    let html = '';
    for (let m = 1; m <= 12; m++) {
        const sel = state.campMonths.includes(m);
        html += `
            <button type="button" onclick="window.toggleCampMonth(${m})" class="py-1.5 px-1 rounded-lg border text-[11px] font-black transition ${sel ? 'bg-blue-700 text-white border-blue-800 shadow-sm' : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'}">
                شهر ${m}
            </button>
        `;
    }
    bar.innerHTML = html;
    updateQuarterButtons('camp', state.campMonths);
}

window.toggleCampMonth = (m) => {
    const idx = state.campMonths.indexOf(m);
    if (idx > -1) {
        if (state.campMonths.length === 1) return alert('يجب اختيار شهر واحد على الأقل');
        state.campMonths.splice(idx, 1);
    } else {
        state.campMonths.push(m);
    }
    state.campMonths.sort((a, b) => a - b);
    renderCampMonthsBar();
    refreshCampaignReportUI();
};

window.setCampMonths = (arr) => {
    state.campMonths = [...arr].sort((a, b) => a - b);
    renderCampMonthsBar();
    refreshCampaignReportUI();
};

function renderCampaignSelectDropdown() {
    const sel = document.getElementById('opsCampSelect');
    const countBadge = document.getElementById('opsCampaignCountBadge');
    if (!sel) return;

    if (countBadge) countBadge.innerText = `${state.campaignNames.length} حملة مسجلة`;

    let html = `<option value="${ALL_CAMPAIGNS_KEY}" ${state.selectedCampaign === ALL_CAMPAIGNS_KEY ? 'selected' : ''}>📊 إجمالي كل الحملات الإعلانية معاً (${state.campaignNames.length} حملات)</option>`;
    html += state.campaignNames.map(c => `<option value="${esc(c)}" ${c === state.selectedCampaign ? 'selected' : ''}>📢 ${esc(c)}</option>`).join('');
    sel.innerHTML = html;
}

window.selectAllCampaignsTotal = () => {
    state.selectedCampaign = ALL_CAMPAIGNS_KEY;
    renderCampaignSelectDropdown();
    refreshCampaignReportUI();
};

window.selectSpecificCampaign = (campName) => {
    state.selectedCampaign = campName;
    renderCampaignSelectDropdown();
    refreshCampaignReportUI();
    window.scrollTo({ top: 0, behavior: 'smooth' });
};

window.addNewCampaignName = async () => {
    const inp = document.getElementById('opsNewCampInput');
    const name = String(inp?.value || '').trim();
    if (!name) return alert('اكتب اسم الكامبين أولاً');

    if (!state.campaignNames.includes(name)) {
        state.campaignNames.push(name);
        try {
            await setDoc(doc(db, 'settings', 'companyConfig'), { savedCampaigns: state.campaignNames }, { merge: true });
        } catch (e) {}
    }
    state.selectedCampaign = name;
    if (inp) inp.value = '';
    await syncMasterOperationsSettingsDoc();
    renderCampaignSelectDropdown();
    refreshCampaignReportUI();
};

window.onCampaignFilterChange = () => {
    state.selectedCampaign = document.getElementById('opsCampSelect')?.value || ALL_CAMPAIGNS_KEY;
    state.campYear = Number(document.getElementById('opsCampYearSelect')?.value) || new Date().getFullYear();
    refreshCampaignReportUI();
};

window.onCampPlatformEdit = (val) => {
    if (state.selectedCampaign === ALL_CAMPAIGNS_KEY) return;
    state.campForm.platform = val;
    const sub = document.getElementById('opsCampSubHeader');
    if (sub) sub.innerText = `Campaign: ${state.selectedCampaign} | Platform: ${val}`;
    triggerDebouncedAutoSave('campaign');
};

function cleanCampId(name) {
    return String(name || 'camp').trim().replace(/[\/\\.#$\[\]\s]+/g, '_');
}

function getSystemCampaignMetrics(campName, year, monthsArr) {
    const isAll = campName === ALL_CAMPAIGNS_KEY;
    const normTarget = String(campName || '').trim().toLowerCase();
    let reservations = 0, doneDeals = 0, revenue = 0;

    state.properties.forEach(p => {
        const pCamp = String(p.companyCampaignName || p.campaignName || '').trim().toLowerCase();
        if (!pCamp) return;
        if (!isAll && pCamp !== normTarget) return;

        const dStr = p.statusDate || p.date || p.saleDate || p.contractDate || '';
        if (!isDateMatchingFilter(dStr, year, monthsArr, '', '')) return;

        const price = getPropPrice(p);
        if (p.status === 'تم الحجز') reservations += 1;
        else if (p.status === 'تم البيع') {
            doneDeals += 1;
            revenue += price;
        }
    });

    return { reservations, doneDeals, revenue };
}

function getSingleMonthCampaignRecord(campName, year, month) {
    const docId = `${cleanCampId(campName)}_${year}_${month}`;
    const saved = state.campaignStore[docId];
    const sys = getSystemCampaignMetrics(campName, year, [month]);

    return {
        platform: saved?.platform || 'Facebook - WhatsApp - Instagram - Tiktok',
        answer: Number(saved?.answer) || 0,
        noAnswer: Number(saved?.noAnswer) || 0,
        notInterested: Number(saved?.notInterested) || 0,
        followUp: Number(saved?.followUp) || 0,
        interested: Number(saved?.interested) || 0,
        visits: Number(saved?.visits) || 0,
        reservation: (saved?.reservation !== undefined && Number(saved.reservation) > 0) ? Number(saved.reservation) : sys.reservations,
        doneDeal: (saved?.doneDeal !== undefined && Number(saved.doneDeal) > 0) ? Number(saved.doneDeal) : sys.doneDeals,
        totalCost: Number(saved?.totalCost) || 0,
        totalRevenue: (saved?.totalRevenue !== undefined && Number(saved.totalRevenue) > 0) ? Number(saved.totalRevenue) : sys.revenue
    };
}

function getMultiMonthCampaignRecord(campName, year, monthsArr) {
    const sum = {
        platform: 'Facebook - WhatsApp - Instagram - Tiktok',
        answer: 0, noAnswer: 0, notInterested: 0, followUp: 0,
        interested: 0, visits: 0, reservation: 0, doneDeal: 0,
        totalCost: 0, totalRevenue: 0
    };
    monthsArr.forEach((m, idx) => {
        const rec = getSingleMonthCampaignRecord(campName, year, m);
        if (idx === 0 && rec.platform) sum.platform = rec.platform;
        sum.answer += rec.answer;
        sum.noAnswer += rec.noAnswer;
        sum.notInterested += rec.notInterested;
        sum.followUp += rec.followUp;
        sum.interested += rec.interested;
        sum.visits += rec.visits;
        sum.reservation += rec.reservation;
        sum.doneDeal += rec.doneDeal;
        sum.totalCost += rec.totalCost;
        sum.totalRevenue += rec.totalRevenue;
    });
    return sum;
}

function refreshCampaignReportUI() {
    const campName = state.selectedCampaign || ALL_CAMPAIGNS_KEY;
    const isAll = campName === ALL_CAMPAIGNS_KEY;
    const year = state.campYear;
    const months = state.campMonths;

    const banner = document.getElementById('opsAllCampaignsBanner');
    if (banner) banner.classList.toggle('hidden', !isAll);

    if (isAll) {
        const totalAll = {
            platform: 'كل المنصات الإعلانية (All Platforms)',
            answer: 0, noAnswer: 0, notInterested: 0, followUp: 0,
            interested: 0, visits: 0, reservation: 0, doneDeal: 0,
            totalCost: 0, totalRevenue: 0
        };
        state.campaignNames.forEach(cName => {
            const rec = getMultiMonthCampaignRecord(cName, year, months);
            totalAll.answer += rec.answer;
            totalAll.noAnswer += rec.noAnswer;
            totalAll.notInterested += rec.notInterested;
            totalAll.followUp += rec.followUp;
            totalAll.interested += rec.interested;
            totalAll.visits += rec.visits;
            totalAll.reservation += rec.reservation;
            totalAll.doneDeal += rec.doneDeal;
            totalAll.totalCost += rec.totalCost;
            totalAll.totalRevenue += rec.totalRevenue;
        });
        state.campForm = totalAll;
    } else {
        state.campForm = getMultiMonthCampaignRecord(campName, year, months);
    }

    const platInput = document.getElementById('opsCampPlatformInput');
    if (platInput) {
        platInput.value = state.campForm.platform;
        platInput.disabled = isAll;
    }

    const titleEl = document.getElementById('opsCampHeaderTitle');
    const subEl = document.getElementById('opsCampSubHeader');
    const monthsText = months.map(m => MONTH_LABELS[m] || m).join(' + ');
    if (titleEl) {
        titleEl.innerText = isAll
            ? `إجمالي كل الحملات الإعلانية (${state.campaignNames.length} حملات) - ${monthsText} (${year})`
            : `Campaign Performance Report - ${monthsText} (${year})`;
    }
    if (subEl) {
        subEl.innerText = isAll
            ? `التوتال المجمّع لجميع الحملات الإعلانية المسجلة بالنظام`
            : `Campaign: ${campName} | Platform: ${state.campForm.platform}`;
    }

    renderCampaignTablesAndPie();
    renderAllCampaignsBreakdownTable();
    window.renderCampaignSalesMatrix();
}

function renderCampaignTablesAndPie() {
    const stagesBody = document.getElementById('opsCampStagesBody');
    const finBody = document.getElementById('opsCampFinancialBody');
    if (!stagesBody || !finBody) return;

    const c = state.campForm;
    const isAll = state.selectedCampaign === ALL_CAMPAIGNS_KEY;
    const roAttr = isAll ? 'readonly title="اختر حملة محددة من القائمة لتعديل أرقامها"' : '';
    const totalLead = (Number(c.answer) || 0) + (Number(c.noAnswer) || 0);

    stagesBody.innerHTML = `
        <tr class="row-blue">
            <td>Answer <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.answer}" oninput="window.updateCampInput('answer', this.value)"></td>
            <td id="c_rate_answer" class="eng-num">${calcPct(c.answer, totalLead)}</td>
        </tr>
        <tr class="row-yellow">
            <td>No Answer <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.noAnswer}" oninput="window.updateCampInput('noAnswer', this.value)"></td>
            <td id="c_rate_noAnswer" class="eng-num">${calcPct(c.noAnswer, totalLead)}</td>
        </tr>
        <tr class="row-red">
            <td>Not Interested <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.notInterested}" oninput="window.updateCampInput('notInterested', this.value)"></td>
            <td id="c_rate_notInterested" class="eng-num">${calcPct(c.notInterested, totalLead)}</td>
        </tr>
        <tr class="row-purple">
            <td>Follow Up <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.followUp}" oninput="window.updateCampInput('followUp', this.value)"></td>
            <td id="c_rate_followUp" class="eng-num">${calcPct(c.followUp, totalLead)}</td>
        </tr>
        <tr class="row-green">
            <td>Interested <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.interested}" oninput="window.updateCampInput('interested', this.value)"></td>
            <td id="c_rate_interested" class="eng-num">${calcPct(c.interested, totalLead)}</td>
        </tr>
        <tr class="row-beige">
            <td>Visit's <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.visits}" oninput="window.updateCampInput('visits', this.value)"></td>
            <td id="c_rate_visits" class="eng-num">${calcPct(c.visits, totalLead)}</td>
        </tr>
        <tr class="row-orange">
            <td>Reservation <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.reservation}" oninput="window.updateCampInput('reservation', this.value)"></td>
            <td id="c_rate_reservation" class="eng-num">${calcPct(c.reservation, c.visits)}</td>
        </tr>
        <tr class="bg-emerald-50/70">
            <td>Done Deal <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td><input type="number" ${roAttr} class="ops-input eng-num" value="${c.doneDeal}" oninput="window.updateCampInput('doneDeal', this.value)"></td>
            <td id="c_rate_doneDeal" class="eng-num">${calcPct(c.doneDeal, c.visits)}</td>
        </tr>
        <tr class="row-darkgray">
            <td>Total Lead (Answer + No Answer)</td>
            <td id="c_total_lead" class="eng-num text-base">${formatMoney(totalLead)}</td>
            <td>${totalLead > 0 ? '100%' : '—'}</td>
        </tr>
    `;

    renderCampaignFinancialTable();
    renderCampaignPieChart();
}

function renderCampaignFinancialTable() {
    const finBody = document.getElementById('opsCampFinancialBody');
    if (!finBody) return;

    const c = state.campForm;
    const isAll = state.selectedCampaign === ALL_CAMPAIGNS_KEY;
    const roAttr = isAll ? 'readonly' : '';
    const totalLead = (Number(c.answer) || 0) + (Number(c.noAnswer) || 0);
    const cpl = totalLead > 0 ? (Number(c.totalCost) / totalLead) : 0;
    const roi = Number(c.totalCost) > 0
        ? Math.round(((Number(c.totalRevenue) - Number(c.totalCost)) / Number(c.totalCost)) * 100) + '%'
        : '0%';

    finBody.innerHTML = `
        <tr>
            <td class="w-1/2 bg-slate-100">Total Cost Campaign (إجمالي تكلفة الإعلان) <span class="auto-badge">${isAll ? 'مجموع الحملات' : 'يدوي'}</span></td>
            <td class="w-1/2"><input type="number" ${roAttr} step="500" class="ops-input eng-num w-44" value="${c.totalCost}" oninput="window.updateCampInput('totalCost', this.value)"> ج.م</td>
        </tr>
        <tr>
            <td class="bg-slate-100">Total Leads Generated (إجمالي الليدات)</td>
            <td id="c_fin_leads" class="eng-num">${formatMoney(totalLead)}</td>
        </tr>
        <tr>
            <td class="bg-slate-100">Cost Per Lead - CPL (تكلفة الليد الواحد)</td>
            <td id="c_fin_cpl" class="eng-num text-blue-800">${formatMoney(cpl, 2)} ج.م</td>
        </tr>
        <tr>
            <td class="bg-slate-100">Total Done Deals (عدد البيعات من الحملة) <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td id="c_fin_deals" class="eng-num text-emerald-700">${formatMoney(c.doneDeal)}</td>
        </tr>
        <tr>
            <td class="bg-slate-100">Total Cancelled (عدد الملغي من الحملة) <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td id="c_fin_cancel" class="eng-num text-red-700">${formatMoney(getCampaignCancelCount(state.selectedCampaign, state.campYear, state.campMonths))}</td>
        </tr>
        <tr>
            <td class="bg-slate-100">Total Revenue Generated (إجمالي مبيعات الحملة) <span class="auto-badge">أوتوماتيك 🔄</span></td>
            <td><input type="number" ${roAttr} step="10000" class="ops-input eng-num w-44" value="${c.totalRevenue}" oninput="window.updateCampInput('totalRevenue', this.value)"> ج.م</td>
        </tr>
        <tr class="bg-amber-50">
            <td class="bg-amber-100 font-black">Return On Investment - ROI (العائد على الاستثمار)</td>
            <td id="c_fin_roi" class="eng-num text-base font-black ${Number(c.totalRevenue) >= Number(c.totalCost) && Number(c.totalCost) > 0 ? 'text-emerald-700' : 'text-red-600'}">${roi}</td>
        </tr>
    `;
}

// عدد الإلغاءات لكل حملة: سجل الإلغاء مفيهوش اسم الحملة، فبنربطه بالوحدة (الكود + العمارة) وبحملتها الحالية. بدون أي قراءة جديدة.
function getCampaignCancelCount(campName, year, monthsArr) {
    const isAll = campName === ALL_CAMPAIGNS_KEY;
    const target = String(campName || '').trim().toLowerCase();
    const norm = (v) => String(v == null ? '' : v).trim().toLowerCase();
    let n = 0;
    (state.cancellations || []).forEach(c => {
        const cDate = c.date || c.cancelledAt || c.createdAt || '';
        if (!isDateMatchingFilter(cDate, year, monthsArr, '', '')) return;
        const p = state.properties.find(x => norm(x.code) === norm(c.code) && norm(x.area) === norm(c.area));
        if (!p) return;
        const pCamp = norm(p.companyCampaignName || p.campaignName);
        if (!pCamp) return;
        if (isAll || pCamp === target) n += 1;
    });
    return n;
}

// جدول مقارنة وتفصيل كل الحملات الإعلانية جنباً إلى جنب + صف التوتال
function renderAllCampaignsBreakdownTable() {
    const tbody = document.getElementById('opsAllCampaignsBreakdownBody');
    const tfoot = document.getElementById('opsAllCampaignsBreakdownFoot');
    if (!tbody || !tfoot) return;

    const year = state.campYear;
    const months = state.campMonths;

    let gLeads = 0, gAns = 0, gInt = 0, gVis = 0, gRes = 0, gDeals = 0, gCost = 0, gRev = 0, gCan = 0;

    tbody.innerHTML = state.campaignNames.map(cName => {
        const rec = getMultiMonthCampaignRecord(cName, year, months);
        const leads = (Number(rec.answer) || 0) + (Number(rec.noAnswer) || 0);
        const cpl = leads > 0 ? (Number(rec.totalCost) / leads) : 0;
        const roi = Number(rec.totalCost) > 0
            ? Math.round(((Number(rec.totalRevenue) - Number(rec.totalCost)) / Number(rec.totalCost)) * 100) + '%'
            : '0%';

        gLeads += leads;
        gAns += rec.answer;
        gInt += rec.interested;
        gVis += rec.visits;
        gRes += rec.reservation;
        gDeals += rec.doneDeal;
        const canN = getCampaignCancelCount(cName, year, months);
        gCan += canN;
        gCost += rec.totalCost;
        gRev += rec.totalRevenue;

        const isSelected = state.selectedCampaign === cName;
        const safeName = cName.replace(/'/g, "\\'");

        return `
            <tr class="${isSelected ? 'bg-amber-50 font-black' : 'hover:bg-slate-50'} transition">
                <td class="font-black text-slate-900 whitespace-nowrap">${esc(cName)}</td>
                <td class="eng-num">${formatMoney(leads)}</td>
                <td class="eng-num text-sky-800">${formatMoney(rec.answer)}</td>
                <td class="eng-num text-emerald-800">${formatMoney(rec.interested)}</td>
                <td class="eng-num">${formatMoney(rec.visits)}</td>
                <td class="eng-num row-yellow">${formatMoney(rec.reservation)}</td>
                <td class="eng-num row-green">${formatMoney(rec.doneDeal)}</td>
                <td class="eng-num row-red">${formatMoney(canN)}</td>
                <td class="eng-num">${formatMoney(rec.totalCost)} ج.م</td>
                <td class="eng-num text-blue-800">${formatMoney(cpl, 1)} ج.م</td>
                <td class="eng-num font-black text-emerald-700">${formatMoney(rec.totalRevenue)} ج.م</td>
                <td class="eng-num font-black">${roi}</td>
                <td class="no-print">
                    <button type="button" onclick="window.selectSpecificCampaign(${esc(JSON.stringify(String(cName)))})" class="bg-blue-600 hover:bg-blue-500 text-white px-3 py-1 rounded-lg text-xs font-black">
                        فتح وتعديل 📋
                    </button>
                </td>
            </tr>
        `;
    }).join('');

    const gCpl = gLeads > 0 ? (gCost / gLeads) : 0;
    const gRoi = gCost > 0 ? Math.round(((gRev - gCost) / gCost) * 100) + '%' : '0%';

    tfoot.innerHTML = `
        <tr class="row-darkgray">
            <td>📊 الإجمالي العام لكل الحملات (${state.campaignNames.length})</td>
            <td class="eng-num">${formatMoney(gLeads)}</td>
            <td class="eng-num">${formatMoney(gAns)}</td>
            <td class="eng-num">${formatMoney(gInt)}</td>
            <td class="eng-num">${formatMoney(gVis)}</td>
            <td class="eng-num">${formatMoney(gRes)}</td>
            <td class="eng-num">${formatMoney(gDeals)}</td>
            <td class="eng-num">${formatMoney(gCan)}</td>
            <td class="eng-num">${formatMoney(gCost)} ج.م</td>
            <td class="eng-num">${formatMoney(gCpl, 1)} ج.م</td>
            <td class="eng-num">${formatMoney(gRev)} ج.م</td>
            <td class="eng-num">${gRoi}</td>
            <td class="no-print">-</td>
        </tr>
    `;
}

// ==========================================
// 9. مصفوفة أداء السيلز جوه الكامبين (Sales Matrix per Campaign)
// ==========================================
function populateCampMatrixTeamDropdown() {
    const sel = document.getElementById('opsCampMatrixTeamFilter');
    if (!sel) return;
    let html = `<option value="ALL">كل التيمات (${getTeamMembersList('ALL').length} سيلز)</option>`;
    state.teams.forEach(t => {
        html += `<option value="${t.id}">👥 ${esc(t.name)}</option>`;
    });
    sel.innerHTML = html;
}

function getAgentCampaignSingleMonthStats(agentObj, campName, year, month) {
    const isAll = campName === ALL_CAMPAIGNS_KEY;
    const normCamp = String(campName || '').trim().toLowerCase();
    const agentName = agentObj.name || '';

    // سحب الحجوزات والبيعات والمبيعات بالجنيه للسيلز في هذه الكامبين أوتوماتيك من السيستم
    let reservations = 0, doneDeals = 0, revenue = 0;
    state.properties.forEach(p => {
        const pCamp = String(p.companyCampaignName || p.campaignName || '').trim().toLowerCase();
        if (!pCamp) return;
        if (!isAll && pCamp !== normCamp) return;

        const dStr = p.statusDate || p.date || p.saleDate || p.contractDate || '';
        if (!isDateMatchingFilter(dStr, year, [month], '', '')) return;

        const share = getAgentShareInProperty(p, agentName);
        if (share <= 0) return;

        const price = getPropPrice(p);
        if (p.status === 'تم الحجز') reservations += 1;
        else if (p.status === 'تم البيع') {
            doneDeals += share;
            revenue += Math.round(price * share);
        }
    });

    // قراءة الليدات والمكالمات والزيارات اليدوية للسيلز داخل هذه الكامبين
    let leads = 0, calls = 0, visits = 0;
    if (isAll) {
        state.campaignNames.forEach(c => {
            const key = `${cleanCampId(c)}_${agentObj.id}_${year}_${month}`;
            const saved = state.campAgentStore[key];
            if (saved) {
                leads += Number(saved.leads) || 0;
                calls += Number(saved.calls) || 0;
                visits += Number(saved.visits) || 0;
            }
        });
    } else {
        const key = `${cleanCampId(campName)}_${agentObj.id}_${year}_${month}`;
        const saved = state.campAgentStore[key];
        if (saved) {
            leads = Number(saved.leads) || 0;
            calls = Number(saved.calls) || 0;
            visits = Number(saved.visits) || 0;
        }
    }

    return { leads, calls, visits, reservations, doneDeals: Number(doneDeals.toFixed(2)), revenue };
}

window.updateCampAgentMatrixInput = (agentId, field, val) => {
    if (state.selectedCampaign === ALL_CAMPAIGNS_KEY) {
        return alert('يرجى اختيار اسم الكامبين المحددة من القائمة لتسجيل ليدات ومكالمات السيلز فيها.');
    }
    const year = state.campYear;
    const month = state.campMonths[0] || (new Date().getMonth() + 1);
    const key = `${cleanCampId(state.selectedCampaign)}_${agentId}_${year}_${month}`;
    const existing = state.campAgentStore[key] || { leads: 0, calls: 0, visits: 0 };
    existing[field] = Number(val) || 0;
    state.campAgentStore[key] = existing;

    saveToLocalCacheImmediately();
    if (state.autoSaveTimer) clearTimeout(state.autoSaveTimer);
    state.autoSaveTimer = setTimeout(() => {
        syncMasterOperationsSettingsDoc();
    }, 600);
};

window.renderCampaignSalesMatrix = () => {
    const tbody = document.getElementById('opsCampSalesMatrixBody');
    const tfoot = document.getElementById('opsCampSalesMatrixFoot');
    if (!tbody || !tfoot) return;

    const teamFilter = document.getElementById('opsCampMatrixTeamFilter')?.value || 'ALL';
    const members = getTeamMembersList(teamFilter);
    const campName = state.selectedCampaign || ALL_CAMPAIGNS_KEY;
    const isAll = campName === ALL_CAMPAIGNS_KEY;
    const year = state.campYear;
    const months = state.campMonths;

    let tLeads = 0, tCalls = 0, tVisits = 0, tRes = 0, tDeals = 0, tRev = 0;

    tbody.innerHTML = members.map(m => {
        const sum = { leads: 0, calls: 0, visits: 0, reservations: 0, doneDeals: 0, revenue: 0 };
        months.forEach(mo => {
            const st = getAgentCampaignSingleMonthStats(m, campName, year, mo);
            sum.leads += st.leads;
            sum.calls += st.calls;
            sum.visits += st.visits;
            sum.reservations += st.reservations;
            sum.doneDeals += st.doneDeals;
            sum.revenue += st.revenue;
        });
        sum.doneDeals = Number(sum.doneDeals.toFixed(2));

        tLeads += sum.leads;
        tCalls += sum.calls;
        tVisits += sum.visits;
        tRes += sum.reservations;
        tDeals += sum.doneDeals;
        tRev += sum.revenue;

        const teamObj = state.teams.find(t => t.id === m.teamId || t.name === m.teamId);
        const teamLabel = teamObj ? teamObj.name : 'بدون تيم';
        const ro = isAll ? 'readonly title="اختر حملة محددة لإدخال أرقام السيلز"' : '';

        return `
            <tr class="hover:bg-slate-50">
                <td class="font-black text-slate-900 whitespace-nowrap">${esc(m.name || m.email || 'سيلز')}</td>
                <td class="text-xs text-slate-600 font-bold">${esc(teamLabel)}</td>
                <td><input type="number" ${ro} class="ops-input-sm eng-num" value="${sum.leads}" oninput="window.updateCampAgentMatrixInput('${m.id}', 'leads', this.value)"></td>
                <td><input type="number" ${ro} class="ops-input-sm eng-num" value="${sum.calls}" oninput="window.updateCampAgentMatrixInput('${m.id}', 'calls', this.value)"></td>
                <td><input type="number" ${ro} class="ops-input-sm eng-num" value="${sum.visits}" oninput="window.updateCampAgentMatrixInput('${m.id}', 'visits', this.value)"></td>
                <td class="eng-num row-yellow">${formatMoney(sum.reservations)}</td>
                <td class="eng-num row-green">${sum.doneDeals}</td>
                <td class="eng-num font-black text-blue-900">${formatMoney(sum.revenue)} ج.م</td>
                <td class="eng-num font-black text-emerald-700">${calcPct(sum.doneDeals, sum.leads)}</td>
            </tr>
        `;
    }).join('');

    tfoot.innerHTML = `
        <tr class="sub-navy-head">
            <td colspan="2">إجمالي السيلز في الكامبين</td>
            <td class="eng-num">${formatMoney(tLeads)}</td>
            <td class="eng-num">${formatMoney(tCalls)}</td>
            <td class="eng-num">${formatMoney(tVisits)}</td>
            <td class="eng-num">${formatMoney(tRes)}</td>
            <td class="eng-num">${Number(tDeals.toFixed(2))}</td>
            <td class="eng-num">${formatMoney(tRev)} ج.م</td>
            <td class="eng-num">${calcPct(tDeals, tLeads)}</td>
        </tr>
    `;
};

window.updateCampInput = (field, val) => {
    if (state.selectedCampaign === ALL_CAMPAIGNS_KEY) return;
    state.campForm[field] = Number(val) || 0;
    const c = state.campForm;
    const totalLead = (Number(c.answer) || 0) + (Number(c.noAnswer) || 0);

    const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.innerText = v; };
    setEl('c_total_lead', formatMoney(totalLead));
    setEl('c_rate_answer', calcPct(c.answer, totalLead));
    setEl('c_rate_noAnswer', calcPct(c.noAnswer, totalLead));
    setEl('c_rate_notInterested', calcPct(c.notInterested, totalLead));
    setEl('c_rate_followUp', calcPct(c.followUp, totalLead));
    setEl('c_rate_interested', calcPct(c.interested, totalLead));
    setEl('c_rate_visits', calcPct(c.visits, totalLead));
    setEl('c_rate_reservation', calcPct(c.reservation, c.visits));
    setEl('c_rate_doneDeal', calcPct(c.doneDeal, c.visits));

    const cpl = totalLead > 0 ? (Number(c.totalCost) / totalLead) : 0;
    const roi = Number(c.totalCost) > 0
        ? Math.round(((Number(c.totalRevenue) - Number(c.totalCost)) / Number(c.totalCost)) * 100) + '%'
        : '0%';

    setEl('c_fin_leads', formatMoney(totalLead));
    setEl('c_fin_cpl', `${formatMoney(cpl, 2)} ج.م`);
    setEl('c_fin_deals', formatMoney(c.doneDeal));
    setEl('c_fin_roi', roi);

    renderCampaignPieChart();
    triggerDebouncedAutoSave('campaign');
    renderAllCampaignsBreakdownTable();
};

function renderCampaignPieChart() {
    const canvas = document.getElementById('opsCampPieChart');
    if (!canvas || typeof Chart === 'undefined') return;
    if (state.pieChartInstance) state.pieChartInstance.destroy();

    const c = state.campForm;
    state.pieChartInstance = new Chart(canvas, {
        type: 'doughnut',
        data: {
            labels: ['Answer', 'No Answer', 'Not Interested', 'Follow Up', 'Interested', "Visit's", 'Reservation', 'Done Deal'],
            datasets: [{
                data: [c.answer, c.noAnswer, c.notInterested, c.followUp, c.interested, c.visits, c.reservation, c.doneDeal],
                backgroundColor: ['#5b7f9f', '#c9ae5e', '#b5675d', '#8a78a8', '#6f9a74', '#c98c5a', '#b8733f', '#4d8461'],
                borderWidth: 2,
                borderColor: '#f1efe9'
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: { legend: { position: 'bottom' } }
        }
    });
}

window.syncCampaignFromSystem = () => {
    if (state.selectedCampaign === ALL_CAMPAIGNS_KEY) {
        refreshCampaignReportUI();
        return alert('✅ تم تحديث التوتال المجمّع لكل الحملات من السيستم!');
    }
    const sys = getSystemCampaignMetrics(state.selectedCampaign, state.campYear, state.campMonths);
    state.campForm.reservation = sys.reservations;
    state.campForm.doneDeal = sys.doneDeals;
    state.campForm.totalRevenue = sys.revenue;
    renderCampaignTablesAndPie();
    renderAllCampaignsBreakdownTable();
    window.renderCampaignSalesMatrix();
    triggerDebouncedAutoSave('campaign');
    alert('✅ تم سحب الحجوزات والبيعات والمبالغ الخاصة بهذه الكامبين من السيستم!');
};

window.saveCurrentCampaignData = async (silent = false) => {
    if (state.selectedCampaign === ALL_CAMPAIGNS_KEY) {
        await syncMasterOperationsSettingsDoc();
        if (!silent) alert('✅ تم حفظ وتأمين جميع بيانات الحملات ومصفوفة السيلز بنجاح!');
        return;
    }
    const campName = state.selectedCampaign;
    const year = state.campYear;
    const month = state.campMonths[0] || (new Date().getMonth() + 1);
    const docId = `${cleanCampId(campName)}_${year}_${month}`;

    try {
        const payload = {
            ...state.campForm,
            campaignName: campName,
            year,
            month,
            updatedAt: new Date().toISOString(),
            updatedBy: state.currentUserName
        };
        state.campaignStore[docId] = payload;
        await syncMasterOperationsSettingsDoc();
        try { await setDoc(doc(db, 'operations_campaigns', docId), payload, { merge: true }); } catch (e) {}
        await saveSnapshotToVault('تقرير كامبين', `حملة (${campName}) - شهر ${month}/${year}`, 'operations_campaigns', docId, payload);
        if (!silent) alert(`✅ تم حفظ وتأمين تقرير حملة (${campName}) لشهر ${month}/${year} بنجاح!`);
    } catch (e) {
        if (!silent) alert('تم الحفظ في الخزنة المحلية ✅');
    }
};

// ==========================================
// 10. خزنة التأمين الثلاثي والنسخ الاحتياطي والاسترجاع
// ==========================================
async function saveSnapshotToVault(typeLabel, title, colName, docId, payload) {
    const snapObj = {
        typeLabel,
        title,
        colName,
        docId,
        payload,
        savedAt: new Date().toISOString(),
        savedBy: state.currentUserName
    };

    try {
        const local = JSON.parse(localStorage.getItem(LOCAL_VAULT_KEY) || '[]');
        local.unshift(snapObj);
        if (local.length > 100) local.length = 100;
        localStorage.setItem(LOCAL_VAULT_KEY, JSON.stringify(local));
    } catch (e) {}

    try {
        await addDoc(collection(db, 'operations_backups'), {
            ...snapObj,
            time: serverTimestamp()
        });
    } catch (e) {}
}

window.loadVaultHistory = async () => {
    const tbody = document.getElementById('opsVaultTableBody');
    if (!tbody) return;
    tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-slate-400">جاري تحميل النسخ الاحتياطية... ⏳</td></tr>`;

    try {
        let list = JSON.parse(localStorage.getItem(LOCAL_VAULT_KEY) || '[]');
        try {
            const q = query(collection(db, 'operations_backups'), orderBy('savedAt', 'desc'), limit(50));
            const snap = await getDocs(q);
            const cloudList = snap.docs.map(d => ({ id: d.id, ...d.data() }));
            if (cloudList.length > 0) list = cloudList;
        } catch (e) {}

        state.backupsList = list;

        if (list.length === 0) {
            tbody.innerHTML = `<tr><td colspan="6" class="py-8 text-slate-400">لا توجد نسخ محفوظة بعد — اضغط "حفظ وتأمين" لتسجيل نقطة استرجاع.</td></tr>`;
            return;
        }

        tbody.innerHTML = list.map((b, idx) => {
            const p = b.payload || {};
            const summary = b.colName === 'operations_campaigns'
                ? `Cost: ${formatMoney(p.totalCost)} | Answer: ${formatMoney(p.answer)} | Deals: ${formatMoney(p.doneDeal)}`
                : `Calls: ${formatMoney(p.totalCalls)} | Visits: ${formatMoney(p.visits)} | Deals: ${formatMoney(p.doneDeal)} | Amount: ${formatMoney(p.amountDone)}`;
            return `
                <tr class="hover:bg-slate-50">
                    <td class="eng-num text-xs">${b.savedAt ? new Date(b.savedAt).toLocaleString('ar-EG') : '-'}</td>
                    <td>${esc(b.typeLabel || '-')}</td>
                    <td class="font-black text-blue-900">${esc(b.title || '-')}</td>
                    <td>${esc(b.savedBy || '-')}</td>
                    <td class="eng-num text-xs">${summary}</td>
                    <td>
                        <button type="button" onclick="window.restoreVaultItem(${idx})" class="bg-emerald-600 hover:bg-emerald-500 text-white px-3 py-1 rounded-lg text-xs font-black">
                            ⏪ استرجاع فوراً
                        </button>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (e) {}
};

window.restoreVaultItem = async (idx) => {
    const item = state.backupsList[idx];
    if (!item) return;
    if (!confirm(`هل تريد استرجاع بيانات: (${item.title})؟`)) return;

    try {
        if (item.colName === 'operations_kpis') {
            state.kpiStore[item.docId] = item.payload;
            await syncMasterOperationsSettingsDoc();
            refreshSalesReportUI();
        } else {
            state.campaignStore[item.docId] = item.payload;
            await syncMasterOperationsSettingsDoc();
            refreshCampaignReportUI();
        }
        alert('✅ تم استرجاع البيانات بنجاح!');
    } catch (e) {
        alert('❌ فشل الاسترجاع: ' + e.message);
    }
};

window.downloadOpsFullBackup = () => {
    const data = {
        exportedAt: new Date().toISOString(),
        operations_kpis: state.kpiStore,
        operations_campaigns: state.campaignStore,
        campAgentStore: state.campAgentStore,
        dailyLogsStore: state.dailyLogsStore,
        campaignNames: state.campaignNames
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Operations_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
};

window.restoreOpsFromFile = async (e) => {
    const file = e.target?.files?.[0];
    if (!file) return;
    try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        if (!confirm('تأكيد استرجاع جميع تقارير الأوبريشن من الملف المرفوع؟')) return;

        for (const [id, val] of Object.entries(parsed.operations_kpis || {})) {
            state.kpiStore[id] = val;
        }
        for (const [id, val] of Object.entries(parsed.operations_campaigns || {})) {
            state.campaignStore[id] = val;
        }
        if (parsed.campAgentStore) state.campAgentStore = { ...state.campAgentStore, ...parsed.campAgentStore };
        if (Array.isArray(parsed.dailyLogsStore)) state.dailyLogsStore = parsed.dailyLogsStore;

        await syncMasterOperationsSettingsDoc();
        refreshSalesReportUI();
        refreshCampaignReportUI();
        alert('✅ تم استرجاع كل البيانات من الملف بنجاح!');
    } catch (err) {
        alert('❌ ملف غير صالح: ' + err.message);
    }
};

// ==========================================
// 11. تصدير شيت Excel منسق
// ==========================================
window.exportOpsExcel = () => {
    if (typeof XLSX === 'undefined') return alert('مكتبة الإكسيل غير متاحة');
    const wb = XLSX.utils.book_new();

    if (state.activeTab === 'campaigns') {
        const c = state.campForm;
        const totalLead = (Number(c.answer) || 0) + (Number(c.noAnswer) || 0);
        const cpl = totalLead > 0 ? (Number(c.totalCost) / totalLead) : 0;
        const roi = Number(c.totalCost) > 0
            ? Math.round(((Number(c.totalRevenue) - Number(c.totalCost)) / Number(c.totalCost)) * 100) + '%'
            : '0%';

        const rows = [
            ['Campaign Performance Report', state.selectedCampaign === ALL_CAMPAIGNS_KEY ? 'All Campaigns Total' : state.selectedCampaign, state.campYear],
            ['Platform', c.platform],
            [],
            ['Lead Status/Stage', 'Volume', 'Rate%'],
            ['Answer', c.answer, calcPct(c.answer, totalLead)],
            ['No Answer', c.noAnswer, calcPct(c.noAnswer, totalLead)],
            ['Not Interested', c.notInterested, calcPct(c.notInterested, totalLead)],
            ['Follow Up', c.followUp, calcPct(c.followUp, totalLead)],
            ['Interested', c.interested, calcPct(c.interested, totalLead)],
            ["Visit's", c.visits, calcPct(c.visits, totalLead)],
            ['Reservation', c.reservation, calcPct(c.reservation, c.visits)],
            ['Done Deal', c.doneDeal, calcPct(c.doneDeal, c.visits)],
            ['Total Lead', totalLead, totalLead > 0 ? '100%' : '—'],
            [],
            ['Financial & ROI Summary', 'Value'],
            ['Total Cost Campaign', c.totalCost],
            ['Total Leads Generated', totalLead],
            ['Cost Per Lead (CPL)', Number(cpl.toFixed(2))],
            ['Total Done Deals', c.doneDeal],
            ['Total Revenue Generated', c.totalRevenue],
            ['Return On Investment (ROI)', roi]
        ];
        const campFile = `Campaign_${cleanCampId(state.selectedCampaign)}_${state.campYear}.xlsx`;
        const plainCamp = () => {
            const ws = XLSX.utils.aoa_to_sheet(rows);
            XLSX.utils.book_append_sheet(wb, ws, 'Campaign_ROI');
            XLSX.writeFile(wb, campFile);
        };
        if (window.XlStyle) {
            try {
                const kinds = rows.map((r, i) => r.length === 0 ? 'gap' : ((r[0] === 'Lead Status/Stage' || r[0] === 'Financial & ROI Summary') ? 'head' : ((r[0] === 'Total Lead' || r[0] === 'Return On Investment (ROI)') ? 'total' : 'body')));
                const model = { title: rows[0].join(' - '), rows: rows.slice(1), kind: kinds.slice(1), merges: [], freeze: false, sheet: 'Campaign_ROI' };
                window.XlStyle.download(model, campFile).catch(plainCamp);
                return;
            } catch (e) { }
        }
        plainCamp();
        return;
    }

    const d = state.kpiForm;
    const kpiRows = [
        [document.getElementById('opsReportHeaderTitle')?.innerText || 'KPIs Report'],
        [],
        ['Statement', 'Target', 'Actually Done', 'Rate%'],
        ['Total Fresh leads', d.freshLeadsTarget, d.freshLeadsDone, calcPct(d.freshLeadsDone, d.freshLeadsTarget)],
        ['Total Calls', '-', d.totalCalls, '-'],
        ["Visit's", '-', d.visits, calcPct(d.visits, d.totalCalls)],
        ['Duplicate', '-', d.duplicate, '-'],
        ['Delay/Late', '-', d.delayLate, '-'],
        ['Personal', '-', d.personal, '-'],
        ['Reservation', '-', d.reservation, '-'],
        ['Cancel Reservation', '-', d.cancelReservation, '-'],
        ['Done Deal', '-', d.doneDeal, '-'],
        ['Amount', d.amountTarget, d.amountDone, calcPct(d.amountDone, d.amountTarget)],
        [],
        ['Call-to-Meeting Conversion Rate', calcPct(d.visits, d.totalCalls)],
        ['Meeting-to-Close Rate', calcPct(d.doneDeal, d.visits)]
    ];
    const kpiFile = `Operations_KPIs_${state.salesYear}.xlsx`;
    const plainKpi = () => {
        const ws1 = XLSX.utils.aoa_to_sheet(kpiRows);
        XLSX.utils.book_append_sheet(wb, ws1, 'KPIs_Report');
        XLSX.writeFile(wb, kpiFile);
    };
    if (window.XlStyle) {
        try {
            const kk = kpiRows.map((r, i) => r.length === 0 ? 'gap' : (r[0] === 'Statement' ? 'head' : 'body'));
            const model = { title: String(kpiRows[0][0] || 'KPIs Report'), rows: kpiRows.slice(1), kind: kk.slice(1), merges: [], freeze: false, sheet: 'KPIs_Report' };
            window.XlStyle.download(model, kpiFile).catch(plainKpi);
            return;
        } catch (e) { }
    }
    plainKpi();
};
