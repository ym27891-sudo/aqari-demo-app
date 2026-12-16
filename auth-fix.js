// auth.js
import { db, auth, rtdb } from './firebase-config.js';
import { collection, onSnapshot as __rawOnSnapshot, doc, getDoc, getDocFromServer, getDocs, getDocsFromServer, setDoc, query, orderBy, limit, where, serverTimestamp, writeBatch } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
const onSnapshot = (window.__aqariSnapWrap ? window.__aqariSnapWrap(__rawOnSnapshot, "auth") : __rawOnSnapshot);
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, onAuthStateChanged, signOut, sendPasswordResetEmail, RecaptchaVerifier, signInWithPhoneNumber } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { ref, set, onValue, onDisconnect, remove } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-database.js";

/* ===== مرآة صلاحيات الرتب للسيرفر =====
   السيرفر (Firestore rules) ما يقدرش يقرأ الرتبة من ملف المستخدم لأنه مخزّن بالاسم بس،
   والرتبة نفسها معرّفها عشوائي. فالمرآة دي مستند لكل رتبة باسمها فيه نفس الـ perms،
   والقواعد بتقرأ منها. كل كتابة على الرتبة بتحصل في نفس الـ batch مع كتابة المرآة،
   فمستحيل الاتنين يختلفوا. */
window.__rolePermsRef = (roleName) => doc(db, 'rolePerms', String(roleName || '').trim());
window.__roleMirrorWrite = (batch, roleName, perms, oldRoleName) => {
    const name = String(roleName || '').trim();
    if (!name) throw new Error('اسم الرتبة فاضي: مينفعش تتكتب مرآة الصلاحيات.');
    batch.set(window.__rolePermsRef(name), { name: name, perms: perms || {}, time: serverTimestamp() }, { merge: true });
    const old = String(oldRoleName || '').trim();
    if (old && old !== name) batch.delete(window.__rolePermsRef(old));
};

/* ==== حساب فني مش شخص ====
   حساب الصيانة (support) مش موظف: ممنوع يظهر في المرتبات أو العمولات أو أي قايمة أشخاص.
   الفلتر مركزي هنا، فكل شاشة بتقرا allUsersData بتمشي عليه تلقائي.
   القايمة الكاملة (بما فيها الحساب الفني) بتتسجل في allUsersDataFull ومحدش بيستخدمها غير شاشة الدعم والسجل. */
window.isTechAccount = function (u) {
    if (!u) return false;
    if (u.isTechnicalAccount === true) return true;
    var role = String(u.role || '').trim().toLowerCase();
    var mail = String(u.email || '').trim().toLowerCase();
    var uname = String(u.username || '').trim().toLowerCase();
    return role === 'support' || mail.indexOf('support@') === 0 || uname === 'support';
};
window.onlyPeople = function (arr) {
    return (Array.isArray(arr) ? arr : []).filter(function (u) { return !window.isTechAccount(u); });
};

/* مراقب تهيئة الدخول: لو onAuthStateChanged ماردش خلال 8 ثواني بنسجل السبب فورًا
   (ده اللي كان بيظهر كـ "no logged error" على شاشة التعليق). */
setTimeout(function () {
    if (!window.__aqariAuthReady && window.__aqariLog) {
        window.__aqariLog('AUTH_INIT_SLOW', { msg: 'تسجيل الدخول ماردش خلال 8 ثواني', step: 'auth-init', elapsed: 8000, idb: window.__AQARI_STORAGE_STATE || '' });
    }
    /* المفتاح مش لوحة تعليق: لو تهيئة الدخول اتأخرت بنفتح شاشة الدخول بدل ما نسيب المستخدم
       على شاشة ميتة. الدخول بالإيميل مش محتاج الجلسة المحفوظة، ولو الجلسة رجعت بعد كده
       onAuthStateChanged بيفتح البرنامج لوحده. */
    if (!window.__aqariAuthReady) {
        try {
            window.__AQARI_AUTH_FALLBACK = true;
            var __l = document.getElementById('initialLoader');
            if (__l) __l.style.display = 'none';
            var __s = document.getElementById('loginSection');
            if (__s) { __s.classList.remove('hidden'); __s.classList.add('flex'); }
            if (window.__aqariStep) window.__aqariStep('auth-fallback-login', 'shown');
        } catch (e) {}
    }
}, 8000);


// مهلة زمنية لأي قراءة جوه مسار الدخول: من غيرها أي طلب معلّق بيسيب شاشة التحميل شغالة للأبد.
const withTimeout = (p, ms, tag) => Promise.race([
    p,
    new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error('timeout: ' + tag), { code: 'aqari/timeout', tag })), ms))
]);

const PROPERTIES_CACHE_KEY = 'aqari_demo1e387::realstate_properties_cache_v1';
const PROPERTIES_CACHE_TTL_MS = 15 * 60 * 1000;

const readStorageCache = (key) => {
    try {
        const raw = window.sessionStorage.getItem(key);
        if (!raw) return null;
        return JSON.parse(raw);
    } catch (error) {
        console.warn('Cache read failed:', error);
        return null;
    }
};

const writeStorageCache = (key, value) => {
    try {
        window.sessionStorage.setItem(key, JSON.stringify(value));
    } catch (error) {
        console.warn('Cache write failed:', error);
    }
};

const isCacheFresh = (entry) => {
    return !!entry && !!entry.timestamp && (Date.now() - entry.timestamp) < PROPERTIES_CACHE_TTL_MS;
};

/* نسخة الجلسة ممكن تكون اتكتبت من مخزن جزئي (مباع/محجوز بس، أو نتيجة قراءة فاشلة)،
   وساعتها الهيدر والجدول بيقروا منها أرقام ناقصة للأبد لأن الدالة بترجع من الكاش
   من غير أي قراءة. نسخة مفيهاش ولا وحدة من الحالات الافتراضية (متاح/معلق/تم الحجز)
   مينفعش تبقى مرجع: بنعتبرها مش صالحة وبنقرأ من السيرفر. */
const propsCacheUsable = (cached) => {
    if (!cached || !Array.isArray(cached.data) || !cached.data.length) return false;
    return cached.data.some(p => p && (p.status === 'متاح' || p.status === 'معلق' || p.status === 'تم الحجز'));
};

window.loadPropertiesFromCacheOrFirestore = async (forceRefresh = false) => {
    if (!forceRefresh) {
        const cached = readStorageCache(PROPERTIES_CACHE_KEY);
        if (cached && Array.isArray(cached.data) && isCacheFresh(cached) && propsCacheUsable(cached)) {
            window.dataStore = cached.data;
            window.__propsDataTs = Number(cached.timestamp) || 0;
            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.renderTabs === 'function') window.renderTabs();
            return { source: 'cache', count: window.dataStore.length };
        }
    }

    try {
        const q = query(collection(db, 'properties'), where('status', 'in', ['متاح', 'معلق', 'تم الحجز']));
        const snap = await getDocs(q);
        const availableProps = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const soldProps = window.dataStore ? window.dataStore.filter(p => p.status === 'تم البيع') : [];
        window.dataStore = [...availableProps, ...soldProps];
        window.__propsDataTs = Date.now();
        /* قراءة السيرفر دي هي اللي بتأكد الأرقام للهيدر — بس بشرط إنها فعلاً من السيرفر.
           لو النقل واقع، getDocs بترجع snapshot من الكاش (fromCache) غالباً فاضي، ولو علّمنا
           الفلاج هنا الهيدر يطبع صفر واثق ومسار «…» ثم «؟» في features.js مايشتغلش. */
        const __fc = !!(snap && snap.metadata && snap.metadata.fromCache);
        if (!__fc) window.__propsValidated = true;
        /* مينفعش نكتب نسخة جزئية في كاش الجلسة: قراءة رجعت من غير ولا وحدة متاحة/معلقة/محجوزة
           كانت هي اللي بتسمّم الكاش وتخلي الهيدر يفضل صفر على وحدات معروضة. */
        if (availableProps.length > 0) {
            writeStorageCache(PROPERTIES_CACHE_KEY, { data: window.dataStore, timestamp: Date.now() });
        } else if (readStorageCache(PROPERTIES_CACHE_KEY)) {
            try { window.sessionStorage.removeItem(PROPERTIES_CACHE_KEY); } catch (e) {}
        }
        if (typeof window.renderTable === 'function') window.renderTable();
        if (typeof window.renderTabs === 'function') window.renderTabs();
        return { source: 'firestore', count: window.dataStore.length };
    } catch (error) {
        console.error('Failed to load properties data:', error);
        throw error;
    }
};

/* تحديث الخلفية (SWR): لو الجدول اترسم من كاش قديم، القراءة اللي رجعت من الشبكة بعدها
   بتوصل هنا. بنعيد الرسم بس لو البيانات اتغيرت فعلاً، وبنفس منطق المسار العادي
   (المتاح + المباع اللي في الذاكرة) عشان مفيش صف يختفي. */
(function () {
    let lastSig = '';
    const sigOf = (list) => {
        try { return (Array.isArray(list) ? list : []).map(p => (p && p.id) + ':' + (p && p.status)).join('|'); } catch (e) { return ''; }
    };
    window.addEventListener('aqari:swr', function (ev) {
        try {
            const d = ev && ev.detail;
            if (!d || d.col !== 'properties' || !d.snap || !Array.isArray(d.snap.docs)) return;
            /* نقبل قراءة قايمة المتاح بس. قراءة قايمة المباع (status in ['تم البيع','تم الحجز'])
               بتيجي بنفس col وبنفس الحدث، ولو قبلناها بنستبدل dataStore بوحدات المباع بس،
               فالوحدات المتاحة تختفي من الجدول والشيبس لحد ما الصفحة تتعمل لها reload. */
            const __k = String(d.key || '');
            /* الشرط الأول (بوابة): بنكمل بس لو الحدث جاي من قراءة قايمة المتاح ونتيجته فيها وحدات.
               أي مفتاح تاني — قايمة المباع، قايمة المحذوف، أي شكل لسه محدش شافه — بيرجع من هنا،
               وكذلك أي نتيجة فاضية. مش بنحاول نعدد الأشكال الممنوعة، بنسمح بواحد بس.
               الشرط التاني (حزام): لو لسه فيه مستند «تم البيع» في النتيجة، مش قايمة متاح. */
            if (__k.indexOf('متاح') === -1 || !d.snap.docs.length) return;
            for (let __i = 0; __i < d.snap.docs.length; __i++) {
                let __st = '';
                try {
                    const __x = d.snap.docs[__i];
                    const __dd = (typeof __x.data === 'function') ? __x.data() : (__x.data || __x);
                    __st = String((__dd && __dd.status) || '');
                } catch (e) { __st = ''; }
                if (__st === 'تم البيع') return;
            }
            const availableProps = d.snap.docs.map(x => ({ id: x.id, ...x.data() }));
            const soldProps = Array.isArray(window.dataStore) ? window.dataStore.filter(p => p.status === 'تم البيع') : [];
            const next = [...availableProps, ...soldProps];
            const sig = sigOf(next);
            if (!sig) return;
            if (sig === sigOf(window.dataStore) || sig === lastSig) return;
            lastSig = sig;
            window.dataStore = next;
            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.renderTabs === 'function') window.renderTabs();
        } catch (e) {}
    });
})();

window.forceSyncPropertiesData = async () => {
    if (typeof window.showLoader === 'function') window.showLoader();
    try {
        const result = await window.loadPropertiesFromCacheOrFirestore(true);
        if (typeof window.showToast === 'function') {
            window.showToast(`تم التحديث بنجاح (${result.count} وحدة)`, 'success');
        }
    } catch (error) {
        console.error('Force sync failed:', error);
        if (typeof window.showToast === 'function') {
            window.showToast('فشل التحديث، يرجى المحاولة لاحقاً', 'error');
        }
    } finally {
        if (typeof window.hideLoader === 'function') window.hideLoader();
    }
};

window.ensureForceSyncButton = () => {
    if (document.getElementById('forceSyncBtn')) return;
    const target = document.getElementById('appSection') || document.body;
    if (!target) return;

    const btn = document.createElement('button');
    btn.id = 'forceSyncBtn';
    btn.type = 'button';
    btn.textContent = '🔄 تحديث البيانات';
    btn.className = 'fixed bottom-4 left-4 z-[9999] rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-blue-600 hover:text-white px-3.5 py-2 text-[11px] font-black shadow-md border border-slate-200 dark:border-slate-700 transition no-print';
    btn.onclick = () => window.forceSyncPropertiesData();
    target.appendChild(btn);
};

