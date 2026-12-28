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
            /* same rule as the firestore return: a session cache is not the server's word, so it does not
               clear the bar or reset the ladder - the connection is still unproven. */
            return { source: 'cache', count: window.dataStore.length, fromCache: true };
        }
    }

    try {
        const q = query(collection(db, 'properties'), where('status', 'in', ['متاح', 'معلق', 'تم الحجز']));
        /* 2026-12-16: this read had no timeout. On a slow backend it never settles, the boot path sits on
           it, and everything after it in initAppListeners - the properties listener and three more - never
           attaches. The shell is already on screen by then, so the user sees a live app with an empty
           table that never fills: a hang, from his chair. Fifteen seconds, then it throws, the caller's
           catch continues, and the listeners attach. Nothing is assigned to dataStore and nothing is
           written to the session cache when this throws. */
        /* 2026-12-19: رقم الجيل وقت بداية القراءة — بنقارن بيه لما القراءة ترجع. */
        const __gen0 = window.__propsStoreGen || 0;
        const snap = await withTimeout(getDocs(q), Number(window.__AQARI_READ_TIMEOUT_MS) || 15000, 'properties');
        const availableProps = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        const soldProps = window.dataStore ? window.dataStore.filter(p => p.status === 'تم البيع') : [];
        const __fc = !!(snap && snap.metadata && snap.metadata.fromCache);
        /* 2026-12-16: an empty snapshot never replaces a list we already have. A slow channel returns a
           fromCache snapshot with no documents, and the unconditional assignment here replaced the units
           on screen with an empty list - counts still painted, table empty. Assign only when the read
           produced something, or when it came from the server and genuinely returned nothing. */
        /* 2026-12-19: القراءة بقت في الخلفية، فبين ما ترجع الليستنر ممكن يكون باع وحدة أو ضاف وحدة.
           الدمج بالـ id بدل الاستبدال: المبيعة بتكسب على نفس الـ id، ولو الليستنر اشتغل أثناء القراءة
           (الجيل اتغيّر) فاللي في الستور الحالي هو اللي يكسب، عشان مايتكتبش فوق تعديل أحدث. */
        /* 2026-12-19: رد الكاش ممنوع ياخد حاجة من الشاشة. ضم بس: اللي في الستور يكسب،
           وأي وحدة جاية من الكاش وليست موجودة بتتضاف. رد السيرفر هو الوحيد اللي ليه يقلّل القايمة. */
        if (__fc) {
            if (availableProps.length > 0) {
                const __byId = new Map();
                (Array.isArray(window.dataStore) ? window.dataStore : []).forEach((p) => { if (p && p.id) __byId.set(p.id, p); });
                availableProps.forEach((p) => { if (p && p.id && !__byId.has(p.id)) __byId.set(p.id, p); });
                window.dataStore = Array.from(__byId.values());
            }
        } else {
            const __byId = new Map();
            availableProps.forEach((p) => { if (p && p.id) __byId.set(p.id, p); });
            soldProps.forEach((p) => { if (p && p.id) __byId.set(p.id, p); });
            if ((window.__propsStoreGen || 0) !== __gen0 && Array.isArray(window.dataStore)) {
                window.dataStore.forEach((p) => { if (p && p.id) __byId.set(p.id, p); });
            }
            window.dataStore = Array.from(__byId.values());
        }
        window.__propsDataTs = Date.now();
        /* قراءة السيرفر دي هي اللي بتأكد الأرقام للهيدر — بس بشرط إنها فعلاً من السيرفر.
           لو النقل واقع، getDocs بترجع snapshot من الكاش (fromCache) غالباً فاضي، ولو علّمنا
           الفلاج هنا الهيدر يطبع صفر واثق ومسار «…» ثم «؟» في features.js مايشتغلش. */
        if (!__fc) window.__propsValidated = true;
        /* مينفعش نكتب نسخة جزئية في كاش الجلسة: قراءة رجعت من غير ولا وحدة متاحة/معلقة/محجوزة
           كانت هي اللي بتسمّم الكاش وتخلي الهيدر يفضل صفر على وحدات معروضة. */
        /* 2026-12-19: كاش الجلسة بيتكتب من رد السيرفر بس. رد الكاش مكان يكتبش نسخة ناقصة
           تفضل 15 دقيقة، ومكانش يمسح الكاش كمان. */
        if (!__fc && availableProps.length > 0) {
            writeStorageCache(PROPERTIES_CACHE_KEY, { data: window.dataStore, timestamp: Date.now() });
        } else if (!__fc && readStorageCache(PROPERTIES_CACHE_KEY)) {
            try { window.sessionStorage.removeItem(PROPERTIES_CACHE_KEY); } catch (e) {}
        }
        if (typeof window.renderTable === 'function') window.renderTable();
        if (typeof window.renderTabs === 'function') window.renderTabs();
        /* 2026-12-16 (review): a successful read here may come from the pulse's revalidation or from the
           force-sync button, not only from the retry. Clear the bar and reset the ladder on every success,
           so the next real failure starts again at the 15 s attempt instead of giving up immediately. */
        /* 2026-12-16 (review 2): clear ONLY when the answer came from the server. On a dead channel getDocs
           resolves out of the local cache in milliseconds, so an unconditional clear here would take the bar
           down and reset the ladder with the server never having answered - he would be on a stale list with
           nothing on screen saying so. A cache answer leaves the bar up, because that is what the bar is for. */
        if (!__fc && typeof window.__aqariSlowClear === 'function') window.__aqariSlowClear();
        return { source: 'firestore', count: window.dataStore.length, fromCache: __fc };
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
        window.loggedInUserDocId = user.uid;
        window.__aqariAuthReady = true;
        if (window.__aqariStep) window.__aqariStep('auth-state', 'signed-in');
        
        let userDoc;
        try {
            userDoc = await withTimeout(getDocFromServer(doc(db, 'users', user.uid)), 8000, 'users-doc');
        } catch (e) {
            console.warn('Server read of user doc failed, falling back to cache', e);
            userDoc = await getDoc(doc(db, 'users', user.uid));
        }
        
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
        /* النسخة التجريبية مالهاش Realtime Database (rtdb = null): ref(null) كان بيرمي
           "Cannot read properties of null (reading '_checkNotDeleted')" جوه مسار الدخول،
           والمسار كله كان بيتقفل ويسجل AUTH_HANDLER_FAILED في سجل الإقلاع. الحضور اللحظي
           مش موجود في الديمو أصلاً، فبنتخطاه بدل ما نقع. */
        if (rtdb) {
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
        } catch (rolesErr) {
            console.warn('Roles load failed; keeping current permissions', rolesErr);
            if (window.__aqariLog) window.__aqariLog('ROLES_LOAD_FAILED', { msg: String((rolesErr && rolesErr.message) || rolesErr), step: 'permissions' });
        }
        if(typeof window.applyPermissionsToUI === 'function') window.applyPermissionsToUI(); 
        _applyMapButtons(); // الصلاحيات اتحمّلت دلوقتي: نعيد قرار أزرار الخريطة بعد تحميل الرتب
        if (window.__aqariStep) window.__aqariStep('permissions', window.currentUserRole);
        /* لوحة تحكم الصيانة: للأدمن بس، ومدخلها بقى في كارت البروفايل (مش في هيدر الشاشات).
           بتفتح نفس اللوحة اللي كانت بتفتح من زرار سجل الأخطاء، وبتقف على تاب سجل الأخطاء. */
        try {
            /* FIX: support_screen.js مابيعملش export لـ showSupportScreen، بيعرّفها على window بس،
               فالشرط القديم (m.showSupportScreen) كان دايمًا false والزرار مكنش بيفتح أي حاجة
               من غير أي خطأ في الكونسول. بنستخدم اللي على window وبنفتح تاب سجل الأخطاء مباشرة. */
            window.openMaintPanel = function () {
                import('./support_screen.js?v=' + encodeURIComponent(window.__AQARI_BUILD || '1')).then(function (m) {
                    var fn = window.showSupportScreen || (m && m.showSupportScreen);
                    if (typeof fn !== 'function') {
                        if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_UNAVAILABLE', { msg: 'showSupportScreen مش موجودة', step: 'tech-errors' });
                        if (window.showToast) window.showToast('سجل الأخطاء مش متاح دلوقتي', 'error');
                        return;
                    }
                    Promise.resolve(fn(auth.currentUser, { admin: true })).then(function () {
                        var box = document.getElementById('supportScreen');
                        if (!box) { if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_NO_OVERLAY', { msg: 'الشاشة مافتتحتش', step: 'tech-errors' }); if (window.showToast) window.showToast('لوحة الصيانة مافتحتش', 'error'); return; }
                        /* بقت لوحة كاملة مش زرار سجل أخطاء: بتفتح على تاب المميزات زي ما هي، والتابات كلها جواه */
                    }).catch(function (e) {
                        if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_OPEN_FAILED', { msg: String((e && e.message) || e), step: 'tech-errors' });
                    });
                }).catch(function (e) {
                    if (window.__aqariLog) window.__aqariLog('TECH_ERRORS_IMPORT_FAILED', { msg: String((e && e.message) || e), step: 'tech-errors' });
                });
            };
            window.openTechErrors = window.openMaintPanel; /* اسم قديم، محتفظ به لأي كود لسه بينده عليه */
        } catch (e) {}

        if(typeof initAppListeners === 'function') void initAppListeners();
    } else {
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

    if (typeof window.renderTable === 'function') window.renderTable();
    if (typeof window.renderResale === 'function') window.renderResale();
    if (typeof window.updateTabReorderButtonVisibility === 'function') window.updateTabReorderButtonVisibility();
    if (window.myPermissions.canManageContracts && typeof window.renderContractsTab === 'function') window.renderContractsTab();
    if (window.myPermissions.canViewAnalytics && typeof window.renderAnalyticsTab === 'function') window.renderAnalyticsTab();
    if (window.myPermissions.canManageCustomers && typeof window.renderCustomersTab === 'function') window.renderCustomersTab();
};

/*__AQ_SLOWNET_START__*/
/* 2026-12-16: the visible half of the properties timeout.
   A bar that names the state instead of leaving a blank table, and a bounded ladder: two automatic
   retries (15 s, then 30 s), then nothing but the manual button. The retry re-runs the same function
   the boot path uses, so it re-does the read and the render - and because the listeners have already
   attached by the time this bar exists, it never needs to re-attach them. */
window.__aqariNetRetry = window.__aqariNetRetry || { tries: 0, timer: null, busy: false };

window.__aqariSlowBar = function (show, note) {
    /* 2026-12-19: الشريط اللي كان بيظهر تحت اتشال بطلب منه — النت عنده تمام ومش عايزه على الشاشة.
       المحاولات التلقائية واللوج زي ما هما؛ الدالة فاضية بس بتشيل أي عنصر قديم لو موجود،
       عشان نداءاتها في المسارين (الرد من الكاش والتايم أوت) تفضل شغالة من غير ما ترسم حاجة. */
    try {
        var el = document.getElementById('aqariSlowBar');
        if (el && el.parentNode) el.parentNode.removeChild(el);
    } catch (e) {}
};

/* 2026-12-16 (review): the bar and the ladder used to clear only when the RETRY itself succeeded.
   If the pulse's revalidation or the force-sync button brought the data back, the table filled and the
   bar stayed up saying "press retry", with tries still at its old value so the next failure gave up on
   the first attempt. Every successful properties load now clears both, from one place. */
window.__aqariSlowClear = function () {
    try {
        if (typeof window.__aqariSlowBar === 'function') window.__aqariSlowBar(false);
        var st = window.__aqariNetRetry;
        if (st) {
            st.tries = 0;
            if (st.timer) { try { clearTimeout(st.timer); } catch (e) {} st.timer = null; }
        }
    } catch (e) {}
};

window.__aqariRetryProperties = function (manual) {
    var st = window.__aqariNetRetry;
    if (st.busy) return;
    st.busy = true;
    try { if (window.__aqariLog) window.__aqariLog('SLOW_NET_RETRY', { msg: manual ? 'محاولة يدوية' : ('محاولة تلقائية ' + ((st.tries || 0) + 1)), step: 'properties' }); } catch (e) {}
    Promise.resolve(window.loadPropertiesFromCacheOrFirestore(true)).then(function (res) {
        /* 2026-12-16 (review 2): a fromCache answer resolves in milliseconds on a dead channel. It is not a
           recovery: it must not remove the bar, must not reset the ladder and must not log SLOW_NET_RECOVERED. */
        if (res && res.fromCache) return Promise.reject(Object.assign(new Error('cache-only answer'), { code: 'aqari/cacheonly' }));
        st.busy = false; st.tries = 0;
        if (st.timer) { try { clearTimeout(st.timer); } catch (e) {} st.timer = null; }
        window.__aqariSlowBar(false);
        /* 2026-12-16 (review): loadPropertiesFromCacheOrFirestore renders the table and the tabs, not the
           header. The pulse may already have given up by now, so a successful retry could hand back the
           rows and leave zero or stale numbers on top - the exact screenshot he sent at 13:52. */
        try { if (typeof window.updateDashboardPulse === 'function') window.updateDashboardPulse(); } catch (e) {}
        try { if (window.__aqariLog) window.__aqariLog('SLOW_NET_RECOVERED', { msg: 'القراءة نجحت والجدول اتملى', step: 'properties' }); } catch (e) {}
    }).catch(function (err) {
        st.busy = false;
        st.tries = (st.tries || 0) + 1;
        if (st.tries <= 2) {
            var delay = st.tries === 1 ? 15000 : 30000;
            window.__aqariSlowBar(true, 'الاتصال بالسيرفر بطيء — بنحاول تاني (' + st.tries + ')');
            st.timer = setTimeout(function () { window.__aqariRetryProperties(false); }, delay);
        } else {
            window.__aqariSlowBar(true, 'الاتصال بالسيرفر بطيء — اضغط إعادة المحاولة');
            try { if (window.__aqariLog) window.__aqariLog('SLOW_NET_GAVE_UP', { msg: 'وقفنا المحاولات التلقائية بعد ' + st.tries, step: 'properties' }); } catch (e) {}
        }
    });
};
/*__AQ_SLOWNET_END__*/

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

   /* 2026-12-19: قراءة الوحدات في الخدمة بقت في الخلفية — البلوك اللي تحت زي ما هو بالحرف،
      بس ملفوف في async من غير await، فالليستنر بيتربط على طول والقراءة بتخلص بعد كده. */
   (async () => {
   try {
       const __propsBootRes = await window.loadPropertiesFromCacheOrFirestore();
       /* 2026-12-16 (review 3): on a DEAD channel the boot read does not time out - getDocs answers out of
          the local cache in milliseconds, the app renders a stale list, and nothing on screen says so. That
          is the shape his console showed. A cache answer from the network read is named the same way a
          timeout is: bar up, ladder started, logged. A session-cache answer (source 'cache') is NOT: it is
          the healthy fast path and the network was never asked, so a bar there would cry wolf on every
          reload within the 15-minute window. */
       try {
           if (__propsBootRes && __propsBootRes.source === 'firestore' && __propsBootRes.fromCache) {
               if (window.__aqariLog) window.__aqariLog('PROPERTIES_CACHE_ANSWER', { msg: 'قراءة الوحدات رجعت من كاش الجهاز من غير رد من السيرفر — شريط بطء ومحاولات محدودة', step: 'properties' });
               if (window.__aqariSlowBar) window.__aqariSlowBar(true);
               if (window.__aqariRetryProperties) window.__aqariRetryProperties(false);
           }
       } catch (_) {}
   } catch (e) {
       console.error('Properties load failed; attaching remaining listeners anyway', e);
       /* the catch is what lets the listeners below attach; the bar is only the visible half */
       try {
           if (e && e.code === 'aqari/timeout') {
               if (window.__aqariLog) window.__aqariLog('PROPERTIES_READ_TIMEOUT', { msg: 'قراءة الوحدات خدت أكتر من ' + ((Number(window.__AQARI_READ_TIMEOUT_MS) || 15000) / 1000) + ' ثانية — شريط بطء ومحاولات محدودة', step: 'properties' });
               if (window.__aqariSlowBar) window.__aqariSlowBar(true);
               if (window.__aqariRetryProperties) window.__aqariRetryProperties(false);
           }
       } catch (_) {}
   }
   })();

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
       /* 2026-12-19: كل سنابشوت بيزوّد الجيل، فالقراءة اللي في الخلفية تعرف إن الستور اتغيّر تحتها. */
       window.__propsStoreGen = (window.__propsStoreGen || 0) + 1;
       /* 2026-12-16 (review 4): the recovery that matters most on his backend, which flaps rather than dies.
          When the channel comes back this listener delivers a SERVER snapshot: the table fills, and without
          this line the bar would stay up for another 15 or 30 seconds until the ladder's next attempt - or
          for good if the ladder had already given up - leaving a working table under a bar that says the
          connection is bad. Only a server snapshot clears: a cached one leaves the bar up, same rule as
          everywhere else in this build. */
       if (!(snap && snap.metadata && snap.metadata.fromCache) && typeof window.__aqariSlowClear === 'function') window.__aqariSlowClear();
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
                /* target على شكل perm:canManageHR = الإشعار بيظهر لصاحب الصلاحية بس،
                   من صلاحيات المستخدم المحمّلة أصلاً في myPermissions، من غير أي قراية زيادة. */
                else if (String(target).indexOf('perm:') === 0) {
                    const need = String(target).slice(5);
                    const perms = window.myPermissions || {};
                    if (window.currentUserRole !== 'admin' && perms[need] !== true) return;
                }
                else if (target !== 'admin' && target !== myId && target !== myName) return; // لا تظهر إلا للموظف المقصود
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
    
    if (rtdb) (window.__aqariValWrap ? window.__aqariValWrap(onValue, 'rtdb') : onValue)(ref(rtdb, 'status'), (snap) => { 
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
    var ROLES = [['demo.admin@aqari.app', 'ادخل كأدمن'], ['demo.manager@aqari.app', 'ادخل كمدير'], ['demo.accountant@aqari.app', 'ادخل كمحاسب'], ['demo.employee@aqari.app', 'ادخل كمبيعات']];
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

