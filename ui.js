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
window.showLoader = () => { 
    const l = document.getElementById('global-loader'); 
    if(l) {
        l.style.display = 'flex'; 
        // Force reflow لضمان ظهور اللودر فوراً قبل أي عملية تقيلة
        void l.offsetWidth; 
    }
};
window.hideLoader = () => { 
    const l = document.getElementById('global-loader'); 
    if(l) l.style.display = 'none'; 
};

// خليناها var عشان تشتغل في كل الملفات التانية
var notifSound = new Audio('https://assets.mixkit.co/active_storage/sfx/2358/2358-preview.mp3');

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

window.formatMoney = (num) => {
    if(!num && num !== 0) return '';
    return new Intl.NumberFormat('en-US').format(Math.round(num));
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
    s.src = 'assistant.js?v=92a80bf';
    s.async = true;
    s.onerror = function () { window.__aqariAssistantLoaded = false; };
    document.head.appendChild(s);
})();

/* الجديد في النظام — تحميل الوحدة (whatsnew.js) — كارت التحديثات وعلامات الأزرار */
(function () {
    if (window.__aqariWhatsNewLoader) return;
    window.__aqariWhatsNewLoader = true;
    var s = document.createElement('script');
    s.src = 'whatsnew.js?v=92a80bf';
    s.async = true;
    s.onerror = function () { window.__aqariWhatsNewLoader = false; };
    document.head.appendChild(s);
})();

/* حد المستخدمين لكل شركة — تحميل الوحدة (user_limit.js) */
(function () {
    if (window.__aqariUserLimitLoader) return;
    window.__aqariUserLimitLoader = true;
    var s = document.createElement('script');
    s.src = 'user_limit.js?v=92a80bf';
    s.async = true;
    s.onerror = function () { window.__aqariUserLimitLoader = false; };
    document.head.appendChild(s);
})();
