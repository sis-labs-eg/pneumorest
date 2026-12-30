// Team-only orders page (team-orders.html, intentionally not linked from
// any public page). Login = team access key entered by a team member;
// the key is sent only to the Worker admin endpoints, which require it
// (or a Cloudflare Access email listed in TEAM_EMAILS). Visitors can
// never read orders: the Worker returns 401 without team auth.
// The key itself is a Worker secret and is never stored in this repo;
// Osama keeps it in Wallet ("Pneumorest team access key").
(function () {
  'use strict';
  var KEY = 'pneumorest_team_key_v1';
  var STATUS_LABELS = {
    new: 'جديد', contacted: 'تم التواصل', in_progress: 'قيد التنفيذ',
    waiting: 'في الانتظار', done: 'منتهي', cancelled: 'ملغي'
  };
  var STATUSES = Object.keys(STATUS_LABELS);

  function $(id) { return document.getElementById(id); }
  function cfg() {
    var c = window.PNEUMOREST_WORKER || {};
    var url = (c.url || '').trim().replace(/\/+$/, '');
    return url ? { url: url } : null;
  }
  function getKey() { try { return sessionStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function setKey(k) { try { sessionStorage.setItem(KEY, k); } catch (e) {} }
  function clearKey() { try { sessionStorage.removeItem(KEY); } catch (e) {} }
  function headers(extra) {
    var h = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + getKey() };
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }
  function showLogin(msg) {
    $('loginCard').hidden = false;
    $('ordersCard').hidden = true;
    $('teamUser').hidden = true;
    $('refreshBtn').hidden = true;
    $('logoutBtn').hidden = true;
    var err = $('loginError');
    if (msg) { err.textContent = msg; err.hidden = false; } else { err.hidden = true; }
  }
  function showOrders(label) {
    $('loginCard').hidden = true;
    $('ordersCard').hidden = false;
    $('refreshBtn').hidden = false;
    $('logoutBtn').hidden = false;
    var u = $('teamUser');
    u.hidden = false;
    u.textContent = label || 'فريق Pneumorest';
  }
  function setOrdersNotice(text) { $('ordersNotice').textContent = text || ''; }

  var allOrders = [];
  async function loadOrders(retried) {
    var c = cfg();
    if (!c || !getKey()) { showLogin('اكتب مفتاح دخول الفريق الأول.'); return; }
    setOrdersNotice('جاري تحميل الطلبات…');
    try {
      var res = await fetch(c.url + '/api/admin/orders', { headers: headers() });
      if (res.status === 401) { clearKey(); showLogin('المفتاح مش صح أو انتهت الجلسة. سجل دخول تاني.'); return; }
      if (!res.ok) { setOrdersNotice('تعذّر تحميل الطلبات (خطأ ' + res.status + '). جرّب تاني.'); return; }
      var data = await res.json();
      allOrders = data.orders || [];
      showOrders('فريق Pneumorest');
      renderOrders();
    } catch (e) {
      setOrdersNotice('تعذّر الاتصال بقاعدة البيانات. جرّب تاني.');
    }
  }

  function fmtDate(v) {
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    try { return d.toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' }); }
    catch (e) { return d.toISOString(); }
  }
  function presentValue(v) {
    if (Array.isArray(v)) return v.length ? v.join('، ') : '';
    if (v === null || v === undefined || v === '') return '';
    return String(v);
  }
  function addRow(parent, label, value) {
    var text = presentValue(value);
    if (!text) return;
    var row = document.createElement('div');
    row.className = 'team-field-row';
    var dt = document.createElement('span');
    dt.className = 'team-field-label';
    dt.textContent = label;
    var dd = document.createElement('span');
    dd.className = 'team-field-value';
    dd.textContent = text;
    row.appendChild(dt);
    row.appendChild(dd);
    parent.appendChild(row);
  }

  async function saveFollowup(order, status, notes, msgEl) {
    var c = cfg();
    if (!c || !getKey()) { showLogin('انتهت الجلسة، سجل دخول مرة تانية.'); return; }
    if (msgEl) msgEl.textContent = 'جاري الحفظ…';
    try {
      var res = await fetch(c.url + '/api/admin/orders/' + encodeURIComponent(order.id), {
        method: 'PATCH',
        headers: headers(),
        body: JSON.stringify({ status: status, followup_notes: notes || null })
      });
      if (res.status === 401) { clearKey(); showLogin('انتهت الجلسة، سجل دخول مرة تانية.'); return; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      order.status = status;
      order.followup_notes = notes || null;
      if (msgEl) msgEl.textContent = 'اتحفظت الحالة والملاحظات.';
    } catch (e) {
      if (msgEl) msgEl.textContent = 'تعذّر الحفظ، جرّب تاني.';
    }
  }

  function renderOrders() {
    var list = $('ordersList');
    list.textContent = '';
    var kindF = $('kindFilter').value;
    var statusF = $('statusFilter').value;
    var rows = allOrders.filter(function (r) {
      return (!kindF || r.kind === kindF) && (!statusF || r.status === statusF);
    });
    setOrdersNotice(rows.length ? ('عدد الطلبات المعروضة: ' + rows.length) : '');
    if (!rows.length) {
      var empty = document.createElement('p');
      empty.className = 'muted';
      empty.textContent = 'مفيش طلبات مطابقة للفلاتر الحالية.';
      list.appendChild(empty);
      return;
    }
    rows.forEach(function (r) {
      var card = document.createElement('article');
      card.className = 'team-order';
      var head = document.createElement('div');
      head.className = 'team-order-head';
      var title = document.createElement('strong');
      title.textContent = (r.kind === 'device' ? 'طلب جهاز' : 'طلب خدمة') + ' — ' + fmtDate(r.created_at);
      head.appendChild(title);
      var statusSel = document.createElement('select');
      statusSel.className = 'team-status-select';
      statusSel.setAttribute('aria-label', 'حالة الطلب');
      STATUSES.forEach(function (st) {
        var opt = document.createElement('option');
        opt.value = st;
        opt.textContent = STATUS_LABELS[st];
        if (st === r.status) opt.selected = true;
        statusSel.appendChild(opt);
      });
      head.appendChild(statusSel);
      card.appendChild(head);

      var fields = document.createElement('div');
      fields.className = 'team-fields';
      addRow(fields, 'الاسم للتواصل', r.contact_name);
      addRow(fields, 'الموبايل', r.phone);
      addRow(fields, 'الإيميل', r.email);
      addRow(fields, 'المحافظة / المنطقة', r.area);
      addRow(fields, 'العنوان', r.address);
      if (r.kind === 'service') {
        addRow(fields, 'الخدمات المطلوبة', r.services);
        addRow(fields, 'اسم المريض', r.patient_name);
        addRow(fields, 'السن', (r.age === null || r.age === undefined) ? '' : r.age + ' سنة');
        addRow(fields, 'المشاكل الصحية', r.problems);
        addRow(fields, 'التاريخ المرضي', r.medical_history);
        addRow(fields, 'موعد الخدمة', r.timing);
        addRow(fields, 'معاد محدد', fmtDate(r.specific_date));
        addRow(fields, 'ملاحظات الموعد', r.timing_notes);
        addRow(fields, 'الموبايل عليه واتساب', r.whatsapp_same ? 'نعم، نفس الرقم' : '');
      } else {
        addRow(fields, 'الغرض', r.purpose);
        addRow(fields, 'نوع الجهاز', r.device_types);
        addRow(fields, 'الموديل المطلوب', r.model);
        addRow(fields, 'مدة الاحتياج', r.duration);
        addRow(fields, 'وصفة / إعدادات الطبيب', r.prescription);
        addRow(fields, 'محتاجه إمتى', r.needed_date);
      }
      addRow(fields, 'ملاحظات المريض', r.notes);
      addRow(fields, 'آخر تحديث', fmtDate(r.updated_at));
      card.appendChild(fields);

      var notesLabel = document.createElement('label');
      notesLabel.className = 'field team-notes';
      var notesTitle = document.createElement('span');
      notesTitle.textContent = 'ملاحظات المتابعة (للفريق)';
      notesLabel.appendChild(notesTitle);
      var notesEl = document.createElement('textarea');
      notesEl.rows = 3;
      notesEl.value = r.followup_notes || '';
      notesEl.placeholder = 'اكتب هنا خطة التنفيذ واللي اتعمل…';
      notesLabel.appendChild(notesEl);
      card.appendChild(notesLabel);

      var foot = document.createElement('div');
      foot.className = 'team-order-foot';
      var saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn team-save-btn';
      saveBtn.textContent = 'حفظ الحالة والملاحظات';
      var msg = document.createElement('span');
      msg.className = 'team-saved';
      msg.setAttribute('role', 'status');
      saveBtn.addEventListener('click', function () {
        saveFollowup(r, statusSel.value, notesEl.value.trim(), msg);
      });
      statusSel.addEventListener('change', function () {
        saveFollowup(r, statusSel.value, notesEl.value.trim(), msg);
      });
      foot.appendChild(saveBtn);
      foot.appendChild(msg);
      card.appendChild(foot);
      list.appendChild(card);
    });
  }

  function init() {
    var loginForm = $('teamLoginForm');
    if (!cfg()) {
      $('configHint').hidden = false;
      loginForm.querySelectorAll('input, button').forEach(function (el) { el.disabled = true; });
      return;
    }
    loginForm.addEventListener('submit', async function (e) {
      e.preventDefault();
      var field = loginForm.querySelector('[name="access_key"]');
      var key = field ? field.value.trim() : '';
      var btn = $('loginBtn');
      var err = $('loginError');
      err.hidden = true;
      if (!key) {
        err.textContent = 'اكتب مفتاح دخول الفريق.';
        err.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'جاري الدخول…';
      setKey(key);
      try {
        var c = cfg();
        var res = await fetch(c.url + '/api/admin/me', { headers: headers() });
        if (res.status === 401) throw new Error('bad_key');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        loginForm.reset();
        showOrders('فريق Pneumorest');
        loadOrders(false);
      } catch (err2) {
        clearKey();
        err.textContent = 'المفتاح مش صح. تأكد من مفتاح دخول الفريق وحاول تاني.';
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'دخول';
      }
    });
    $('logoutBtn').addEventListener('click', function () {
      clearKey();
      allOrders = [];
      showLogin('');
    });
    $('refreshBtn').addEventListener('click', function () { loadOrders(false); });
    $('kindFilter').addEventListener('change', renderOrders);
    $('statusFilter').addEventListener('change', renderOrders);
    if (getKey()) {
      showOrders('فريق Pneumorest');
      loadOrders(false);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