const __handleAuthState = async (user) => {
    if (window.isRegisteringProcess) return;

    if (user) {
        /* 2026-12-16: onAuthStateChanged fires more than once per sign-in, and each firing used to run
           this whole function again - a server read of the user document, a roles read and six renders.
           Two flags, not one: BUSY is set here and always cleared in the finally below, DONE is set only
           on the last line of the successful path. That distinction matters because this function
           swallows most of its own failures - the roles read catches its own timeout and carries on -
           so a single flag set at the top would leave a signed-in user with a half-built page and no
           retry for the life of the tab. With DONE only set at the end, a partial init leaves both
           flags clear and the next auth event tries again, which is what happens today. */
        if (window.__aqariAuthInitDone === user.uid) { window.__aqariInitSkipped = (window.__aqariInitSkipped || 0) + 1; return; }
        if (window.__aqariAuthInitBusy === user.uid) { window.__aqariInitSkipped = (window.__aqariInitSkipped || 0) + 1; return; }
        window.__aqariAuthInitBusy = user.uid;
        window.__aqariInitCount = (window.__aqariInitCount || 0) + 1;
        /* set by the roles catch below: a roles read that timed out still lets the page finish, but it
           must not count as a completed initialisation, or the page is left with no permissions and no
           retry for the life of the tab. */
        var __rolesLoadFailed = false;
        try {
        window.loggedInUserDocId = user.uid;
        window.__aqariAuthReady = true;
        if (window.__aqariStep) window.__aqariStep('auth-state', 'signed-in');
        
        /*__AQ_RESILIENCE_START__*/
        /* 2026-12-16: a read must never end the sign-in, and it must never open a door either.
           Server, then cache, then a named card with a retry - never the app.
           Why not the app: every access gate in this function (blocked, pending, support, system
           lock) sits after this point, initAppListeners has no role gate of its own so the properties
           listener would load the full unit list regardless of permissions, and any role recovered
           from local storage is editable by whoever is holding the browser. So an unverified session
           shows a card and nothing else, and the retry re-enters this function so the gates run when
           the document finally arrives. */
        let userDoc = null;
        window.__aqariFallback = window.__aqariFallback || { at: Date.now() };
        try {
            userDoc = await withTimeout(getDocFromServer(doc(db, 'users', user.uid)), 8000, 'users-doc');
            window.__aqariFallback.userDoc = 'server';
        } catch (e) {
            console.warn('Server read of user doc failed, falling back to cache', e);
            try {
                userDoc = await getDoc(doc(db, 'users', user.uid));
                window.__aqariFallback.userDoc = 'cache';
            } catch (e2) {
                console.warn('Cached user document failed too; showing the unverified card', e2);
                userDoc = null;
                window.__aqariFallback.userDoc = 'none';
            }
        }
        if (!userDoc) {
            /* a tab that was already verified is never downgraded: DONE can be cleared later by
               INIT_LISTENERS_FAILED or RENDER_FAILED, and a following failed read must not hide a
               working app that still has its listeners attached and data flowing. */
            /* the flag alone is not enough: a Firebase-initiated sign-out (token revoked, account
               disabled, password changed elsewhere) hides the app and shows the login form without
               resetting isListenersAttached. Requiring the app to be on screen means a tab that signed
               out and back in still gets the card instead of sitting on a login form for ever. */
            var __appOnScreen = false;
            try { var __asx = document.getElementById('appSection'); __appOnScreen = !!(__asx && __asx.classList && !__asx.classList.contains('hidden')); } catch (_) {}
            if (window.isListenersAttached && __appOnScreen) {
                try { if (window.__aqariLog) window.__aqariLog('USER_DOC_UNVERIFIED_SKIPPED', { msg: 'قراءة فاشلة في تاب متحقق بالفعل — مش بننزّله', step: 'user-doc' }); } catch (_) {}
                return;
            }
            window.__aqariMinimalTries = (window.__aqariMinimalTries || 0) + 1;
            /* the one gate that must never be skipped: if the system is locked, its own screen wins */
            try {
                var __arm = window.__aqariArmSystemLock;
                if (typeof __arm !== 'function') {
                    const __sl = await import('./system_lock.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1'));
                    __arm = __sl && __sl.armSystemLock;
                }
                if (typeof __arm === 'function' && await __arm('unverified')) {
                    /* the lock screen is up: clear the splash and emit the step first, or the loader
                       sits over the lock screen for its full thirty seconds */
                    try { if (typeof window.hideLoader === 'function') window.hideLoader(); } catch (_) {}
                    try { var __ld0 = document.getElementById('initialLoader'); if (__ld0) __ld0.style.display = 'none'; } catch (_) {}
                    try { if (window.__aqariStep) window.__aqariStep('system-locked', 'shown'); } catch (_) {}
                    try { if (window.__aqariStep) window.__aqariStep('ready'); } catch (_) {}
                    return;
                }
            } catch (e) {}
            try { if (typeof window.hideLoader === 'function') window.hideLoader(); } catch (_) {}
            try { var __ld = document.getElementById('initialLoader'); if (__ld) __ld.style.display = 'none'; } catch (_) {}
            try {
                var __ls = document.getElementById('loginSection');
                if (__ls) { __ls.classList.add('hidden'); __ls.classList.remove('flex'); }
                var __as = document.getElementById('appSection');
                if (__as) __as.classList.add('hidden');
                var __c = document.getElementById('verifyCard');
                if (!__c) {
                    __c = document.createElement('div');
                    __c.id = 'verifyCard';
                    (document.body || document.documentElement).appendChild(__c);
                }
                __c.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;background:#f8fafc;color:#25303b;font:800 15px/1.7 system-ui,-apple-system,sans-serif;text-align:center;direction:rtl;padding:24px';
                __c.innerHTML = '<div style="font-size:18px">تعذر التحقق من حسابك</div>' +
                    '<div style="font-weight:700;color:#64748b;max-width:340px">الاتصال بخدمة البيانات فشل. بياناتك على السيرفر ما اتغيرتش، وبنحاول تاني لوحدنا.</div>' +
                    '<button id="verifyRetry" style="background:#4f6f8f;color:#fff;border:0;border-radius:12px;padding:10px 22px;font-weight:900;cursor:pointer">إعادة المحاولة</button>' +
                    '<div id="verifyNote" style="font-size:11px;color:#94a3b8"></div>';
                var __b = document.getElementById('verifyRetry');
                if (__b) __b.onclick = function () {
                    /* DONE only: clearing BUSY here would let a click start a second init while a
                       timer-driven attempt is still in flight. With BUSY left alone the click is
                       absorbed by the in-flight guard at the top of this function. */
                    window.__aqariAuthInitDone = null;
                    try { if (auth && auth.currentUser) __handleAuthState(auth.currentUser); } catch (e) {}
                };
                var __n = document.getElementById('verifyNote');
                if (__n) __n.textContent = 'المحاولة ' + window.__aqariMinimalTries;
            } catch (_) {}
            try { if (window.__aqariLog) window.__aqariLog('USER_DOC_UNVERIFIED', { msg: 'ملف المستخدم مش مقروء (' + window.__aqariFallback.userDoc + ') — بطاقة تحقق، مش دخول', step: 'user-doc' }); } catch (_) {}
            try { if (window.__aqariStep) window.__aqariStep('ready'); } catch (_) {}
            /* bounded: after three unverified attempts the init counts as done, so later auth events do
               not each spend another 8-second read. The retry button and the timer both clear it again. */
            if (window.__aqariMinimalTries >= 3) window.__aqariAuthInitDone = user.uid;
            setTimeout(function () {
                try {
                    /* bounded: after three attempts only the button can retry, otherwise a dead backend
                       would cost a new eight-second read and a card re-render every twelve seconds */
                    if ((window.__aqariMinimalTries || 0) >= 3) return;
                    if (!auth || !auth.currentUser) return;
                    /* a timer scheduled before a successful recovery must not fire after it */
                    if (window.__aqariAuthInitDone === auth.currentUser.uid) return;
                    window.__aqariAuthInitDone = null;
                    __handleAuthState(auth.currentUser);
                } catch (_) {}
            }, 4000);
            return;
        }
        window.__aqariMinimalTries = 0;
        /* the card is a fixed full-screen overlay: if an earlier attempt put it up it has to go before
           the app section is shown, or it sits on top of a working app until a reload */
        try {
            var __vc = document.getElementById('verifyCard');
            if (__vc) { if (typeof __vc.remove === 'function') __vc.remove(); else if (__vc.parentNode) __vc.parentNode.removeChild(__vc); }
        } catch (_) {}
        /*__AQ_RESILIENCE_END__*/
        
        // 💡 الحل الجذري: لو الحساب اتعمل في فايربيز بس الداتابيز رفضته، ننشئ له ملف إجباري برتبة (قيد المراجعة)
        if (!userDoc.exists()) {
            await setDoc(doc(db, 'users', user.uid), { 
                email: user.email || user.phoneNumber || 'no-email', 
                role: 'pending', 
                name: 'طلب جديد (تحتاج تعديل الاسم)', 
                teamId: '', 
                phone: user.phoneNumber || '', 
                whatsapp: '', 
                target: 0, 
                records: [] 
            }, { merge: true });
            userDoc = await getDoc(doc(db, 'users', user.uid));
        }

        const rawRole = userDoc.data().role || 'pending';
        const normalizedAuthRole = rawRole.toString().trim().toLowerCase();
        
        if (normalizedAuthRole === 'admin' || user.email?.toLowerCase() === "ym27891@gmail.com") {
            window.currentUserRole = 'admin';
        } else if (normalizedAuthRole === 'customer' || normalizedAuthRole === 'client') {
            window.currentUserRole = 'customer';
        } else if (normalizedAuthRole === 'blocked') {
            window.currentUserRole = 'blocked';
        } else if (normalizedAuthRole === 'pending') {
            window.currentUserRole = 'pending';
        } else {
            // 💡 التعديل الجذري: هنا نحتفظ باسم الرتبة الحقيقي (زي "اوبریشن" أو غيره) 
            // بدلاً من إجباره على أن يكون 'sales' وهو ما كان يمسح الصلاحيات!
            window.currentUserRole = rawRole; 
        }
        window.currentUserTeamId = userDoc.data().teamId || '';
        if (window.__aqariStep) window.__aqariStep('user-doc', window.currentUserRole);
        window.currentUserName = userDoc.data().name || '';
        window.loggedInUserName = window.currentUserName;
        
        // 🛡️ [تأمين الطرد والحظر] 🛡️
        if (window.currentUserRole === 'blocked') {
            if(typeof window.showToast === 'function') window.showToast("🔒 عفواً، تم حظر هذا الحساب من النظام.", "error");
            signOut(auth).then(() => { location.reload(); });
            return;
        }

       // 🛡️ [تأمين الانتظار - Approval System] 🛡️
        if (window.currentUserRole === 'pending') {
            if(typeof window.showToast === 'function') window.showToast("⏳ حسابك قيد المراجعة حالياً من قبل الإدارة. يرجى الانتظار.", "error");
            signOut(auth).then(() => { 
                document.getElementById('loginSection').classList.remove('hidden');
                document.getElementById('loginSection').classList.add('flex');
                document.getElementById('appSection').classList.add('hidden');
                if(document.getElementById('initialLoader')) document.getElementById('initialLoader').style.display = 'none';
                if(typeof window.hideLoader === 'function') window.hideLoader();
            });
            return; 
        }
        
        // حساب الصيانة: شاشة سجل الأخطاء فقط. من غير listeners على المستخدمين أو الأقساط أو العملاء.
        if (window.currentUserRole === 'support') {
            await import('./support_screen.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1'));
            window.showSupportScreen(user);
            return;
        }

        /* القفل المؤقت للنظام: الأدمن بيكمل عادي، أي دور تاني بيقف على شاشة القفل ومش بيكمل للبرنامج. */
        try {
            const __sl = await import('./system_lock.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1'));
            if (__sl && typeof __sl.armSystemLock === 'function' && await __sl.armSystemLock(window.currentUserRole)) {
                const __lkLoader = document.getElementById('initialLoader'); if (__lkLoader) __lkLoader.style.display = 'none';
                const __lkLogin = document.getElementById('loginSection'); if (__lkLogin) { __lkLogin.classList.add('hidden'); __lkLogin.classList.remove('flex'); }
                if (window.__aqariStep) window.__aqariStep('system-locked', 'shown');
                return;
            }
        } catch (e) {
            if (window.__aqariLog) window.__aqariLog('SYSTEM_LOCK_UNAVAILABLE', { msg: String((e && e.message) || e), step: 'system-lock' });
        }
        import('./feature_switches.js').catch(() => {});
        import('./tech_errors.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1')).catch(() => {});

        // طرد فوري: لو الحساب اتحظر أو اتحذف أو رجع قيد المراجعة أثناء الجلسة يتقفل التطبيق على طول (قراءة مستند واحد فقط)
        if (window.__sessionGuardUnsub) { try { window.__sessionGuardUnsub(); } catch (e) {} }
        window.__sessionGuardUnsub = onSnapshot(doc(db, 'users', user.uid), (snap) => {
            if (snap.metadata.fromCache && !snap.exists()) return;
            // مؤشر قراءة الإشعارات للحساب: بنبعته لـ features.js من نفس الـ snapshot بدل قراءات إضافية
            try {
                const __notifReadAtCloud = snap.exists() ? Number((snap.data() || {}).notifReadAt || 0) : 0;
                window.__notifCloudReadAt = __notifReadAtCloud;
                window.__notifCloudReadAtUid = user.uid;
                if (typeof window.__onNotifCloudRead === 'function') window.__onNotifCloudRead(__notifReadAtCloud, user.uid);
            } catch (_) {}
            const r = snap.exists() ? String(snap.data().role || 'pending').trim().toLowerCase() : 'deleted';
            if (r === 'blocked' || r === 'pending' || r === 'deleted') {
                try { window.__sessionGuardUnsub(); } catch (e) {}
                signOut(auth).finally(() => { location.reload(); });
            }
        }, () => {});

        if(userDoc.exists() && userDoc.data().name) {
            window.currentAgentName = userDoc.data().name;
            window.currentAgentPhone = userDoc.data().phone || "01000000000";
            window.currentAgentWhatsapp = userDoc.data().whatsapp || "201000000000";
        } else {
            window.currentAgentName = "";
            const nameModal = document.getElementById('nameSetupModal');
            if(nameModal) nameModal.style.display = 'flex';
        }
        if (rtdb) { // demo: no Realtime Database in the demo project
            set(ref(rtdb, 'status/' + user.uid), { email: user.email || user.phoneNumber || 'unknown', online: true });
            onDisconnect(ref(rtdb, 'status/' + user.uid)).remove();
        }
        
        const loginSec = document.getElementById('loginSection');
        if(loginSec) {
            loginSec.classList.add('hidden');
            loginSec.classList.remove('flex');
        }
        const appSec = document.getElementById('appSection');
        if(appSec) appSec.classList.remove('hidden');
        
       const _applyMapButtons = () => {
       const hasMapPerm = window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageMap);
        if (hasMapPerm) {
            if(document.getElementById('mapBtn')) document.getElementById('mapBtn').classList.add('hidden');
            if(document.getElementById('adminMapEditBtn')) {
                document.getElementById('adminMapEditBtn').classList.remove('hidden');
                document.getElementById('adminMapEditBtn').classList.add('flex');
            }
        } else {
            if(document.getElementById('mapBtn')) document.getElementById('mapBtn').classList.remove('hidden');
            if(document.getElementById('adminMapEditBtn')) {
                document.getElementById('adminMapEditBtn').classList.add('hidden');
                document.getElementById('adminMapEditBtn').classList.remove('flex');
            }
        }

       };
       _applyMapButtons();

        try {
            const rolesSnap = await withTimeout(getDocs(collection(db, 'roles')), 8000, 'roles');
            window.rolesStore = rolesSnap.docs.map(d => ({id: d.id, ...d.data()}));
            window.__aqariFallback.roles = 'server';
        } catch (rolesErr) {
            __rolesLoadFailed = true;
            window.__aqariFallback.roles = 'failed';
            console.warn('Roles load failed; keeping current permissions', rolesErr);
            if (window.__aqariLog) window.__aqariLog('ROLES_LOAD_FAILED', { msg: String((rolesErr && rolesErr.message) || rolesErr), step: 'permissions' });
        }
        if(typeof window.applyPermissionsToUI === 'function') window.applyPermissionsToUI(); 
        _applyMapButtons(); // الصلاحيات اتحمّلت دلوقتي: نعيد قرار أزرار الخريطة بعد تحميل الرتب
        if (window.__aqariStep) window.__aqariStep('permissions', window.currentUserRole);
        /* سجل الأخطاء الفنية: للأدمن بس، بيفتح نفس شاشة سجل الأخطاء الموجودة (قراءة). */
        try {
            var teb = document.getElementById('techErrBtn');
            if (teb) { if (window.currentUserRole === 'admin') teb.classList.remove('hidden'); else teb.classList.add('hidden'); }
            /* FIX: support_screen.js مابيعملش export لـ showSupportScreen، بيعرّفها على window بس،
               فالشرط القديم (m.showSupportScreen) كان دايمًا false والزرار مكنش بيفتح أي حاجة
               من غير أي خطأ في الكونسول. بنستخدم اللي على window وبنفتح تاب سجل الأخطاء مباشرة. */
            window.openTechErrors = function () {
                import('./support_screen.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1')).then(function (m) {
                    var fn = window.showSupportScreen || (m && m.showSupportScreen);
                    if (typeof fn !== 'function') {
                        if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_UNAVAILABLE', { msg: 'showSupportScreen مش موجودة', step: 'tech-errors' });
                        if (window.showToast) window.showToast('سجل الأخطاء مش متاح دلوقتي', 'error');
                        return;
                    }
                    Promise.resolve(fn(auth.currentUser, { admin: true })).then(function () {
                        var box = document.getElementById('supportScreen');
                        if (!box) { if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_NO_OVERLAY', { msg: 'الشاشة مافتتحتش', step: 'tech-errors' }); if (window.showToast) window.showToast('سجل الأخطاء مافتحش', 'error'); return; }
                        var tab = document.querySelector('#supportScreen .sp-tab[data-t="err"]');
                        if (tab) tab.click();
                    }).catch(function (e) {
                        if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_OPEN_FAILED', { msg: String((e && e.message) || e), step: 'tech-errors' });
                    });
                }).catch(function (e) {
                    if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_IMPORT_FAILED', { msg: String((e && e.message) || e), step: 'tech-errors' });
                });
            };
        } catch (e) {}

        /* 2026-12-16: this was `void initAppListeners()`, so DONE was set on the next line whatever
           happened inside it, and initAppListeners latches isListenersAttached before doing any work -
           so a throw in those 540 lines left whatever had not attached never attaching, with DONE set
           and the retry a no-op. The catch puts both back so the next auth event really does retry. */
        if (typeof initAppListeners === 'function') {
            void initAppListeners().catch(function (e) {
                window.isListenersAttached = false;
                window.__aqariAuthInitDone = null;
                try { window.__aqariLog && window.__aqariLog('INIT_LISTENERS_FAILED', { msg: String((e && e.message) || e), step: 'listeners' }); } catch (_) {}
            });
        }
        if (!__rolesLoadFailed) window.__aqariAuthInitDone = user.uid;
        } finally { window.__aqariAuthInitBusy = null; }
    } else {
        window.__aqariAuthInitDone = null;
        window.__aqariAuthInitBusy = null;
        const loginSec = document.getElementById('loginSection');
        if(loginSec) {
            loginSec.classList.remove('hidden');
            loginSec.classList.add('flex');
        }
        const appSec = document.getElementById('appSection');
        if(appSec) appSec.classList.add('hidden');
    }

