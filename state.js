// state.js
var currentUserRole = 'sales', dataStore = [], resaleStore = [], teamsStore = [], activeTab = 'الكل';
var showCommercialOnly = false, showOnlyAvailable = false, buildingOrder = [], buildingOrderStore = [], hiddenBuildingsStore = [], onlineUsers = {}, unreadCount = 0, firstLoad = true;
var searchMode = 'size'; 
var selectedMonthsForReport = []; 
var selectedArchiveYear = "current"; 
var currentActiveReportTeamId = ""; 
var loggedInUserDocId = "";
var currentEditingPropId = "";
var paymentPlansStore = [];
var cashDiscountStore = 5; 
var currentAgentPhone = "01000000000";
var currentAgentWhatsapp = "201000000000";

var companyYearlyTarget = 100000000;
var companyMonthlyTarget = 10000000;
var cancellationsStore = [];
var myChartInstance = null;

var financeTransactionsStore = [];
var financeCategoriesStore = { expenses: ['تسويق وإعلانات', 'رواتب وعمولات أخرى', 'إيجار المقر', 'نثريات', 'بوفيه'], income: ['إيداع رأس مال', 'إيراد إلغاءات', 'أخرى', 'تحصيل قسط'] };
var agentActivityStore = []; 

var rolesStore = [];

window.myPermissions = {
    canAddProp: false, canEditProp: false, canEditPrice: false, canBulkEdit: false, canDeleteProp: false, canManagePlans: false,
    canChangeStatus: false, canCancelStatus: false, canViewResale: false, canAddResale: false, canDeleteResale: false,
    canViewSalesReports: false, canViewCancelReports: false, canManageCollections: false, canManageCommissions: false, canManageExpenses: false,
    canManageTeams: false, canManageUsers: false, canManageRoles: false, canManageRecords: false, canExportFinance: false, canManageFinanceSettings: false,
    canManageContracts: false, canManageMarketing: false, canManageBrokers: false, canManageCS: false, canManageComplaints: false, canViewBrokers: false, canAddBrokers: false, canEditBrokers: false, canDeleteBrokers: false,
    canViewAnalytics: false, canManageCustomers: false, canManageFinance: false, canManageBrokerPortal: false,
    canManageSupport: false, canManageBoardRequests: false, canViewBoardRequests: false,
    isTeamLeader: false
};


/* ===== PWA: تثبيت التطبيق كأبليكيشن =====
   مسجّل هنا لأن الملف ده بيتحمّل في كل صفحات التطبيق. تسجيل service worker + زرار تثبيت
   بيظهر بس لما المتصفح يسمح بالتثبيت. التحديث: الصفحة وversion.json من الشبكة الأول دايمًا. */
/* تطبيق قابل للتثبيت (PWA): تسجيل service worker + زرار تثبيت بيظهر بس لما المتصفح يسمح بالتثبيت.
   التحديث: الصفحة وversion.json بيجوا من الشبكة الأول دايمًا، فنسخة جديدة بتظهر بريلود عادي من غير مسح كاش. */
(function () {
    if ('serviceWorker' in navigator) {
        /* البناء الجديد بيسيب رسالة من sw.js بعد activate. مفيش ريلود هنا خالص:
           بنسلّم القرار لحارس التحديث الموجود في index.html (__aqariUpdateCheck)، وهو اللي
           بيتعامل مع "محدش لمس الصفحة" و"فيه حد بيكتب" وشريط التحديث ومرة واحدة لكل بناء. */
        try {
            navigator.serviceWorker.addEventListener('message', function (ev) {
                var d = (ev && ev.data) || {};
                if (d.type !== 'AQARI_SW_ACTIVATED') return;
                try { if (typeof window.__aqariUpdateCheck === 'function') window.__aqariUpdateCheck(true); } catch (err) {}
            });
        } catch (e) {}
        window.addEventListener('load', function () {
            try { navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).catch(function () {}); } catch (e) {}
        });
    }
    var deferred = null, HIDE = 'aqari_demo1e387::aqari_install_hide';
    function isHidden() { try { return localStorage.getItem(HIDE) === '1'; } catch (e) { return false; } }
    function isStandalone() {
        try { return (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true; } catch (e) { return false; }
    }
    function removeBtn() { var b = document.getElementById('aqariInstallBtn'); if (b && b.parentNode) b.parentNode.removeChild(b); }
    function paint() {
        if (!deferred || isHidden() || isStandalone()) return;
        var b = document.getElementById('aqariInstallBtn');
        if (!b) {
            b = document.createElement('button');
            b.id = 'aqariInstallBtn';
            b.type = 'button';
            b.setAttribute('aria-label', 'تثبيت التطبيق على الجهاز');
            b.style.cssText = 'position:fixed;bottom:24px;left:10px;z-index:2147482000;display:flex;align-items:center;gap:6px;background:#164f63;color:#fff;border:0;border-radius:22px;padding:6px 12px 6px 8px;font:700 13px Cairo,sans-serif;box-shadow:0 4px 14px rgba(0,0,0,.28);cursor:pointer;direction:rtl';
            b.innerHTML = '<img src="apple-touch-icon.png" alt="" style="width:20px;height:20px;border-radius:5px;background:#fff;object-fit:contain"><span>تثبيت التطبيق</span>';
            b.onclick = function () {
                if (!deferred) return;
                var ev = deferred; deferred = null;
                try { ev.prompt(); } catch (e) {}
                try {
                    ev.userChoice.then(function (r) {
                        if (r && r.outcome === 'accepted') removeBtn();
                        else { try { localStorage.setItem(HIDE, '1'); } catch (e) {} removeBtn(); }
                    });
                } catch (e) { removeBtn(); }
            };
            (document.body || document.documentElement).appendChild(b);
        }
    }
    window.addEventListener('beforeinstallprompt', function (e) { try { e.preventDefault(); } catch (err) {} deferred = e; paint(); });
    window.addEventListener('appinstalled', function () { deferred = null; removeBtn(); });

    /* فحص تحديث الـservice worker لما يرجع للتاب: بيضمن إن أي نشر جديد يوصل من غير ما يقفل الصفحة. */
    document.addEventListener('visibilitychange', function () {
        if (document.hidden || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
        try { navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }).catch(function () {}); } catch (e) {}
    });
})();
