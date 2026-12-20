// دالة الهروب من HTML متاحة من أول تحميل (features.js يعرّف نفس الدالة لاحقاً)
if (typeof window.escapeHtml !== 'function') {
    window.escapeHtml = (unsafe) => {
        if (unsafe === null || unsafe === undefined) return '';
        return String(unsafe).replace(/[&<>"'`=\/]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#x60;', '=': '&#x3D;', '/': '&#x2F;' }[c]));
    };
}
// ui.js

// دالة التحكم في شاشات تسجيل الدخول (تم وضعها هنا لتعمل فوراً وبدون أخطاء)
window.switchAuthView = (formId) => {
    document.querySelectorAll('.auth-form').forEach(form => {
        form.classList.add('hidden');
        form.classList.remove('flex');
    });
    const target = document.getElementById(formId);
    if(target) {
        target.classList.remove('hidden');
        target.classList.add('flex');
    }
};

// دوال تشغيل وإيقاف شاشة التحميل الفورية
/* سجل صغير لآخر مرات ظهور/اختفاء اللودر: مين اللي طلبه ومنين، عشان لو اللودر علّق
   نعرف السبب بدل ما نخمّن. مفيش أي تغيير في السلوك نفسه. */
window.__aqariLoaderLog = window.__aqariLoaderLog || [];
window.__aqariTrackLoader = (kind) => {
    try {
        const st = new Error().stack || '';
        const line = st.split('\n').slice(2, 4).join(' <- ').replace(/https?:\/\/[^ )]+\//g, '').slice(0, 220);
        window.__aqariLoaderLog.push({ at: Date.now(), kind: kind, from: line, store: Array.isArray(window.dataStore) ? window.dataStore.length : -1 });
        if (window.__aqariLoaderLog.length > 20) window.__aqariLoaderLog.shift();
        if (window.__aqariStep) window.__aqariStep('loader-' + kind, line.slice(0, 120));
    } catch (e) {}
};
window.showLoader = () => { 
    const l = document.getElementById('global-loader'); 
    if(l) {
        window.__aqariTrackLoader('show');
        l.style.display = 'flex'; 
        // Force reflow لضمان ظهور اللودر فوراً قبل أي عملية تقيلة
        void l.offsetWidth; 
    }
};
window.hideLoader = () => { 
    const l = document.getElementById('global-loader'); 
    if(l) {
        window.__aqariTrackLoader('hide');
        l.style.display = 'none'; 
    }
};

/* حارس الإقلاع: لو المتجر اتعبّى والجدول فضل فاضي واللودر لسه ظاهر، بنرسم ونقفل اللودر
   ونسجل الحادثة. بيقدر يشتغل ٣ مرات في تحميل الصفحة الواحد، وكل مرة محتاجة شرطها الكامل
   (ست ثواني متصلة)، وبعد التالتة بيقف لحد ما الصفحة تتعمل لها reload. */
(function () {
    if (window.__aqariStallWatch) return;
    const MAX_FIRES = 3;
    const w = window.__aqariStallWatch = { streak: 0, fires: 0, stopped: false };
    const rowsNow = () => document.querySelectorAll('#propertiesList tr').length;
    const loaderVisible = () => {
        const l = document.getElementById('global-loader');
        if (!l) return false;
        if (l.style.display === 'none') return false;
        return getComputedStyle(l).display !== 'none';
    };
    setInterval(function () {
        try {
            if (w.stopped) return;
            const store = Array.isArray(window.dataStore) ? window.dataStore.length : 0;
            if (!loaderVisible() || store <= 0 || rowsNow() > 0) { w.streak = 0; return; }
            w.streak++;
            if (w.streak < 2) return;
            w.fires++;
            w.streak = 0;
            if (w.fires >= MAX_FIRES) w.stopped = true;
            const fireNo = w.fires;
            const before = { store: store, rows: 0, fire: fireNo, loaderLog: (window.__aqariLoaderLog || []).slice(-8), boot: (window.__aqariBootLog || window.__aqariSteps || null) };
            let renderError = '';
            try { if (typeof window.renderTable === 'function') window.renderTable(); } catch (e) { renderError = String((e && e.message) || e); }
            try { if (typeof window.hideLoader === 'function') window.hideLoader(); } catch (e) {}
            setTimeout(function () {
                try {
                    const after = { rows: rowsNow(), loader: loaderVisible() ? 'visible' : 'none', fire: fireNo, firesThisLoad: w.fires };
                    /* __aqariLog بيرفع {code, screen, version, at, uid} بس وبيتجاهل أي حقل زيادة،
                       فالتفاصيل الكاملة بتتخزن على الجهاز هنا عشان تتقري من غير تخمين.
                       بنحتفظ بآخر مرة بس + عدد المرات في التحميل ده. */
                    try {
                        localStorage.setItem('aqari_demo1e387::aqari_boot_stall_last', JSON.stringify({
                            at: new Date().toISOString(), fire: fireNo, firesThisLoad: w.fires, maxFires: MAX_FIRES,
                            before: before, after: after, renderError: renderError, build: window.__AQARI_BUILD || ''
                        }));
                    } catch (e) {}
                    if (window.__aqariLog) window.__aqariLog('BOOT_STALL_RECOVERED', {
                        msg: 'loader stuck with a full store and an empty table; rendered and cleared it (fire ' + fireNo + ' of ' + MAX_FIRES + ' this load)',
                        step: 'boot-stall', before: JSON.stringify(before).slice(0, 1500), after: JSON.stringify(after), renderError: renderError
                    });
                    console.warn('[aqari] boot stall recovered', fireNo, before, after, renderError);
                } catch (e) {}
            }, 800);
        } catch (e) {}
    }, 3000);
})();

// خليناها var عشان تشتغل في كل الملفات التانية
/* كان الصوت بيتعمل عند تحميل الملف، وده كان بيكلّف حوالي 1.4 ثانية في الفتح البارد.
   بقى بيتعمل أول مرة حد يطلب تشغيله، وwindow.notifSound شغال زي الأول لكل الملفات. */
var __aqariNotifAudio = null;
try {
    Object.defineProperty(window, 'notifSound', {
        configurable: true,
        get: function () {
            if (!__aqariNotifAudio) {
                try { __aqariNotifAudio = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3'); }
                catch (e) { __aqariNotifAudio = null; }
            }
            return __aqariNotifAudio;
        }
    });
} catch (e) {
    var notifSound = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3');
}

// دالة الإشعارات المنبثقة الاحترافية
window.showToast = (message, type = 'success') => {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    const bgColor = type === 'success' ? 'bg-green-600' : (type === 'error' ? 'bg-red-600' : 'bg-navy');
    toast.className = `${bgColor} text-white px-6 py-3 rounded-xl shadow-2xl font-black text-xs md:text-sm transform transition-all duration-300 translate-y-full opacity-0 flex items-center gap-2 text-center w-max max-w-[90vw]`;
    toast.innerHTML = `<span>${type === 'success' ? '✔️' : (type === 'error' ? '❌' : 'ℹ️')}</span> <span class="toast-msg"></span>`;
    toast.querySelector('.toast-msg').textContent = String(message ?? '');
    container.appendChild(toast);
    
    requestAnimationFrame(() => toast.classList.remove('translate-y-full', 'opacity-0'));
    
    setTimeout(() => {
        toast.classList.add('translate-y-full', 'opacity-0');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
};

// تحويل كل الـ Alerts القديمة المزعجة للشكل الاحترافي الجديد تلقائياً
window.alert = (msg) => {
    let type = 'success';
    // لو الرسالة فيها كلمة من دول، هيخلي لون الإشعار أحمر (خطأ)
    if (msg.includes('خطأ') || msg.includes('عفواً') || msg.includes('برجاء') || msg.includes('لا تملك') || msg.includes('مسبقاً') || msg.includes('ضعيف')) {
        type = 'error';
    }
    window.showToast(msg, type);
};

window.cleanToEngNum = (str) => {
    if(!str) return '';
    return str.toString().replace(/[٠-٩]/g, d => String.fromCharCode(d.charCodeAt(0) - 1632))
                         .replace(/[۰-۹]/g, d => String.fromCharCode(d.charCodeAt(0) - 1776))
                         .replace(/[^0-9.]/g, '');
};

/* ذاكرة منسّقات: كانت كل نداء بتعمل new Intl.NumberFormat من الأول،
   وده كان بيتكرر 4 مرات في كل صف جدول. المفتاح = اللغة + الخيارات،
   فأي نداء بيبعت لغة أو خيارات مختلفة بيفضل صح زي الأول. الناتج زي ما هو بالحرف. */
var __aqariNumFmtCache = new Map();
function __aqariNumFmt(locale, options) {
    var key = String(locale == null ? '' : locale) + '|' + (options ? JSON.stringify(options) : '');
    var f = __aqariNumFmtCache.get(key);
    if (!f) { f = new Intl.NumberFormat(locale, options); __aqariNumFmtCache.set(key, f); }
    return f;
}
window.__aqariNumFmt = __aqariNumFmt;

window.formatMoney = (num) => {
    if(!num && num !== 0) return '';
    return __aqariNumFmt('en-US').format(Math.round(num));
};

window.unformatMoney = (str) => {
    if(!str) return 0;
    return parseFloat(str.toString().replace(/,/g, '')) || 0;
};
// ميزة ذكية شاملة: تفعيل زرار ESC لغلق أي مودال، سايدبار، بوب-أب، أو قائمة إشعارات فوراً
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' || event.keyCode === 27) {
        
        // 1. إغلاق أي نافذة مبنية كـ Modal تقليدي وتحتوي على ID ينتهي بكلمة Modal (شامل وحاسم)
        const allElements = document.querySelectorAll('*[id$="Modal"]');
        allElements.forEach(modal => {
            if (window.getComputedStyle(modal).display !== 'none') {
                modal.style.display = 'none';
            }
        });

        // 2. إغلاق القوائم الجانبية (Sidebars)
        const sidebars = document.querySelectorAll('#advancedFilterSidebar, #adminSidebar');
        sidebars.forEach(sidebar => {
            if (!sidebar.classList.contains('translate-x-full')) {
                sidebar.classList.add('translate-x-full');
            }
        });

        // 3. إغلاق لوحة الإشعارات
        const notifPanel = document.getElementById('notifPanel');
        if (notifPanel && !notifPanel.classList.contains('hidden')) {
            notifPanel.classList.add('hidden');
        }

        // 4. إغلاق المودالات الخاصة بشاشات الخرائط (التي تعتمد على كلاس active)
        const mapModals = document.querySelectorAll('.modal-overlay.active');
        mapModals.forEach(modal => {
            modal.classList.remove('active');
        });

        // 5. إغلاق عارض الصور (Lightbox)
        const lightbox = document.getElementById('lightbox-overlay');
        if (lightbox && window.getComputedStyle(lightbox).display !== 'none') {
            lightbox.style.display = 'none';
        }

        // 6. إغلاق الشاشات الخاصة (Prompts & Popups)
        ['smartPopup', 'beautifulPrompt', 'reservationFormModal'].forEach(id => {
            const popup = document.getElementById(id);
            if (popup && popup.classList.contains('flex')) {
                popup.classList.add('hidden');
                popup.classList.remove('flex');
            }
            if (popup && popup.style.display === 'flex') {
                popup.style.display = 'none';
            }
        });
    }
});


/* المساعد الذكي — تحميل الوحدة (assistant.js) — سؤال وجواب بأرقام السيستم + رسالة للعميل */
(function () {
    if (window.__aqariAssistantLoaded) return;
    window.__aqariAssistantLoaded = true;
    var s = document.createElement('script');
    /* الختم بيتحرك مع البناء: الـservice worker بيخدم أي لينك فيه v من الكاش،
       فختم ثابت كان بيخلّي نسخة قديمة من الملف تتخدم للأبد. */
    s.src = 'assistant.js?v=' + encodeURIComponent(window.__AQARI_BUILD || 'ac614a6');
    s.async = true;
    s.onerror = function () { window.__aqariAssistantLoaded = false; };
    document.head.appendChild(s);
})();

/* الجديد في النظام — تحميل الوحدة (whatsnew.js) — كارت التحديثات وعلامات الأزرار */
(function () {
    if (window.__aqariWhatsNewLoader) return;
    window.__aqariWhatsNewLoader = true;
    var s = document.createElement('script');
    /* الختم بيتحرك مع البناء: الـservice worker بيخدم أي لينك فيه v من الكاش،
       فختم ثابت كان بيخلّي نسخة قديمة من الملف تتخدم للأبد. */
    s.src = 'whatsnew.js?v=' + encodeURIComponent(window.__AQARI_BUILD || 'ac614a6');
    s.async = true;
    s.onerror = function () { window.__aqariWhatsNewLoader = false; };
    document.head.appendChild(s);
})();

/* حد المستخدمين لكل شركة — تحميل الوحدة (user_limit.js) */
(function () {
    if (window.__aqariUserLimitLoader) return;
    window.__aqariUserLimitLoader = true;
    var s = document.createElement('script');
    /* الختم بيتحرك مع البناء: الـservice worker بيخدم أي لينك فيه v من الكاش،
       فختم ثابت كان بيخلّي نسخة قديمة من الملف تتخدم للأبد. */
    s.src = 'user_limit.js?v=' + encodeURIComponent(window.__AQARI_BUILD || 'ac614a6');
    s.async = true;
    s.onerror = function () { window.__aqariUserLimitLoader = false; };
    document.head.appendChild(s);
})();