if (window.__aqariStep) window.__aqariStep('ready');
    };

// أي استثناء جوه مسار الدخول كان بيسيب شاشة "جاري تحميل النظام" شغالة للأبد. دلوقتي بنمسك الخطأ،
// بنسجله في سجل الإقلاع، وبنقفل الشاشة في كل الحالات عشان المستخدم يشوف رسالة بدل شاشة معلقة.
onAuthStateChanged(auth, (user) => {
    Promise.resolve()
        .then(() => __handleAuthState(user))
        .catch((authErr) => {
            window.__aqariAuthInitDone = null;
            window.__aqariAuthInitBusy = null;
            console.error('Auth handler failed', authErr);
            try { window.__authLastError = String((authErr && authErr.code) || (authErr && authErr.message) || authErr).slice(0, 200); } catch (_) {}
            try { if (window.__aqariLog) window.__aqariLog('AUTH_HANDLER_FAILED', { msg: window.__authLastError, step: 'auth-state' }); } catch (_) {}
            try { if (typeof window.showToast === 'function') window.showToast('تعذر إكمال الدخول. جرّب إعادة المحاولة.', 'error'); } catch (_) {}
        })
        .finally(() => {
            try { if (document.getElementById('initialLoader')) document.getElementById('initialLoader').style.display = 'none'; } catch (_) {}
            try { if (typeof window.hideLoader === 'function') window.hideLoader(); } catch (_) {}
        });
});

