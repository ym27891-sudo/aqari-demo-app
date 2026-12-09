/* Shared styled Excel export (ExcelJS, loaded on demand). Formatting only: it reads what is on screen, it never reads or writes data. */
(function (root) {
  'use strict';
  var HEAD = 'FF1F4E5F', TITLE = 'FF16404D', LINE = 'FFB8C4CA', ZEBRA = 'FFF4F8FA', TOTAL = 'FFDCE8EC', INK = 'FF1B2A30';
  var TEXT_COLS = /كود|موبايل|هاتف|تليفون|رقم|تاريخ|^م$|date|code|phone/i;
  var TOTAL_ROW = /^(ال)?[إاأ]جمالي|^(ال)?مجموع|^total/i;

  function load() {
    if (root.ExcelJS) return Promise.resolve(root.ExcelJS);
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js';
      s.onload = function () { ok(root.ExcelJS); };
      s.onerror = function () { no(new Error('exceljs')); };
      document.head.appendChild(s);
    });
  }

  function cellText(c) {
    var k = c.cloneNode(true);
    k.querySelectorAll('.filter-icon,.no-print,button,script,style').forEach(function (e) { e.remove(); });
    var live = [].slice.call(c.querySelectorAll('input,select,textarea'));
    [].slice.call(k.querySelectorAll('input,select,textarea')).forEach(function (e, i) {
      var s = live[i], v = '';
      if (s) {
        if (s.tagName === 'SELECT') v = s.selectedOptions[0] ? s.selectedOptions[0].text : '';
        else if (s.type === 'checkbox') v = s.checked ? 'نعم' : '';
        else v = s.value;
      }
      e.replaceWith(document.createTextNode(v || ''));
    });
    return (k.textContent || '').replace(/\s+/g, ' ').trim();
  }

  // Reads a table as it is shown right now (hidden rows are left out, action columns are dropped). Synchronous on purpose.
  function fromTable(table, opts) {
    opts = opts || {};
    var titleEl = table.querySelector('.excel-main-title');
    var title = opts.title || (titleEl ? cellText(titleEl) : '') || opts.fileTitle || '';
    var grid = [], merges = [], kind = [], occ = [], dropCols = {};
    [].slice.call(table.rows).forEach(function (tr) {
      if (titleEl && tr.contains(titleEl)) return;
      if (tr.id === 'newRow') return;
      if (getComputedStyle(tr).display === 'none') return;
      var sec = tr.parentElement ? tr.parentElement.tagName : 'TBODY';
      var r = grid.length; grid.push([]); occ[r] = occ[r] || [];
      kind.push(sec === 'THEAD' ? 'head' : (sec === 'TFOOT' ? 'total' : 'body'));
      var c = 0;
      [].slice.call(tr.cells).forEach(function (cell) {
        while (occ[r][c]) c++;
        var cs = cell.colSpan || 1, rs = cell.rowSpan || 1, txt = cellText(cell);
        grid[r][c] = txt;
        for (var a = 0; a < rs; a++) { occ[r + a] = occ[r + a] || []; for (var b = 0; b < cs; b++) occ[r + a][c + b] = true; }
        if (cs > 1 || rs > 1) merges.push([r, c, r + rs - 1, c + cs - 1]);
        if (sec === 'THEAD' && cs === 1 && (cell.classList.contains('no-print') || /إجراء/.test(txt))) dropCols[c] = true;
        c += cs;
      });
    });
    var n = 0; grid.forEach(function (row) { n = Math.max(n, row.length); });
    var keep = [], map = {};
    for (var i = 0; i < n; i++) if (!dropCols[i]) { map[i] = keep.length; keep.push(i); }
    var rows = grid.map(function (row) { return keep.map(function (ci) { return row[ci] == null ? '' : row[ci]; }); });
    var mg = [];
    merges.forEach(function (m) {
      var cols = keep.filter(function (ci) { return ci >= m[1] && ci <= m[3]; });
      if (!cols.length) return;
      var c1 = map[cols[0]], c2 = map[cols[cols.length - 1]], r2 = Math.min(m[2], rows.length - 1);
      if (c2 > c1 || r2 > m[0]) mg.push([m[0], c1, r2, c2]);
    });
    var headTexts = keep.map(function () { return ''; });
    rows.forEach(function (row, ri) { if (kind[ri] === 'head') row.forEach(function (t, ci) { headTexts[ci] += ' ' + t; }); });
    var textCol = headTexts.map(function (h) { return TEXT_COLS.test(h.trim()); });
    rows.forEach(function (row, ri) {
      if (kind[ri] !== 'body') return;
      var first = row.filter(function (x) { return x !== ''; })[0] || '';
      if (TOTAL_ROW.test(String(first))) kind[ri] = 'total';
      row.forEach(function (t, ci) {
        if (textCol[ci]) return;
        var s = String(t).replace(/\u00a0/g, '').trim();
        if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s) || (/^-?\d+(\.\d+)?$/.test(s) && !/^-?0\d/.test(s) && s.replace(/\D/g, '').length <= 15)) row[ci] = Number(s.replace(/,/g, ''));
      });
    });
    return { title: title, rows: rows, kind: kind, merges: mg, freeze: true, sheet: opts.sheet || title };
  }

  function colLetter(i) { return i + 1; }

  function addSheet(wb, m) {
    var rows = m.rows, kind = m.kind;
    var n = 0; rows.forEach(function (r) { n = Math.max(n, r.length); });
    n = Math.max(n, 2);
    var name = String(m.sheet || 'Sheet1').replace(/[\\\/\?\*\[\]:]/g, ' ').slice(0, 31) || 'Sheet1';
    var thin = { style: 'thin', color: { argb: LINE } };
    var box = { top: thin, left: thin, bottom: thin, right: thin };
    var off = m.title ? 1 : 0;
    var firstBody = 0; while (firstBody < kind.length && kind[firstBody] === 'head') firstBody++;
    var ws = wbSheet(wb, name, m.freeze ? off + firstBody : off, off);
    // widths
    var w = [];
    for (var c = 0; c < n; c++) {
      var mx = 8;
      rows.forEach(function (r, ri) {
        var inMerge = (m.merges || []).some(function (g) { return g[1] !== g[3] && ri >= g[0] && ri <= g[2] && c >= g[1] && c <= g[3]; });
        if (inMerge) return;
        var v = r[c]; if (v == null) return;
        var len = typeof v === 'number' ? v.toLocaleString('en-US').length + 2 : String(v).length;
        mx = Math.max(mx, len);
      });
      w.push(Math.min(Math.max(mx * 1.25 + 3, 11), 42));
    }
    ws.columns = w.map(function (x) { return { width: x }; });
    if (m.title) {
      ws.mergeCells(1, 1, 1, n);
      var tc = ws.getCell(1, 1); tc.value = m.title;
      tc.font = { name: 'Arial', size: 14, bold: true, color: { argb: TITLE } };
      tc.alignment = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };
      ws.getRow(1).height = 30;
    }
    (m.merges || []).forEach(function (g) { try { ws.mergeCells(g[0] + 1 + off, g[1] + 1, g[2] + 1 + off, g[3] + 1); } catch (e) {} });
    var z = 0;
    rows.forEach(function (r, ri) {
      var row = ws.getRow(ri + 1 + off), k = kind[ri] || 'body';
      if (k === 'gap') return;
      var isHead = k === 'head', isTot = k === 'total';
      if (k === 'body') z++;
      if (isHead) row.height = 26;
      for (var ci = 0; ci < n; ci++) {
        var c2 = row.getCell(ci + 1), v = r[ci];
        if (v === '' || v == null) v = null;
        if (!c2.isMerged || c2.master === c2) c2.value = v;
        c2.border = box;
        if (isHead) {
          c2.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
          c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: HEAD } };
          c2.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true, readingOrder: 'rtl' };
        } else {
          c2.font = { name: 'Arial', size: 11, bold: isTot, color: { argb: INK } };
          if (isTot) c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: TOTAL } };
          else if (z % 2 === 0) c2.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: ZEBRA } };
          var num = typeof v === 'number';
          if (num) c2.numFmt = (Math.round(v) === v) ? '#,##0' : '#,##0.00';
          c2.alignment = { horizontal: num ? 'center' : 'right', vertical: 'middle', wrapText: String(v == null ? '' : v).length > 45, readingOrder: 'rtl' };
        }
      }
    });
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
    return ws;
  }
  function wbSheet(wb, name, ySplit) {
    var view = { rightToLeft: true, showGridLines: false };
    if (ySplit > 0) { view.state = 'frozen'; view.ySplit = ySplit; }
    return wb.addWorksheet(name, { views: [view] });
  }

  function build(EJ, models) {
    var wb = new EJ.Workbook(); wb.views = [{ rightToLeft: true }];
    models.forEach(function (m) { addSheet(wb, m); });
    return wb;
  }

  function save(buf, fname) {
    var url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    var a = document.createElement('a'); a.href = url; a.download = fname; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
  }

  // models: one model or an array. Returns a promise; rejects when the library cannot load (callers fall back to the plain export).
  function download(models, fname) {
    if (!Array.isArray(models)) models = [models];
    return load().then(function (EJ) { return build(EJ, models).xlsx.writeBuffer(); }).then(function (buf) { save(buf, fname); });
  }

  // model from plain arrays: head rows then body rows, optional last total row
  function fromRows(o) {
    var rows = [], kind = [];
    (o.head || []).forEach(function (h) { rows.push(h); kind.push('head'); });
    (o.rows || []).forEach(function (r, i) { rows.push(r); kind.push(o.totalLast && i === o.rows.length - 1 ? 'total' : (o.kinds && o.kinds[i]) || 'body'); });
    return { title: o.title || '', rows: rows, kind: kind, merges: o.merges || [], freeze: o.freeze !== false, sheet: o.sheet || o.title };
  }


  // ---------- قوالب الإدخال (تيمبلت): تنسيق بس، نفس الأعمدة ونفس ترتيبها ----------
  var T_TITLE = 'FF16404D', T_HEAD = 'FF1F4E5F', T_LINE = 'FFC9D2D8', T_EX = 'FFFAF7EE', T_INK = 'FF1B2A30';

  function templateBook(EJ, o) {
    var wb = new EJ.Workbook(); wb.views = [{ rightToLeft: true }];
    var n = o.head.length;
    var ws = wb.addWorksheet(o.sheet || 'البيانات', {
      views: [{ rightToLeft: true, state: 'frozen', ySplit: 3, showGridLines: false }],
      pageSetup: { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    });
    ws.columns = o.head.map(function (h, i) { return { width: (o.widths && o.widths[i]) || 14 }; });
    var thin = { style: 'thin', color: { argb: T_LINE } };
    var box = { top: thin, left: thin, bottom: thin, right: thin };
    var rtl = { horizontal: 'right', vertical: 'middle', readingOrder: 'rtl' };

    ws.mergeCells(1, 1, 1, n);
    ws.getRow(1).height = 34;
    var tc = ws.getCell(1, 1); tc.value = o.title || '';
    tc.font = { name: 'Arial', size: 15, bold: true, color: { argb: T_TITLE } };
    tc.alignment = rtl;

    ws.mergeCells(2, 1, 2, n);
    ws.getRow(2).height = 22;
    var sc = ws.getCell(2, 1); sc.value = o.subtitle || '';
    sc.font = { name: 'Arial', size: 10, color: { argb: 'FF6B7280' } };
    sc.alignment = rtl;

    var hr = ws.getRow(3); hr.height = 36;
    o.head.forEach(function (h, i) {
      var c = hr.getCell(i + 1); c.value = h;
      c.font = { name: 'Arial', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: T_HEAD } };
      c.alignment = { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl', wrapText: true };
      c.border = box;
    });

    (o.rows || []).forEach(function (r, ri) {
      var row = ws.getRow(4 + ri); row.height = 22;
      for (var i = 0; i < n; i++) {
        var c = row.getCell(i + 1);
        var v = r[i];
        c.value = (v === '' || v == null) ? null : v;
        c.font = { name: 'Arial', size: 11, italic: true, color: { argb: T_INK } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: T_EX } };
        c.border = box;
        var money = !!(o.money && o.money.indexOf(i) >= 0);
        if (money) c.numFmt = '#,##0';
        c.alignment = money ? { horizontal: 'center', vertical: 'middle', readingOrder: 'rtl' } : rtl;
      }
    });

    if (o.help && o.help.length) {
      var hs = wb.addWorksheet(o.helpName || 'تعليمات', { views: [{ rightToLeft: true, showGridLines: false }] });
      hs.getColumn(1).width = 104;
      var hc = hs.getCell(1, 1); hc.value = (o.title || '') + ' — تعليمات';
      hc.font = { name: 'Arial', size: 14, bold: true, color: { argb: T_TITLE } };
      hs.getRow(1).height = 30;
      o.help.forEach(function (line, i) {
        var c = hs.getCell(i + 3, 1); c.value = line;
        c.font = { name: 'Arial', size: 11, color: { argb: T_INK } };
        c.alignment = { wrapText: true, horizontal: 'right', vertical: 'top', readingOrder: 'rtl' };
        hs.getRow(i + 3).height = Math.max(18, Math.ceil(String(line).length / 86) * 16 + 6);
      });
    }
    return wb;
  }

  function templateDownload(o, fname) {
    return load().then(function (EJ) { return templateBook(EJ, o).xlsx.writeBuffer(); })
      .then(function (buf) { root.XlStyle.saveBuffer(buf, fname); return buf; });
  }

  root.XlStyle = {
    load: load, fromTable: fromTable, fromRows: fromRows, download: download, build: build, addSheet: addSheet,
    saveBuffer: save, template: templateDownload, templateBook: templateBook,
    tableExport: function (table, fname, opts) { return download(fromTable(table, opts), fname); }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
