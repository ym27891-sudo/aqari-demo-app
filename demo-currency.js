// demo-currency.js (نسخة تجريبية فقط): يعرض العملة "ج.م" بدل "ج" في شاشات الديمو،
// ويخفي شريط التجربة ولافتة "نسخة تجريبية" عند فتح الرابط بـ ?clean=1 (لأخذ صور العرض).
// لا يغيّر أي بيانات ولا أي حساب: تعديل نصّي على الشاشة فقط.
(function () {
    var CUR = / ج(?![.\u0600-\u06FF])/g;
    function fixText(node) {
        try {
            var t = node.nodeValue;
            if (!t || t.indexOf('ج') === -1) return;
            var n = t.replace(CUR, ' ج.م');
            if (n !== t) node.nodeValue = n;
        } catch (e) {}
    }
    function walk(root) {
        if (!root) return;
        try {
            if (root.nodeType === 3) { fixText(root); return; }
            var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
            var nodes = [];
            while (w.nextNode()) nodes.push(w.currentNode);
            for (var i = 0; i < nodes.length; i++) fixText(nodes[i]);
        } catch (e) {}
    }
    function hide(el) { if (el) el.style.setProperty('display', 'none', 'important'); }
    function cleanMode() {
        var on = /[?&]clean=1/.test(location.search) || window.__DEMO_CLEAN === true;
        if (!on) return;
        hide(document.getElementById('aqari-demo-badge'));
        hide(document.getElementById('aqari-trial-strip'));
        hide(document.getElementById('aqari-renewal-modal'));
    }
    function boot() { walk(document.body); cleanMode(); }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    try {
        var mo = new MutationObserver(function (muts) {
            for (var i = 0; i < muts.length; i++) {
                var m = muts[i];
                if (m.type === 'characterData') fixText(m.target);
                if (m.addedNodes) for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]);
            }
            cleanMode();
        });
        var start = function () { mo.observe(document.body, { childList: true, subtree: true, characterData: true }); };
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
    } catch (e) {}
    window.addEventListener('load', function () { walk(document.body); cleanMode(); });
    setTimeout(function () { walk(document.body); cleanMode(); }, 1500);
    setTimeout(function () { walk(document.body); cleanMode(); }, 4000);
})();