window.applyPermissionsToUI = () => {
    /* Called from the post-auth path, the roles listener and the role editor. A call that arrives while
       one is running is not dropped - it sets a dirty flag and the running call re-runs itself once at
       the end of its render chain. Dropping it would lose a role change that landed mid-run, because
       the running call read its stores at its own start. */
    if (window.__applyPermBusy) { window.__applyPermDirty = true; return; }
    window.__applyPermBusy = true;
    var __permChained = false;
    /* Safety net, not a lock release: if the body throws before it reaches the chain below, the lock is
       freed on the next task instead of stranding every later call. On the normal path the chain has
       already been queued by then and this does nothing. */
    setTimeout(function () { if (!__permChained) window.__applyPermBusy = false; }, 0);
    const basePermissions = {
        canAddProp: false,
        canEditProp: false,
        canEditPrice: false,
        canBulkEdit: false,
        canDeleteProp: false,
        canManagePlans: false,
        canChangeStatus: false,
        canCancelStatus: false,
        canViewResale: false,
        canAddResale: false,
        canDeleteResale: false,
        canSellResale: false,
        canViewSalesReports: false,
        canSalesPeriod: false,
        canViewCancelReports: false,
        canManageCollections: false,
        canManageCommissions: false,
        canManageSalaries: false,
        canViewEmpStatement: false,
        canConfirmUnitExtras: false,
        canManageExpenses: false,
        canManageTeams: false,
        canManageUsers: false,
        canManageRoles: false,
        canManageRecords: false,
        canExportFinance: false,
        canManageFinanceSettings: false,
        canManagePaymentMethods: false,
        canReopenSoldUnit: false,
        canAccJournal: false,
        canAccLedger: false,
        canAccTB: false,
        canAccIS: false,
        canAccBS: false,
        canAccCF: false,
        canAccPending: false,
        canAccManual: false,
        canAccAudit: false,
        canAccCorrect: false,
        canEditCashRows: false,
        canAccSettings: false,
        canAccSalesConfirm: false,
        canManageFinance: false,
        canManageContracts: false,
        canManageBrokers: false,
        canManageBrokerPortal: false,
        canEditBrokerAll: false,
        canEditBrokerOwn: false,
        canManageMarketing: false,
        canManageCS: false,
        canManageComplaints: false,
        canViewBrokers: false,
        canAddBrokers: false,
        canEditBrokers: false,
        canDeleteBrokers: false,
        canViewAnalytics: false,
        canManageCustomers: false,
        isTeamLeader: false,
        canManageSupport: false,
        canLockSystem: false,
      canManageBoardRequests: false,
        canViewBoardRequests: false,
        canHideBuildings: false,
        canManageOperations: false,
        canToggleHotDeal: false
    };
    if (window.currentUserRole === 'admin') {
        window.myPermissions = { ...basePermissions, ...Object.fromEntries(Object.keys(basePermissions).map(key => [key, true])) };
        window.myPermissions.isTeamLeader = false;
    } else {
        const roleObj = (typeof window.rolesStore !== 'undefined' ? window.rolesStore : []).find(r => r.name === window.currentUserRole);
        const p = roleObj && roleObj.perms ? roleObj.perms : {};
        /* رتبة اسمها مش موجود في قائمة الرتب (غلطة كتابة، أو رتبة اتشالت من غير ما حد ينقل الموظف):
           في الحالة دي كل الصلاحيات بتبقى مقفولة والسكوت بيخلّي المستخدم يفتكر النظام باظ.
           بنقولها على الشاشة بصراحة. */
        try {
            /* الرتب اللي التطبيق نفسه بيديها صلاحيات بالكود، مش من ملف الرتبة:
               admin (كل حاجة) وsales (ثلاث صلاحيات الوسطاء). دول مش «رتبة ضايعة» حتى لو
               مفيش لهم ملف رتبة، فالشريط الأحمر ما يظهرش ليهم. */
            const _codeGrantedRoles = ['admin', 'sales', 'support', 'customer', 'client', 'blocked', 'pending'];
            const _roleName = String(window.currentUserRole || '').trim();
            const _lower = _roleName.toLowerCase();
            const _mkBar = function (id, text) {
                if (document.getElementById(id)) return;
                const _bar = document.createElement('div');
                _bar.id = id;
                _bar.setAttribute('role', 'alert');
                _bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483600;background:#b91c1c;color:#fff;padding:10px 14px;font:700 13px/1.6 system-ui,-apple-system,sans-serif;text-align:center;direction:rtl;box-shadow:0 2px 10px rgba(0,0,0,.25)';
                _bar.textContent = text;
                (document.body || document.documentElement).appendChild(_bar);
            };
            if (!roleObj && _roleName && _codeGrantedRoles.indexOf(_lower) === -1) {
                _mkBar('roleMissingBar', 'رتبتك «' + _roleName + '» مش موجودة في قائمة الرتب، فكل الصلاحيات مقفولة. كلّم المسؤول يظبط رتبتك.');
            }
            if (_roleName && _codeGrantedRoles.indexOf(_lower) === -1) {
                getDoc(doc(db, 'rolePerms', _roleName)).then(function (snap) {
                    if (!snap.exists()) _mkBar('roleMirrorMissingBar', 'صلاحيات رتبتك «' + _roleName + '» مش متزامنة مع السيرفر، فبعض الأزرار هتترفض. كلّم المسؤول.');
                }).catch(function () {});
            }
        } catch (e) {}

        /* المرآة على السيرفر: لو الرتبة موجودة بس مستند rolePerms مش موجود، القواعد هترفض
           كل حاجة مقفولة بالصلاحيات من غير ما تقول ليه. بنفحصها مرة واحدة عند الدخول. */
        try {
            if (roleObj && window.currentUserRole && window.currentUserRole !== 'admin') {
                getDoc(doc(db, 'rolePerms', String(window.currentUserRole).trim())).then(function (snap) {
                    if (snap.exists()) return;
                    if (document.getElementById('roleMirrorMissingBar')) return;
                    const _mb = document.createElement('div');
                    _mb.id = 'roleMirrorMissingBar';
                    _mb.setAttribute('role', 'alert');
                    _mb.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:2147483600;background:#b91c1c;color:#fff;padding:10px 14px;font:700 13px/1.6 system-ui,-apple-system,sans-serif;text-align:center;direction:rtl;box-shadow:0 2px 10px rgba(0,0,0,.25)';
                    _mb.textContent = 'صلاحيات رتبتك «' + window.currentUserRole + '» مش متزامنة مع السيرفر، فبعض الأزرار هتترفض. كلّم المسؤول.';
                    document.body.appendChild(_mb);
                }).catch(function () {});
            }
        } catch (e) {}

        window.myPermissions = {
            ...basePermissions,
            canAddProp: !!(p.canAddProp || p.canAdd || false),
            canEditProp: !!(p.canEditProp || p.canEdit || false),
            canEditPrice: !!(p.canEditPrice || false),
            canToggleHotDeal: !!(p.canToggleHotDeal || false),
            canBulkEdit: !!(p.canBulkEdit || false),
            canDeleteProp: !!(p.canDeleteProp || false),
            canManagePlans: !!(p.canManagePlans || false),
            canChangeStatus: !!(p.canChangeStatus || false),
            canCancelStatus: !!(p.canCancelStatus || false),
            canViewResale: p.canViewResale !== undefined ? !!p.canViewResale : true,
            canAddResale: !!(p.canAddResale || false),
            canDeleteResale: !!(p.canDeleteResale || false),
            /* ترحيل عند القراءة، من غير أي كتابة على البيانات:
               اللي معاه «إضافة وحدات ريسيل» بالفعل بياخد «بيع وحدات الريسيل» تلقائياً،
               فأي حد شغال على الريسيل النهاردة ما بيخسرش حاجة.
               أي رتبة تانية (والرتب الجديدة) بتبدأ false، والتفعيل بيبقى بقرار صريح
               من شاشة الرتب. لو حد ظبّط canSellResale بنفسه، اللي هو كتبه هو اللي يمشي. */
            canSellResale: (p.canSellResale !== undefined) ? !!p.canSellResale : !!(p.canAddResale || false),
            canViewSalesReports: !!(p.canViewSalesReports || p.canViewReports || false),
            canSalesPeriod: p.canSalesPeriod !== undefined ? !!p.canSalesPeriod : true,
            canViewCancelReports: !!(p.canViewCancelReports || p.canViewReports || false),
            canManageCollections: !!(p.canManageCollections || false),
            canManageCommissions: !!(p.canManageCommissions || false),
            canManageSalaries: !!(p.canManageSalaries || false),
            canViewEmpStatement: !!(p.canViewEmpStatement || false),
            canConfirmUnitExtras: !!(p.canConfirmUnitExtras || false),
            canManageExpenses: !!(p.canManageExpenses || false),
            canManageTeams: !!(p.canManageTeams || false),
            canManageUsers: !!(p.canManageUsers || false),
            canManageRoles: !!(p.canManageRoles || false),
            canManageRecords: !!(p.canManageRecords || false),
            canExportFinance: !!(p.canExportFinance || false),
            canManageFinanceSettings: !!(p.canManageFinanceSettings || false),
            canManagePaymentMethods: !!(p.canManagePaymentMethods || false),
            canReopenSoldUnit: !!(p.canReopenSoldUnit || false),
            canAccJournal: !!(p.canAccJournal || false),
            canAccLedger: !!(p.canAccLedger || false),
            canAccTB: !!(p.canAccTB || false),
            canAccIS: !!(p.canAccIS || false),
            canAccBS: !!(p.canAccBS || false),
            canAccCF: !!(p.canAccCF || false),
            canAccPending: !!(p.canAccPending || false),
            canAccManual: !!(p.canAccManual || false),
            canAccAudit: !!(p.canAccAudit || false),
            canAccCorrect: !!(p.canAccCorrect || false),
            canEditCashRows: !!(p.canEditCashRows || false),
            canAccSettings: !!(p.canAccSettings || false),
            canAccSalesConfirm: !!(p.canAccSalesConfirm || false),
            canManageFinance: !!(p.canManageFinance || false),
            canManageContracts: !!(p.canManageContracts || false),
            canManageBrokers: !!(p.canManageBrokers || false),
            canManageBrokerPortal: !!(p.canManageBrokerPortal || false),
            canEditBrokerAll: !!(p.canEditBrokerAll || false),
            canEditBrokerOwn: !!(p.canEditBrokerOwn || false),
            canManageMarketing: !!(p.canManageMarketing || false),
            canManageCS: !!(p.canManageCS || false),
            canManageComplaints: !!(p.canManageComplaints || false),
            canViewBrokers: !!(p.canViewBrokers || false),
            canAddBrokers: !!(p.canAddBrokers || window.currentUserRole === 'sales'),
            canEditBrokers: !!(p.canEditBrokers || window.currentUserRole === 'sales'),
            canDeleteBrokers: !!(p.canDeleteBrokers || window.currentUserRole === 'sales'),
            canViewAnalytics: !!(p.canViewAnalytics || false),
            canManageCustomers: !!(p.canManageCustomers || false),
            isTeamLeader: !!(p.isTeamLeader || false),
            canManageSupport: !!(p.canManageSupport || false),
            canLockSystem: !!(p.canLockSystem || false),
            canManageBoardRequests: !!(p.canManageBoardRequests || false),
            canViewBoardRequests: !!(p.canViewBoardRequests || false),
            canHideBuildings: !!(p.canHideBuildings || false),
            canManageMap: !!(p.canManageMap || false),
            canViewAllStatus: !!(p.canViewAllStatus || false),
            canManageOperations: !!(p.canManageOperations || false)
        };
    }

    document.getElementById('adminArea')?.classList.toggle('hidden', !window.myPermissions.canAddProp);
    const viewAllBtn = document.getElementById('viewAllStatusBtn');
    if (viewAllBtn) {
        if (window.currentUserRole === 'admin' || window.myPermissions.canViewAllStatus) {
            viewAllBtn.classList.remove('hidden');
        } else {
            viewAllBtn.classList.add('hidden');
        }
    }
    document.getElementById('adminLogoUploader')?.classList.toggle('hidden', window.currentUserRole !== 'admin');
    document.getElementById('statsToggleBtn')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.canViewAnalytics));

    const canSeeTeamsPanel = window.myPermissions.canManageTeams || window.myPermissions.canManageUsers || window.myPermissions.isTeamLeader || window.currentUserRole === 'admin';
    const teamsBtn = document.getElementById('teamsManagementHeaderBtn');
    if (teamsBtn) {
        if (canSeeTeamsPanel) {
            teamsBtn.classList.remove('hidden');
            teamsBtn.classList.add('inline-flex');
        } else {
            teamsBtn.classList.add('hidden');
            teamsBtn.classList.remove('inline-flex');
        }
    }

    const isAdminOrSupport = window.currentUserRole === 'admin' || window.myPermissions.canManageSupport;
    const userChatBtn = document.getElementById('floatingUserChatBtn');
    const adminInboxBtn = document.getElementById('floatingAdminInboxBtn');

    if (userChatBtn) {
        userChatBtn.classList.toggle('hidden', isAdminOrSupport);
        userChatBtn.classList.toggle('flex', !isAdminOrSupport);
    }

    if (adminInboxBtn) {
        adminInboxBtn.classList.toggle('hidden', !isAdminOrSupport);
        adminInboxBtn.classList.toggle('flex', isAdminOrSupport);
    }

    const hasAnySidebarPerm = !!(
        window.myPermissions.canViewSalesReports ||
        window.myPermissions.canViewCancelReports ||
        window.myPermissions.canManageTeams ||
        window.myPermissions.canManageUsers ||
        window.myPermissions.canManageRoles ||
        window.myPermissions.canManageCollections ||
        window.myPermissions.canManageExpenses ||
        window.myPermissions.canBulkEdit ||
        window.myPermissions.canHideBuildings ||
        window.myPermissions.canDeleteProp ||
        window.myPermissions.canManagePlans ||
        window.myPermissions.canManageContracts ||
        window.myPermissions.canManageMarketing ||
        window.myPermissions.canManageBrokers ||
        window.myPermissions.canManageCS ||
        window.myPermissions.canManageComplaints ||
        window.myPermissions.canViewAnalytics ||
        window.myPermissions.canManageCustomers ||
        window.myPermissions.isTeamLeader ||
        window.currentUserRole === 'admin'
    );
    
    const sidebarToggle = document.getElementById('adminSidebarToggleBtn');
    if(sidebarToggle) {
        if(hasAnySidebarPerm) {
            sidebarToggle.classList.remove('hidden');
            sidebarToggle.classList.add('flex');
        } else {
            sidebarToggle.classList.add('hidden');
            sidebarToggle.classList.remove('flex');
        }
    }

    const financeMainBtn = document.getElementById('financeMainBtn');
    if(financeMainBtn) {
     // إزالة canExportFinance حتى لا يفتح المالية لمجرد أن الموظف يطبع تقارير الإدارة
        const canSeeFinance = window.currentUserRole === 'admin' || window.myPermissions.canManageExpenses || window.myPermissions.canManageCollections || window.myPermissions.canManageCommissions || window.myPermissions.canManageSalaries || window.myPermissions.canManageFinanceSettings || window.myPermissions.canAccJournal || window.myPermissions.canAccLedger || window.myPermissions.canAccTB || window.myPermissions.canAccIS || window.myPermissions.canAccBS || window.myPermissions.canAccCF || window.myPermissions.canAccPending || window.myPermissions.canAccManual || window.myPermissions.canAccAudit || window.myPermissions.canAccCorrect || window.myPermissions.canAccSettings || window.myPermissions.canAccSalesConfirm;
        if(canSeeFinance) {
            financeMainBtn.classList.remove('hidden');
            financeMainBtn.classList.add('flex');
        } else {
            financeMainBtn.classList.add('hidden');
            financeMainBtn.classList.remove('flex');
        }
    }

    const operationsMainBtn = document.getElementById('operationsMainBtn');
    if (operationsMainBtn) {
        const canSeeOperations = window.currentUserRole === 'admin' || window.myPermissions.canManageOperations;
        if (canSeeOperations) {
            operationsMainBtn.classList.remove('hidden');
            operationsMainBtn.classList.add('flex');
        } else {
            operationsMainBtn.classList.add('hidden');
            operationsMainBtn.classList.remove('flex');
        }
    }

    document.getElementById('tabBtnReports')?.classList.toggle('hidden', !(window.myPermissions.canViewSalesReports || window.myPermissions.canViewCancelReports || window.myPermissions.canManageCollections || window.myPermissions.isTeamLeader));
    document.getElementById('tabBtnAnalytics')?.classList.toggle('hidden', !window.myPermissions.canViewAnalytics);
    document.getElementById('tabBtnCustomers')?.classList.toggle('hidden', !window.myPermissions.canManageCustomers);
    document.getElementById('tabBtnTeams')?.classList.toggle('hidden', !(window.myPermissions.canManageTeams || window.myPermissions.canManageUsers || window.myPermissions.isTeamLeader));
    document.getElementById('tabBtnFinance')?.classList.toggle('hidden', !(window.myPermissions.canManageExpenses || window.myPermissions.canManageCollections || window.myPermissions.canManageCommissions));
    document.getElementById('tabBtnTools')?.classList.toggle('hidden', !(window.myPermissions.canBulkEdit || window.myPermissions.canManagePlans || window.myPermissions.canHideBuildings || window.myPermissions.canDeleteProp));
    document.getElementById('tabBtnRoles')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.canManageRoles));
    document.getElementById('tabBtnContracts')?.classList.toggle('hidden', !window.myPermissions.canManageContracts);
    document.getElementById('tabBtnMarketing')?.classList.toggle('hidden', !window.myPermissions.canManageMarketing);
    document.getElementById('tabBtnBoard')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.canManageBoardRequests || window.myPermissions.canViewBoardRequests));
    document.getElementById('tabBtnTLRequests')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.isTeamLeader));
    document.getElementById('tabBtnBrokers')?.classList.toggle('hidden', !window.myPermissions.canManageBrokers);
    document.getElementById('tabBtnCS')?.classList.toggle('hidden', !window.myPermissions.canManageCS);
    document.getElementById('tabBtnComplaints')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.canManageComplaints));
    // Brokers: top-bar button (preview state). Shown to admin and canManageBrokers only until real data exists.
    document.getElementById('brokersHeaderBtn')?.classList.toggle('hidden', !(window.currentUserRole === 'admin' || window.myPermissions.canManageBrokers || window.myPermissions.canViewBrokers || window.myPermissions.canAddBrokers || window.myPermissions.canEditBrokers || window.myPermissions.canDeleteBrokers || window.myPermissions.isTeamLeader));

    document.getElementById('btnReportSales')?.classList.toggle('hidden', !(window.myPermissions.canViewSalesReports || window.myPermissions.isTeamLeader));
    document.getElementById('btnReportCancel')?.classList.toggle('hidden', !window.myPermissions.canViewCancelReports);
    document.getElementById('adminTargetSection')?.classList.toggle('hidden', window.currentUserRole !== 'admin');
    document.getElementById('btnSystemLogs')?.classList.toggle('hidden', !window.myPermissions.canManageRecords);
    document.getElementById('btnLateInstallments')?.classList.toggle('hidden', !window.myPermissions.canManageCollections);
    document.getElementById('btnManagePlans')?.classList.toggle('hidden', !window.myPermissions.canManagePlans);
    const hasAnyToolAction = window.myPermissions.canBulkEdit || window.myPermissions.canHideBuildings || window.myPermissions.canDeleteProp;
    document.getElementById('btnBulkEdit')?.classList.toggle('hidden', !hasAnyToolAction);
    
    document.getElementById('sidebarBtnBulkPrice')?.classList.toggle('hidden', !window.myPermissions.canBulkEdit);
    document.getElementById('sidebarBtnHideBuilding')?.classList.toggle('hidden', !window.myPermissions.canHideBuildings);
    document.getElementById('sidebarBtnDeleteBuilding')?.classList.toggle('hidden', !window.myPermissions.canDeleteProp);
    document.getElementById('sidebarBtnUndoImport')?.classList.toggle('hidden', window.currentUserRole !== 'admin');
    document.getElementById('btnBulkUpload')?.classList.toggle('hidden', !window.myPermissions.canAddProp);
    if (document.getElementById('adminResaleAdd')) document.getElementById('adminResaleAdd').classList.toggle('hidden', !window.myPermissions.canAddResale);
    /* أزرار الريسيل (إضافة وحدة + رفع شيت) كانت ظاهرة للكل والفورم بس هو اللي بيتخفي.
       اللي مش معاه الصلاحية ما يشوفش الزرار أصلاً. */

    /* زرار «الريسيل» في الشريط: ما يظهرش للي معاهوش صلاحية رؤية الريسيل */
    (function () {
        try {
            var btn = Array.prototype.find.call(document.querySelectorAll('button'), function (b) {
                return b.getAttribute('onclick') === 'window.toggleResaleMenu()';
            });
            if (!btn) return;
            var allowed = window.currentUserRole === 'admin' || !!window.myPermissions.canViewResale;
            btn.classList.toggle('hidden', !allowed);
        } catch (e) {}
    })();
    (function () {
        var grp = document.getElementById('adminResaleActionsGroup');
        if (!grp) return;
        var allowed = window.currentUserRole === 'admin' || !!window.myPermissions.canAddResale;
        grp.classList.toggle('hidden', !allowed);
    })();
    document.getElementById('quickFinanceBtn')?.classList.toggle('hidden', !(window.myPermissions.canManageExpenses || window.myPermissions.canManageCollections || window.myPermissions.canManageCommissions));

    /* 2026-12-16: these six used to fire bare, so two calls to this function interleaved their renders
       and the same function could appear twice on one stack. They now run in the same order through one
       chain, each waiting for the one before, each with its own try/catch so one failure cannot stop the
       rest, and nothing moved to a timer, so what the user sees does not change.
       Note on the first one: renderTable is the debounced scheduler (inventory.js:661), not the render
       itself, so queueing it does not serialise the table - it sets a 250 ms timer and the table still
       renders outside this chain. It stays in the chain only so its scheduling keeps the same order. */
    window.__aqariRenderRuns = window.__aqariRenderRuns || {};
    var __chain = window.__aqariRenderChain || (window.__aqariRenderChain = Promise.resolve());
    function __queue(name, fn) {
        __chain = __chain.then(function () {
            try { fn(); window.__aqariRenderRuns[name] = (window.__aqariRenderRuns[name] || 0) + 1; }
            /* 2026-12-16: before this patch a throw here aborted the init into the retry path. Now it
               must not leave the page with an empty tab and DONE set for the life of the tab, so the
               catch clears DONE as well - the chain runs after DONE is set, so this is the only hook. */
            catch (e) {
                window.__aqariAuthInitDone = null;
                try { if (window.__aqariLog) window.__aqariLog('RENDER_FAILED', { msg: name + ': ' + String((e && e.message) || e), step: 'render' }); } catch (_) {}
            }
        });
        return __chain;
    }
    if (typeof window.renderTable === 'function') __queue('renderTable', function () { window.renderTable(); });
    if (typeof window.renderResale === 'function') __queue('renderResale', function () { window.renderResale(); });
    if (typeof window.updateTabReorderButtonVisibility === 'function') __queue('updateTabReorderButtonVisibility', function () { window.updateTabReorderButtonVisibility(); });
    if (window.myPermissions.canManageContracts && typeof window.renderContractsTab === 'function') __queue('renderContractsTab', function () { window.renderContractsTab(); });
    if (window.myPermissions.canViewAnalytics && typeof window.renderAnalyticsTab === 'function') __queue('renderAnalyticsTab', function () { window.renderAnalyticsTab(); });
    if (window.myPermissions.canManageCustomers && typeof window.renderCustomersTab === 'function') __queue('renderCustomersTab', function () { window.renderCustomersTab(); });
    /* release the lock at the end of this chain, re-run once if a call arrived mid-run, and reset the
       chain so it does not accumulate six closures per call for the life of the page */
    __permChained = true;
    window.__aqariRenderChain = __chain.then(function () {
        window.__aqariRenderChain = null;
        window.__applyPermBusy = false;
        if (window.__applyPermDirty) { window.__applyPermDirty = false; window.applyPermissionsToUI(); }
    }).catch(function () {
        window.__aqariRenderChain = null;
        window.__applyPermBusy = false;
    });
};

