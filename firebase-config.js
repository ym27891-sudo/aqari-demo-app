// firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js";
import { getFirestore, initializeFirestore, persistentLocalCache, persistentSingleTabManager } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { getAuth, initializeAuth, inMemoryPersistence } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

const firebaseConfig = {
    apiKey: "AIzaSyAItZHPEWJGSvIWrVejIsbkFnRX-N9fw_k",
    authDomain: "aqari-demo-1e387.firebaseapp.com",
    projectId: "aqari-demo-1e387",
    storageBucket: "aqari-demo-1e387.firebasestorage.app",
    messagingSenderId: "597702547496",
    appId: "1:597702547496:web:4eef1878ebcca72a2afd1d"
};

const app = initializeApp(firebaseConfig);

// فحص تخزين المتصفح: بيبدأ في index.html قبل الموديولات (window.__aqariIDB).
// لو التخزين مش سليم (مقفول، معلّق، أو واخد وقت) بنشتغل على الذاكرة بدل ما الصفحة تقف مستنية
// IndexedDB تفتح للأبد — ده اللي كان بيوصل بشاشة "التحميل أخذ وقتاً أطول" عند خطوة تسجيل الدخول.
let storageState = 'ok';
try {
    if (window.__aqariIDB) {
        storageState = await Promise.race([
            window.__aqariIDB,
            new Promise(function (r) { setTimeout(function () { r('timeout'); }, 3000); })
        ]);
    }
} catch (e) { storageState = 'error'; }
const storageOk = storageState === 'ok';
window.__AQARI_STORAGE_STATE = storageState;
if (window.__aqariStep) window.__aqariStep('storage-ready', storageState);
if (!storageOk && window.__aqariLog) {
    window.__aqariLog('IDB_UNAVAILABLE', { msg: 'الشغل على الذاكرة لأن تخزين المتصفح: ' + storageState, step: 'storage', idb: storageState });
}

// تعريف متغير قاعدة البيانات
let databaseInstance;

// النسخة التجريبية: الاتصال بفايرستور عبر long polling.
// سبب التغيير: قناة الـWebSocket/WebChannel بتقف في بعض المتصفحات والبيئات فالصفحة تفضل
// على "جاري تحميل النظام" والقراءة تخرج بـ offline، مع إن قراءة REST بنفس التوكن شغالة.
const LP = { experimentalForceLongPolling: true };
try {
    // 1. الطريقة العادية: كاش ذكي على القرص (لو التخزين سليم بس)
    databaseInstance = storageOk
        ? initializeFirestore(app, Object.assign({ localCache: persistentLocalCache({ tabManager: persistentSingleTabManager() }) }, LP))
        : initializeFirestore(app, LP);
} catch (error) {
    // 2. لو فايربيز اعترض وقال إن الكاش شغال أصلاً، السيستم مش هيعلق وهيسحب الداتابيز ويكمل
    if (error.message && (error.message.includes("cache is already specified") || error.message.includes("already been started"))) {
        try { databaseInstance = initializeFirestore(app, LP); } catch (e2) { databaseInstance = getFirestore(app); }
    } else {
        console.error("Firebase DB Init Error:", error);
        try { databaseInstance = initializeFirestore(app, LP); } catch (e3) { databaseInstance = getFirestore(app); }
    }
}

// تسجيل الدخول: لو التخزين مش سليم بنستخدم تخزين الذاكرة (بيشتغل للجلسة الحالية بس،
// والموظف بيدخل كل مرة) بدل ما onAuthStateChanged يفضل مستني IndexedDB للأبد.
let authInstance;
try {
    authInstance = storageOk ? getAuth(app) : initializeAuth(app, { persistence: inMemoryPersistence });
} catch (e) {
    console.error("Firebase Auth Init Error:", e);
    try { authInstance = getAuth(app); } catch (e2) { throw e2; }
}

// تصدير المتغيرات عشان باقي ملفات المشروع تشوفها
export const db = databaseInstance;
export const auth = authInstance;
export const rtdb = null; // النسخة التجريبية: لا يوجد Realtime Database