async function initAppListeners() {
    if (window.isListenersAttached) return;
    window.isListenersAttached = true;
    
    // 🎯 تفعيل مستمع الشركاء الخاص بالتقارير هنا بأمان تام
    if(typeof window.startGlobalPartnersListener === 'function') window.startGlobalPartnersListener();
    if(typeof window.ensureForceSyncButton === 'function') window.ensureForceSyncButton();

    onSnapshot(doc(db, 'settings', 'buildingOrder'), (snap) => {
        if(snap.exists()) {
            window.buildingOrderStore = snap.data().order || []; 
            window.hiddenBuildingsStore = snap.data().hidden || []; // 🎯 تخزين العمارات المخفية
            if(typeof window.renderTabs === 'function') window.renderTabs();
            if(typeof window.updateTabReorderButtonVisibility === 'function') window.updateTabReorderButtonVisibility();
        }
    });
    
    onSnapshot(collection(db, 'roles'), (snap) => {
        const nextStore = Array.isArray(window.rolesStore) ? [...window.rolesStore] : [];
        snap.docChanges().forEach((change) => {
            const item = { id: change.doc.id, ...change.doc.data() };
            const index = nextStore.findIndex(r => r.id === item.id);

            if (change.type === 'removed') {
                if (index !== -1) nextStore.splice(index, 1);
                return;
            }

            if (index !== -1) {
                nextStore[index] = item;
            } else {
                nextStore.push(item);
            }
        });

        window.rolesStore = nextStore;
        if(typeof window.applyPermissionsToUI === 'function') window.applyPermissionsToUI();
        if((window.currentUserRole === 'admin' || (window.myPermissions && window.myPermissions.canManageRoles)) && typeof window.renderRolesManagement === 'function') window.renderRolesManagement();
        if(window.allUsersData && typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList(); 
    });

   onSnapshot(doc(db, 'settings', 'companyConfig'), (snap) => { 
        if(snap.exists()) {
            const data = snap.data();
            window.showStatsToSales = !!data.showStatsToSales;
            window.companyFeatures = (data.features && typeof data.features === 'object') ? data.features : {};
            if (typeof window.applyFeatureSwitches === 'function') window.applyFeatureSwitches();
            window.companyYearlyTarget = data.yearlyTarget || 100000000; 
            window.companyMonthlyTarget = data.monthlyTarget || 10000000;
            window.savedCampaignsStore = Array.isArray(data.savedCampaigns) ? data.savedCampaigns : [];
            if (typeof window.renderSavedCampaignsDatalist === 'function') window.renderSavedCampaignsDatalist();
            if (data.logoBase64) window.companyGlobalLogo = data.logoBase64; 
        } 
        if(typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
        if(window.myPermissions?.canViewSalesReports && document.getElementById('adminReportModal')?.style.display === 'flex') {
            if(typeof window.updateReportData === 'function') window.updateReportData();
        }
    });
    
    onSnapshot(doc(db, 'settings', 'paymentPlans'), (snap) => { 
        if(snap.exists()) {
            window.paymentPlansStore = snap.data().plans || []; 
            window.cashDiscountStore = snap.data().cashDiscount !== undefined ? snap.data().cashDiscount : 5;
            if(typeof window.renderPaymentPlansAdmin === 'function') window.renderPaymentPlansAdmin();
            if(typeof window.populateCalculatorPlans === 'function') window.populateCalculatorPlans();
        } else {
            // حماية: لو اللقطة جاية من كاش المتصفح (مش من السيرفر) ده مش دليل إن الملف اتمسح، فمنعملش أي كتابة
            if (snap.metadata && snap.metadata.fromCache) return;
            // السيرفر هو اللي يأكد إن الملف مش موجود، وبعدين نرجّع من سجل النسخ لو موجود بدل الافتراضي
            (async () => {
                try {
                    const confirmSnap = await getDocFromServer(doc(db, 'settings', 'paymentPlans'));
                    if (confirmSnap.exists()) return;
                    let plans = [];
                    let disc = 10;
                    try {
                        const cfg = await getDocFromServer(doc(db, 'settings', 'companyConfig'));
                        const cd = cfg.exists() ? cfg.data() : {};
                        const hist = Array.isArray(cd.paymentPlansHistory) ? cd.paymentPlansHistory : [];
                        hist.forEach(h => { if (Array.isArray(h.plans) && h.plans.length >= plans.length) plans = h.plans; });
                        if (Array.isArray(cd.paymentPlansBackup) && cd.paymentPlansBackup.length > plans.length) plans = cd.paymentPlansBackup;
                    } catch (e) {}
                    const fromBackup = plans.length > 0;
                    if (!fromBackup) plans = [{id: '50m50', name: 'نظام 50 شهر (مقدم 50%)', downPct: 50, months: 50}];
                    await setDoc(doc(db, 'settings', 'paymentPlans'), { plans, cashDiscount: disc });
                    if (typeof window.logSecretAudit === 'function') window.logSecretAudit('تنبيه: ملف أنظمة السداد كان مفقود 🛡️', fromBackup ? `اتعمل ملف جديد برجوع ${plans.length} نظام من النسخة الاحتياطية (خصم الكاش اتحط 10% وراجعه)` : 'اتعمل ملف جديد بالنظام الافتراضي لأن مفيش نسخة احتياطية (خصم الكاش 10%)');
                } catch (e) { console.warn('plans missing check failed', e); }
            })();
        }
    });

    onSnapshot(doc(db, 'settings', 'financeConfig'), (snap) => {
        if(snap.exists()) window.financeCategoriesStore = snap.data();
        if(typeof window.renderFinanceSettings === 'function') window.renderFinanceSettings();
        if(typeof window.populateFinanceDropdowns === 'function') window.populateFinanceDropdowns();
    });

   if (window.currentUserRole === 'admin' || window.myPermissions?.canViewAnalytics) {
        const now = new Date();
        const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const activityQuery = query(
            collection(db, 'agent_activity'), 
            where('date', '>=', currentMonthPrefix), 
            where('date', '<=', currentMonthPrefix + '\uf8ff'),
            orderBy('date', 'desc'),
            limit(50) // هذه الكلمة ستمنع سحب أكثر من 50 حركة وتوفر استهلاكك
        );

        onSnapshot(activityQuery, (snap) => {
            const nextStore = Array.isArray(window.agentActivityStore) ? [...window.agentActivityStore] : [];
            snap.docChanges().forEach((change) => {
                const item = { id: change.doc.id, ...change.doc.data() };
                const index = nextStore.findIndex(entry => entry.id === item.id);

                if (change.type === 'removed') {
                    if (index !== -1) nextStore.splice(index, 1);
                    return;
                }

                if (index !== -1) {
                    nextStore[index] = item;
                } else {
                    nextStore.push(item);
                }
            });

            window.agentActivityStore = nextStore;
            if(window.myPermissions?.canViewAnalytics && !document.getElementById('tabAnalytics')?.classList.contains('hidden')) {
                if(typeof window.renderAnalyticsTab === 'function') window.renderAnalyticsTab();
            }
        });
    }

   try { await window.loadPropertiesFromCacheOrFirestore(); } catch (e) { console.error('Properties load failed; attaching remaining listeners anyway', e); }

   // كتابة كاش الجلسة وإشعار تاب البروكر بتتجمّع: كانت بتتكتب بالكامل مع كل إشعار
   // حتى لو الإشعارات جاية ورا بعضها (نسخ JSON كبيرة متكررة بتبطئ الأجهزة الضعيفة).
   let __propsSideFxTimer = null;
   const schedulePropsSideEffects = () => {
       if (__propsSideFxTimer) return;
       __propsSideFxTimer = setTimeout(() => {
           __propsSideFxTimer = null;
           try { writeStorageCache(PROPERTIES_CACHE_KEY, { data: window.dataStore, timestamp: Date.now() }); } catch (e) {}
           try {
               const syncChannel = new BroadcastChannel('aqari_demo1e387::aqari_sync_channel');
               syncChannel.postMessage({ type: 'UPDATE_BROKER', payload: window.dataStore });
           } catch (e) {}
       }, 1500);
   };

   // 💡 دمج السرعة القصوى (Delta Updates) مع التحديث اللحظي للبروكر (BroadcastChannel)
   const propertiesQuery = query(collection(db, 'properties'), where('status', 'in', ['متاح', 'معلق', 'تم الحجز']));
   onSnapshot(propertiesQuery, (snap) => { 
       let needsRender = false;
       const removedIds = [];
       
       snap.docChanges().forEach((change) => {
           const propData = { id: change.doc.id, ...change.doc.data() };
           const index = (window.dataStore || []).findIndex(p => p.id === propData.id);

           if (change.type === 'added' || change.type === 'modified') {
               if (index !== -1) {
                   window.dataStore[index] = propData;
               } else {
                   window.dataStore.unshift(propData);
               }
               needsRender = true;
           } else if (change.type === 'removed') {
               if (index !== -1 && window.dataStore[index].status !== 'تم البيع') {
                   // الوحدة خرجت من الاستعلام: يا اتباعت يا اتمسحت. نقرأ الملف ده وحده من السيرفر
                   // (قراءة واحدة) عشان لو اتباعت تتحول لـ "تم البيع" بدل ما تختفي من الشاشة لحد ما الكاش يتجدد.
                   removedIds.push(propData.id);
               }
           }
       });

       if (removedIds.length) {
           Promise.all(removedIds.map(async (rid) => {
               let fresh = null;
               try {
                   const rs = await getDocFromServer(doc(db, 'properties', rid));
                   if (rs.exists()) fresh = { id: rid, ...rs.data() };
               } catch (e) { fresh = null; }
               const ix = (window.dataStore || []).findIndex(p => p.id === rid);
               if (ix === -1) return false;
               if (fresh && fresh.status === 'تم البيع' && !fresh.isDeleted) {
                   window.dataStore[ix] = fresh;
                   try {
                       if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
                       window.soldAndBookedCache.set(rid, fresh);
                       localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
                   } catch (e) {}
               } else {
                   window.dataStore.splice(ix, 1);
               }
               return true;
           })).then((r) => {
               if (r.some(Boolean)) {
                   if (typeof window.renderTable === 'function') window.renderTable();
                   schedulePropsSideEffects();
               }
           }).catch(() => {});
       }

       if (needsRender) {
           if(typeof window.renderTable === 'function') window.renderTable();
           schedulePropsSideEffects();
       }
   });

    if (window.currentUserRole === 'admin' || window.myPermissions?.canViewResale) {
        onSnapshot(collection(db, 'resale'), (snap) => { 
            window.resaleStore = snap.docs.map(d => ({id: d.id, ...d.data()})); 
            if(typeof window.renderResale === 'function') window.renderResale(); 
        });
    } else {
        window.resaleStore = [];
    }
    
    if (window.currentUserRole === 'admin' || window.myPermissions?.canManageTeams || window.myPermissions?.canManageUsers || window.myPermissions?.isTeamLeader) {
        onSnapshot(collection(db, 'teams'), (snap) => {
            window.teamsStore = snap.docs.map(d => ({id: d.id, ...d.data()}));
            let myT = window.teamsStore.find(t => t.id === window.currentUserTeamId);
            window.currentUserTeamName = myT ? myT.name : ''; 
            
            if(window.myPermissions?.canManageTeams || window.myPermissions?.canManageUsers || window.myPermissions?.isTeamLeader) {
                if(typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList();
                if(typeof window.renderTeamsManagementList === 'function') window.renderTeamsManagementList();
            }
        });
    } else {
        window.teamsStore = [];
    }

    /* 🚀 استقبال أمر التحديث الإجباري للموظفين — بشرط واحد: lastUpdate نفسه يتغيّر.
       قبل كده كان أي تغيير في settings/globalUpdate (وده مستند النبضة اللي بيتكتب مع كل
       حفظ من أي جهاز على أي نسخة) بيمسح sessionStorage ويعمل reload للصفحة. النتيجة كانت
       إن كل مستخدم مفتوح عنده الصفحة بتعيد التحميل مع كل حفظ لأي حد، والكاش بيتمسح كل مرة.
       lastUpdate بيتكتب من زرار «تحديث إجباري» بس (features.js: triggerGlobalUpdate). */
    let initialUpdateLoad = true;
    let lastForceSeen = null;
    const forceStampOf = (data) => {
        const v = data && data.lastUpdate;
        if (!v) return null;
        try { if (typeof v.toMillis === 'function') return String(v.toMillis()); } catch (e) {}
        if (typeof v === 'object' && v.seconds != null) return String(v.seconds) + ':' + String(v.nanoseconds || 0);
        return String(v);
    };
    onSnapshot(doc(db, 'settings', 'globalUpdate'), (snap) => {
        const data = snap.exists() ? (snap.data() || {}) : {};
        const stamp = forceStampOf(data);
        if (initialUpdateLoad) { initialUpdateLoad = false; lastForceSeen = stamp; return; }
        if (!stamp || stamp === lastForceSeen) return; // نبضة/دلتا عادية: من غير reload ومن غير مسح كاش
        lastForceSeen = stamp;
        try { localStorage.setItem('aqari_demo1e387::aqari_resume_view', String(window.currentViewId || window.currentTab || '')); } catch (e) {}
        if(window.showToast) window.showToast("🚀 يتم الآن تحديث النظام للإصدار الأحدث برمجياً...", "success");
        setTimeout(() => { window.location.reload(); }, 1200);
    });

// 🔔 نظام الإشعارات الذكي (بتحليل الكلمات وتلوينها مع حجب الإداريات عن السيلز)

    /* إصلاح وصول حالة الوحدة للأجهزة التانية بعد البيع:
       البيع بيتكتب داخل transaction، فالـ wrapper بيبعت reload_col بس، وكاش المباع بيتجاهل الـ reload_col،
       فالقايمة كانت تفضل قديمة لحد 6 ساعات.
       المسار الرخيص: إشعار البيعة فيه كود الوحدة، فبندور عليها في الذاكرة ونقرا المستند ده وحده من السيرفر (قراءة واحدة).
       المسار الاحتياطي (القايمة كلها) مش بيشتغل غير لو الكود مش موجود عندنا. */
    let __soldSrvBusy = false, __soldSrvAt = 0;

    window.__unitCodeFromMsg = (m) => {
        const t = String(m || '');
        const i = t.indexOf('الوحدة');
        if (i === -1) return '';
        let rest = t.slice(i + 6).trim();
        ['(العميل', ' كـ', '،', ' - '].forEach(sep => {
            const j = rest.indexOf(sep);
            if (j > 0) rest = rest.slice(0, j);
        });
        return rest.trim().replace(/["'.،:]+$/g, '').trim();
    };

    const __soldCacheSave = () => {
        try {
            localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_v5', JSON.stringify(Array.from(window.soldAndBookedCache.values())));
            localStorage.setItem('aqari_demo1e387::aqari_sold_booked_cache_ts_v5', String(Date.now()));
        } catch (e) {}
    };

    const __findUnitIdByCode = (code) => {
        const c = String(code || '').trim();
        if (!c) return '';
        const ds = Array.isArray(window.dataStore) ? window.dataStore : [];
        const hit = ds.find(p => p && String(p.code || '').trim() === c);
        if (hit && hit.id) return hit.id;
        if (window.soldAndBookedCache instanceof Map) {
            let found = '';
            window.soldAndBookedCache.forEach((v, id) => { if (!found && v && String(v.code || '').trim() === c) found = id; });
            if (found) return found;
        }
        return '';
    };

    /* قراءة الوحدة اللي في الإشعار بس: قراءة واحدة، وصفر قراءات للقايمة كلها */
    window.__refreshSoldFromCode = async (code) => {
        const id = __findUnitIdByCode(code);
        if (!id) return false;
        try {
            const snap = await getDocFromServer(doc(db, 'properties', id));
            const data = snap.exists() ? (snap.data() || {}) : {};
            if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
            let touched = false;
            if (snap.exists() && (data.status === 'تم البيع' || data.status === 'تم الحجز')) {
                window.soldAndBookedCache.set(id, { id, ...data });
                touched = true;
            } else if (window.soldAndBookedCache.has(id)) {
                window.soldAndBookedCache.delete(id);
                touched = true;
            }
            if (Array.isArray(window.dataStore) && snap.exists()) {
                const ix = window.dataStore.findIndex(p => p && p.id === id);
                if (ix !== -1) window.dataStore[ix] = { ...window.dataStore[ix], ...data };
            }
            __soldCacheSave();
            if (touched) {
                if (typeof window.renderTable === 'function') window.renderTable();
                if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
                if (typeof window.updateReportData === 'function') window.updateReportData();
            }
            return true;
        } catch (e) {
            console.warn('Sold refresh by code failed:', e);
            return false;
        }
    };

    /* المسار الاحتياطي: القايمة كاملة من السيرفر (قراءة لكل وحدة مباعة/محجوزة، بيتنادى بس لو الكود مش معروف) */
    window.__refreshSoldCacheFromServer = async () => {
        if (__soldSrvBusy || (Date.now() - __soldSrvAt) < 30000) return false;
        __soldSrvBusy = true;
        try {
            const snap = await getDocsFromServer(query(collection(db, 'properties'), where('status', 'in', ['تم البيع', 'تم الحجز'])));
            const rows = [];
            snap.forEach(d => {
                const data = d.data() || {};
                if (data.status === 'محذوف' || data.isDeleted) return;
                if (data.status !== 'تم البيع' && data.status !== 'تم الحجز') return;
                rows.push({ id: d.id, ...data });
            });
            if (!(window.soldAndBookedCache instanceof Map)) window.soldAndBookedCache = new Map();
            window.soldAndBookedCache.clear();
            rows.forEach(r => window.soldAndBookedCache.set(r.id, r));
            __soldCacheSave();
            if (Array.isArray(window.dataStore)) {
                const byId = new Map();
                window.dataStore.forEach(p => { if (p && p.id) byId.set(p.id, p); });
                rows.forEach(r => byId.set(r.id, { ...(byId.get(r.id) || {}), ...r }));
                window.dataStore = Array.from(byId.values());
            }
            if (typeof window.renderTable === 'function') window.renderTable();
            if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse();
            if (typeof window.updateReportData === 'function') window.updateReportData();
            __soldSrvAt = Date.now();
            return true;
        } catch (e) {
            console.warn('Sold cache server refresh failed:', e);
            return false;
        } finally {
            __soldSrvBusy = false;
        }
    };

    onSnapshot(query(collection(db, 'notifications'), orderBy('time', 'desc'), limit(20)), async (snap) => {
        /* إشعار بيعة/حجز/إلغاء = القايمة المحفوظة بقت غير مضمونة: نصلّح الوحدة اللي في الإشعار من السيرفر. */
        try {
            const __dealKeys = [];
            snap.forEach(d => {
                const m = String(((d.data() || {}).message) || '');
                if (m && (m.indexOf('بيع') !== -1 || m.indexOf('حجز') !== -1 || m.indexOf('إلغاء') !== -1)) __dealKeys.push(d.id + '::' + m);
            });
            const __prevDeal = window.__dealNotifSeen || null;
            window.__dealNotifSeen = __dealKeys;
            const __newDeals = __prevDeal ? __dealKeys.filter(k => __prevDeal.indexOf(k) === -1) : [];
            if (__newDeals.length) {
                const __lastDeal = __newDeals[__newDeals.length - 1];
                const __code = window.__unitCodeFromMsg(__lastDeal.slice(__lastDeal.indexOf('::') + 2));
                const __done = __code ? await window.__refreshSoldFromCode(__code) : false;
                if (!__done) await window.__refreshSoldCacheFromServer();
            }
        } catch (e) {}
        const list = document.getElementById('notifList'); 
        if(list) list.innerHTML = '';
        window.__notifRaw = [];
        let htmlBuffer = '';
        
        let newNotifsCount = 0;

        // نعد فقط الإشعارات المضافة فعلاً في هذه اللقطة (وليس كل المستندات المعروضة) حتى لا يضخم العداد مع أي تغيير
        const addedIds = new Set();
        if (!window.firstLoad) {
            snap.docChanges().forEach(ch => { if (ch.type === 'added') addedIds.add(ch.doc.id); });
        }

        snap.forEach(dDoc => {
            let msg = dDoc.data().message || '';
            
            // 🎯 فلترة الإشعارات الموجهة (العامة، أو للمدير فقط، أو لموظف محدد)
            let target = dDoc.data().target || 'all';
            let myId = auth.currentUser ? auth.currentUser.uid : null;
            let myName = window.currentAgentName;
            
            if (target !== 'all') {
                if (target === 'admin' && window.currentUserRole !== 'admin') return; // لا تظهر إلا للمدير
                if (target !== 'admin' && target !== myId && target !== myName) return; // لا تظهر إلا للموظف المقصود
            }
            
            // حجب الإعدادات الإدارية الصامتة عن السيلز (حتى لو كانت مرسلة للكل)
            const adminKeywords = ['لوجو', 'تارجت الشركة', 'صلاحيات'];
            if (window.currentUserRole !== 'admin' && target === 'all') {
                const isAdminMsg = adminKeywords.some(kw => msg.includes(kw));
                if (isAdminMsg) return;
            }

            if (addedIds.has(dDoc.id)) newNotifsCount++;

            // تعقيم نص الإشعار قبل حقنه في HTML حتى لا ينكسر العرض أو يُزرع كود من نص الإشعار
            const safeMsg = window.escapeHtml ? window.escapeHtml(msg) : String(msg).replace(/</g, '&lt;');

            let icon = '📌';
            // ألوان صريحة تدعم الدارك واللايت مود مع مساحات مقروءة
            let bgCls = 'bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-700/50';
            let textCls = 'text-slate-700 dark:text-slate-300';
            let borderCls = 'border-l-4 border-slate-400';
            
            if(msg.includes('حذف') || msg.includes('إلغاء') || msg.includes('طرد')) { 
                icon = '🗑️'; bgCls = 'bg-rose-50 dark:bg-rose-900/10 hover:bg-rose-100 dark:hover:bg-rose-900/20'; textCls = 'text-rose-700 dark:text-rose-400'; borderCls = 'border-l-4 border-rose-500';
            }
            else if(msg.includes('بيع') || msg.includes('قسط') || msg.includes('خزينة') || msg.includes('عمولة')) { 
                icon = '💰'; bgCls = 'bg-emerald-50 dark:bg-emerald-900/10 hover:bg-emerald-100 dark:hover:bg-emerald-900/20'; textCls = 'text-emerald-700 dark:text-emerald-400'; borderCls = 'border-l-4 border-emerald-500';
            }
            else if(msg.includes('تعديل') || msg.includes('تحديث') || msg.includes('تيم')) { 
                icon = '✏️'; bgCls = 'bg-amber-50 dark:bg-amber-900/10 hover:bg-amber-100 dark:hover:bg-amber-900/20'; textCls = 'text-amber-700 dark:text-amber-400'; borderCls = 'border-l-4 border-amber-500';
            }
            else if(msg.includes('إضافة') || msg.includes('جديد')) { 
                icon = '✨'; bgCls = 'bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20'; textCls = 'text-blue-700 dark:text-blue-400'; borderCls = 'border-l-4 border-blue-500';
            }

            let timeStr = dDoc.data().time ? new Date(dDoc.data().time.toDate()).toLocaleTimeString('ar-EG', {hour: '2-digit', minute:'2-digit'}) : 'الآن';
            try { window.__notifRaw.push({ id: dDoc.id, msg: msg, timeStr: timeStr, ms: dDoc.data().time ? dDoc.data().time.toDate().getTime() : Date.now() }); } catch (_) {}

           // التصميم الجديد: نصوص لليمين، تباين واضح، فواصل نظيفة
           htmlBuffer += `
            <div class="${bgCls} ${borderCls} p-3 transition-colors duration-200 border-b border-slate-100 dark:border-slate-700/50 flex flex-col gap-2 w-full">
                <div class="flex items-start justify-start gap-3 w-full">
                    <span class="text-base leading-none shrink-0 mt-0.5">${icon}</span>
                    <span class="text-[11px] font-black ${textCls} leading-relaxed text-right flex-1">${safeMsg}</span>
                </div>
                <div class="w-full text-left">
                    <span class="text-[9px] text-slate-400 dark:text-slate-500 eng-num font-bold">${timeStr}</span>
                </div>
            </div>`;
        });

        if (!window.firstLoad && newNotifsCount > 0) { 
            window.unreadCount = (window.unreadCount || 0) + newNotifsCount; 
            const badge = document.getElementById('notifBadge');
            if(badge) {
                badge.innerText = window.unreadCount; 
                badge.classList.remove('hidden'); 
            }
            if(window.notifSound) window.notifSound.play().catch(()=>{}); 
        }

        if(list) list.innerHTML = htmlBuffer || '<div class="p-4 text-center text-slate-400 text-xs font-bold italic">لا توجد إشعارات حالياً</div>';
        /* التحليل بيتنادى هنا مباشرة بعد الكتابة — بدل ما MutationObserver يراقب القايمة
           ويتحفّز على كل إعادة كتابة. */
        try { if (typeof window.__aqariParseNotifList === 'function') window.__aqariParseNotifList(); } catch (_) {}
        window.firstLoad = false;
    });
    
    if (rtdb) onValue(ref(rtdb, 'status'), (snap) => { 
        window.onlineUsers = snap.val() || {}; 
        if((window.myPermissions?.canManageTeams || window.myPermissions?.canManageUsers || window.myPermissions?.isTeamLeader) && typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList(); 
    });
    
    if (window.currentUserRole === 'admin' || window.myPermissions?.canManageTeams || window.myPermissions?.canManageUsers || window.myPermissions?.isTeamLeader || window.myPermissions?.canManageSupport) {
        onSnapshot(collection(db, 'users'), (snap) => { 
            const __allUsersRaw = snap.docs.map(d => ({id: d.id, ...d.data()}));
            window.allUsersDataFull = __allUsersRaw;
            window.allUsersData = window.onlyPeople(__allUsersRaw);
            
            // 🎯 تحديث قائمة أسماء الموظفين للبحث السريع (Autocomplete)
            const dataList = document.getElementById('employeesDataList');
            if (dataList) {
                dataList.innerHTML = window.allUsersData.filter(u => u.name).map(u => `<option value="${String(u.name).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')}"></option>`).join('');
            }

            // 💡 تحديث الصلاحيات فقط إذا تغيرت رتبة المستخدم الحالي فعلياً لمنع إعادة رسم الجداول بدون داعي
            const _meUser = auth?.currentUser; const _meEmail = String(_meUser?.email || '').toLowerCase();
            const myUserDoc = (window.allUsersDataFull || window.allUsersData).find(u => (_meUser && u.id === _meUser.uid) || (_meEmail && String(u.email || '').toLowerCase() === _meEmail));
            if(myUserDoc) {
                const detectedRole = (String(myUserDoc.email || '').toLowerCase() === "ym27891@gmail.com" || String(myUserDoc.role || '').toLowerCase() === 'admin') ? 'admin' : (myUserDoc.role || 'sales');
                if (detectedRole !== window.currentUserRole) {
                    window.currentUserRole = detectedRole;
                    if(typeof window.applyPermissionsToUI === 'function') window.applyPermissionsToUI(); 
                }
            }

            // 🔔 تحديث عداد طلبات الانضمام المعلقة على زرار الفرق في الهيدر وتنبيه المدير
            const pendingCount = window.allUsersData.filter(u => u.role === 'pending').length;
            const pendingBadge = document.getElementById('pendingUsersHeaderBadge');
            if (pendingBadge) {
                if (pendingCount > 0 && (window.currentUserRole === 'admin' || window.myPermissions?.canManageUsers)) {
                    pendingBadge.innerText = pendingCount;
                    pendingBadge.classList.remove('hidden');
                    if (window._lastPendingUsersCount !== undefined && pendingCount > window._lastPendingUsersCount) {
                        if (typeof window.showToast === 'function') window.showToast(`⏳ يوجد (${pendingCount}) طلب انضمام جديد بانتظار موافقتك في قسم الفرق!`, 'info');
                        if (window.notifSound) window.notifSound.play().catch(()=>{});
                    }
                } else {
                    pendingBadge.classList.add('hidden');
                }
                window._lastPendingUsersCount = pendingCount;
            }

            if(window.myPermissions?.canManageTeams || window.myPermissions?.canManageUsers || window.myPermissions?.isTeamLeader || window.currentUserRole === 'admin') {
                if(typeof window.renderTeamsManagementList === 'function') window.renderTeamsManagementList();
                if(typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList(document.getElementById('empSearchBoxFullScreen')?.value || ''); 
                if(typeof window.renderTeamMembersList === 'function') window.renderTeamMembersList(); 
            }

            // 💬 تحديث شات الدعم الفني والبادج الأحمر من نفس المستمع بدون أي قراءات إضافية
            if(typeof window.updateAdminSupportBadge === 'function') window.updateAdminSupportBadge();
            const supportModal = document.getElementById('adminSupportModal');
            if(supportModal && window.getComputedStyle(supportModal).display !== 'none') {
                if(typeof window.renderAdminSupportUsers === 'function') window.renderAdminSupportUsers();
            }
        });
    } else {
        window.allUsersData = [];
    }
}

document.addEventListener('DOMContentLoaded', () => {
    const salesInput = document.getElementById('salesName');
    if(salesInput) {
        salesInput.addEventListener('input', () => {
            let names = salesInput.value.split(/[\s]*[\+\/،,][\s]*|[\s]+و[\s]+/).map(n => n.trim()).filter(n => n.length > 0);
            const wrapper = document.getElementById('sharedPercentageWrapper');
            if(wrapper) {
                wrapper.style.display = (names.length === 2) ? 'block' : 'none';
            }
        });
    }

    /* كل حرف كان بيعمل رسمة كاملة لقايمة الموظفين. نفس فكرة renderTableSearchDebounced:
       تأخير 300 مللي ثانية، فالاسم المكتوب بيكلّف رسمة واحدة بدل رسمة لكل حرف.
       ملاحظة: الصندوق اللي في النسخة الحالية اسمه empSearchBoxFullScreen ومكانش عليه أي مستمع،
       فبنوصّل نفس البحث المؤجل عليه كمان بدل ما يفضل ميت. */
    const __empSearchFull = document.getElementById('empSearchBoxFullScreen');
    if (__empSearchFull && !__empSearchFull.dataset.aqDebounced) {
        __empSearchFull.dataset.aqDebounced = '1';
        let __empFullTimer = null;
        __empSearchFull.addEventListener('input', (e) => {
            const __v = e.target.value;
            if (__empFullTimer) clearTimeout(__empFullTimer);
            __empFullTimer = setTimeout(() => {
                __empFullTimer = null;
                if (typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList(__v);
                /* نفس الصندوق بيفلتر قايمة الفرق اللي فوق كمان */
                if (typeof window.renderTeamsManagementList === 'function') window.renderTeamsManagementList();
            }, 300);
        });
    }
    const empSearchBox = document.getElementById('empSearchBox');
    if (empSearchBox) {
        let __empSearchTimer = null;
        empSearchBox.addEventListener('input', (e) => {
            const __empSearchVal = e.target.value;
            if (__empSearchTimer) clearTimeout(__empSearchTimer);
            __empSearchTimer = setTimeout(() => {
                __empSearchTimer = null;
                if(typeof window.renderUnifiedUserList === 'function') window.renderUnifiedUserList(__empSearchVal);
            }, 300);
        });
    }
});

// 1. تسجيل الدخول العادي (الإيميل)
window.handleLoginSubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('loginEmail').value.trim();
    const pass = document.getElementById('loginPass').value;
    
    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        await signInWithEmailAndPassword(auth, email, pass);
    } catch (error) {
        if(typeof window.hideLoader === 'function') window.hideLoader();
        if (error.code === 'auth/invalid-credential' || error.code === 'auth/wrong-password' || error.code === 'auth/user-not-found') {
            if(typeof window.showToast === 'function') window.showToast("خطأ في الإيميل أو الباسورد، راجع بياناتك.", "error");
            else alert("خطأ في الإيميل أو الباسورد.");
        } else {
            alert("حدث خطأ أثناء العملية: " + error.message);
        }
    }
};

// 1.5 استعادة كلمة المرور (إرسال رابط الاستعادة على الإيميل)
window.handleResetSubmit = async (e) => {
    e.preventDefault();
    const email = document.getElementById('resetEmail').value.trim();
    if (!email) return;

    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        await sendPasswordResetEmail(auth, email);
        if(typeof window.hideLoader === 'function') window.hideLoader();
        if(typeof window.showToast === 'function') {
            window.showToast("📧 تم إرسال رابط استعادة كلمة المرور لبريدك. راجع البريد الوارد (أو الرسائل المزعجة).", "success");
        } else {
            alert("تم إرسال رابط استعادة كلمة المرور إلى بريدك الإلكتروني.");
        }
        if(typeof window.switchAuthView === 'function') window.switchAuthView('form-login-email');
        const authTabs = document.getElementById('authTabs');
        if(authTabs) authTabs.style.display = 'flex';
        e.target.reset();
    } catch (error) {
        console.error("Reset Password Error:", error);
        if(typeof window.hideLoader === 'function') window.hideLoader();
        if (error.code === 'auth/user-not-found' || error.code === 'auth/invalid-email') {
            if(typeof window.showToast === 'function') window.showToast("⚠️ هذا البريد غير مسجل لدينا، تأكد من كتابته بشكل صحيح.", "error");
            else alert("هذا البريد غير مسجل لدينا.");
        } else if (error.code === 'auth/too-many-requests') {
            if(typeof window.showToast === 'function') window.showToast("⚠️ محاولات كثيرة، انتظر قليلاً ثم حاول مجدداً.", "error");
            else alert("محاولات كثيرة، حاول لاحقاً.");
        } else {
            if(typeof window.showToast === 'function') window.showToast("حدث خطأ أثناء الإرسال: " + error.message, "error");
            else alert("حدث خطأ أثناء الإرسال: " + error.message);
        }
    }
};

// 2. إعداد ري كابتشا (للموبايل)
window.setupRecaptcha = () => {
    if (!window.recaptchaVerifier) {
        window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
            'size': 'invisible'
        });
    }
};

// 3. إرسال كود الموبايل (OTP SMS)
window.handlePhoneLogin = async (e) => {
    e.preventDefault();
    const phone = document.getElementById('loginPhone').value.trim();
    const formattedPhone = "+2" + phone;
    
    window.setupRecaptcha();
    const appVerifier = window.recaptchaVerifier;
    
    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        window.confirmationResult = await signInWithPhoneNumber(auth, formattedPhone, appVerifier);
        if(typeof window.switchAuthView === 'function') window.switchAuthView('form-otp'); 
        const authTabs = document.getElementById('authTabs');
        if(authTabs) authTabs.style.display = 'none'; 
        if(typeof window.hideLoader === 'function') window.hideLoader();
    } catch (error) {
        console.error(error);
        if(typeof window.hideLoader === 'function') window.hideLoader();
        if(typeof window.showToast === 'function') window.showToast("حدث خطأ! تأكد من الرقم وتفعيل الخدمة في Firebase.", "error");
        else alert("حدث خطأ! تأكد من كتابة الرقم بشكل صحيح.");
    }
};

// 4. تأكيد كود الموبايل
window.handleOtpSubmit = async (e) => {
    e.preventDefault();
    const code = document.getElementById('otpCode').value.trim();
    if(typeof window.showLoader === 'function') window.showLoader();
    try {
        await window.confirmationResult.confirm(code);
    } catch (error) {
        if(typeof window.hideLoader === 'function') window.hideLoader();
        if(typeof window.showToast === 'function') window.showToast("الكود غير صحيح، يرجى المحاولة مرة أخرى.", "error");
        else alert("الكود غير صحيح.");
    }
};

// 5. إنشاء حساب جديد (طلب انضمام)
window.handleRegisterSubmit = async (e) => {
    e.preventDefault();
    
    const submitBtn = e.target.querySelector('button[type="submit"]');
    if (window.isRegisteringProcess || (submitBtn && submitBtn.disabled)) return;

    const name = document.getElementById('regName').value.trim();
    const phone = document.getElementById('regPhone').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const pass = document.getElementById('regPass').value;
    
    if(typeof window.showLoader === 'function') window.showLoader();
    window.isRegisteringProcess = true; 
    if(submitBtn) submitBtn.disabled = true;

    try {
        const userCredential = await createUserWithEmailAndPassword(auth, email, pass);
        const user = userCredential.user;

        // 💡 الحل الجذري: إجبار فايربيز على تحديث التوكن والاعتراف بالمستخدم قبل الكتابة في الداتابيز لتجنب الرفض
        await user.getIdToken(true);

        await setDoc(doc(db, 'users', user.uid), { 
            name: name,
            phone: phone,
            email: email, 
            role: 'pending', 
            teamId: '', 
            whatsapp: phone.startsWith('0') ? '2' + phone : phone, 
            target: 0, 
            records: [],
            createdAt: new Date().toISOString()
        }, { merge: true });

        await signOut(auth);

        if(typeof window.showToast === 'function') {
            window.showToast("🎉 تم إرسال طلب انضمامك للإدارة بنجاح!", "success");
        } else {
            alert("تم إرسال طلب الانضمام بنجاح!");
        }
        
        if(typeof window.switchAuthView === 'function') window.switchAuthView('form-login-email');
        const authTabs = document.getElementById('authTabs');
        if(authTabs) authTabs.style.display = 'flex';
        e.target.reset();

    } catch (error) {
        console.error("Registration Error:", error);
        try { await signOut(auth); } catch(e){}

        if (error.code === 'auth/email-already-in-use') {
            if(typeof window.showToast === 'function') window.showToast("⚠️ الإيميل مسجل مسبقاً، يرجى تسجيل الدخول لمتابعة حالة الطلب.", "error");
            if(typeof window.switchAuthView === 'function') window.switchAuthView('form-login-email');
            const authTabs = document.getElementById('authTabs');
            if(authTabs) authTabs.style.display = 'flex';
        } else if (error.code === 'auth/weak-password') {
            if(typeof window.showToast === 'function') window.showToast("⚠️ الباسورد ضعيف جداً، خليه 6 أرقام أو حروف.", "error");
        } else {
            if(typeof window.showToast === 'function') window.showToast("حدث خطأ: " + error.message, "error");
            else alert("حدث خطأ: " + error.message);
        }
    } finally {
        window.isRegisteringProcess = false; 
        if(submitBtn) submitBtn.disabled = false;
        if(typeof window.hideLoader === 'function') window.hideLoader();
    }
};

window.logout = () => signOut(auth).then(() => { window.isListenersAttached = false; location.reload(); });


/* ---- demo only: one-click sign-in (the demo copy has no signup and no real users) ----
   Fills the demo accounts and adds three buttons under the login form. Nothing else changes. */
(function () {
    var PASS = 'AqariDemo2026';
    var ROLES = [['demo@aqari.app', 'ادخل كمدير'], ['hazem.demo@aqari.app', 'ادخل كمحاسب'], ['ahmed.demo@aqari.app', 'ادخل كمبيعات']];
    function setv(el, v) { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); }
    function prefill() {
        var e = document.getElementById('loginEmail'), p = document.getElementById('loginPass');
        if (!e || !p || document.getElementById('demoEnterRow')) return;
        var sub = e.form && e.form.querySelector('button[type=submit]');
        if (!sub) return;
        setv(e, ROLES[0][0]); setv(p, PASS);
        var row = document.createElement('div'); row.id = 'demoEnterRow';
        row.style.cssText = 'display:flex;gap:6px;margin-bottom:8px;direction:rtl';
        ROLES.forEach(function (r, i) {
            var b = document.createElement('button'); b.type = 'button'; b.id = 'demoRoleBtn' + i; b.textContent = r[1];
            b.title = 'يملا بيانات الحساب التجريبي ويدخل مباشرة';
            b.style.cssText = 'flex:1;padding:9px 6px;border-radius:10px;font-weight:700;font-size:12px;cursor:pointer;border:1px solid #4f6f8f;' + (i === 0 ? 'background:#4f6f8f;color:#fff' : 'background:#f1efe9;color:#3b3a36');
            b.onclick = function () { setv(e, r[0]); setv(p, PASS); sub.click(); };
            row.appendChild(b);
        });
        sub.parentNode.insertBefore(row, sub);
    }
    new MutationObserver(prefill).observe(document.documentElement, { childList: true, subtree: true });
    prefill();
})();

