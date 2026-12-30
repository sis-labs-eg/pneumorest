// Team-only orders page (team-orders.html, intentionally not linked from
// any public page). Login uses Supabase Auth (email + password); reading
// and follow-up updates are restricted by RLS to users listed in
// public.team_members. Only the publishable anon key is used here.
(function () {
  'use strict';
  var SESSION_KEY = 'pneumorest_team_session_v1';
  var STATUS_LABELS = {
    new: 'جديد', contacted: 'تم التواصل', in_progress: 'قيد التنفيذ',
    waiting: 'في الانتظار', done: 'منتهي', cancelled: 'ملغي'
  };
  var STATUSES = Object.keys(STATUS_LABELS);

  function $(id) { return document.getElementById(id); }
  function cfg() {
    var c = window.PNEUMOREST_SUPABASE || {};
    var url = (c.url || '').trim().replace(/\/+$/, '');
    var anonKey = (c.anonKey || '').trim();
    if (!url || !anonKey) return null;
    return { url: url, anonKey: anonKey };
  }
  function getSession() {
    try { return JSON.parse(localStorage.getItem(SESSION_KEY) || 'null'); }
    catch (e) { return null; }
  }
  function setSession(s) {
    try { localStorage.setItem(SESSION_KEY, JSON.stringify(s)); } catch (e) {}
  }
  function clearSession() {
    try { localStorage.removeItem(SESSION_KEY); } catch (e) {}
  }
  function saveSessionFromAuth(data) {
    var s = {
      access_token: data.access_token,
      refresh_token: data.refresh_token || null,
      expires_at: data.expires_at || null,
      user_id: data.user && data.user.id,
      email: (data.user && data.user.email) || ''
    };
    setSession(s);
    return s;
  }
  async function authTokenRequest(body) {
    var c = cfg();
    var res = await fetch(c.url + '/auth/v1/token?grant_type=' +
      (body.refresh_token ? 'refresh_token' : 'password'), {
      method: 'POST',
      headers: { apikey: c.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }
  async function ensureToken() {
    var s = getSession();
    if (!s || !s.access_token) return null;
    var expMs = s.expires_at ? s.expires_at * 1000 : 0;
    if (expMs > Date.now() + 60000) return s.access_token;
    if (s.refresh_token) {
      try {
        var data = await authTokenRequest({ refresh_token: s.refresh_token });
        return saveSessionFromAuth(data).access_token;
      } catch (e) { clearSession(); return null; }
    }
    clearSession();
    return null;
  }
  function apiHeaders(token, extra) {
    var c = cfg();
    var h = {
      apikey: c.anonKey,
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json'
    };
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
    if (msg) { err.textContent = msg; err.hidden = false; }
  }
  function showOrders(email) {
    $('loginCard').hidden = true;
    $('ordersCard').hidden = false;
    $('refreshBtn').hidden = false;
    $('logoutBtn').hidden = false;
    var u = $('teamUser');
    u.hidden = false;
    u.textContent = email || '';
  }
  function setOrdersNotice(text) { $('ordersNotice').textContent = text || ''; }

  var allOrders = [];
  async function loadOrders(retried) {
    var c = cfg();
    if (!c) return;
    var token = await ensureToken();
    if (!token) { showLogin('انتهت الجلسة، سجل دخول مرة تانية.'); return; }
    setOrdersNotice('جاري تحميل الطلبات…');
    try {
      var res = await fetch(c.url + '/rest/v1/requests?select=*&order=created_at.desc&limit=200', {
        headers: apiHeaders(token)
      });
      if (res.status === 401 && !retried) {
        clearSession();
        showLogin('انتهت الجلسة، سجل دخول مرة تانية.');
        return;
      }
      if (!res.ok) {
        setOrdersNotice(res.status === 403
          ? 'حسابك مش مضاف لقائمة فريق Pneumorest، أو صلاحيات القراءة غير مفعّلة بعد.'
          : 'تعذّر تحميل الطلبات (خطأ ' + res.status + '). جرّب تاني.');
        return;
      }
      allOrders = await res.json();
      var sess = getSession();
      showOrders(sess && sess.email);
      renderOrders();
    } catch (e) {
      setOrdersNotice('تعذّر الاتصال بقاعدة البيانات. جرّب تاني.');
    }
  }

  function fmtDate(v) {
    if (!v) return '';
    var d = new Date(v);
    if (isNaN(d.getTime())) return String(v);
    try {
      return d.toLocaleString('ar-EG', { dateStyle: 'medium', timeStyle: 'short' });
    } catch (e) { return d.toISOString(); }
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
    var token = await ensureToken();
    if (!token) { showLogin('انتهت الجلسة، سجل دخول مرة تانية.'); return; }
    if (msgEl) msgEl.textContent = 'جاري الحفظ…';
    var sess = getSession();
    try {
      var res = await fetch(c.url + '/rest/v1/requests?id=eq.' + encodeURIComponent(order.id), {
        method: 'PATCH',
        headers: apiHeaders(token, { Prefer: 'return=representation' }),
        body: JSON.stringify({
          status: status,
          followup_notes: notes || null,
          updated_by: sess && sess.user_id ? sess.user_id : null,
          updated_at: new Date().toISOString()
        })
      });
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
        addRow(fields, 'السن', (r.age === null || r.age === undefined || r.age === '') ? '' : r.age + ' سنة');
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
      var email = loginForm.querySelector('[name="email"]').value.trim();
      var password = loginForm.querySelector('[name="password"]').value;
      var btn = $('loginBtn');
      var err = $('loginError');
      err.hidden = true;
      if (!email || !password) {
        err.textContent = 'اكتب الإيميل وكلمة المرور.';
        err.hidden = false;
        return;
      }
      btn.disabled = true;
      btn.textContent = 'جاري الدخول…';
      try {
        var data = await authTokenRequest({ email: email, password: password });
        var sess = saveSessionFromAuth(data);
        loginForm.reset();
        showOrders(sess.email);
        loadOrders(false);
      } catch (err2) {
        err.textContent = 'بيانات الدخول مش صحيحة، أو الحساب لسه مش متفعل. تأكد من الإيميل وكلمة المرور.';
        err.hidden = false;
      } finally {
        btn.disabled = false;
        btn.textContent = 'دخول';
      }
    });
    $('logoutBtn').addEventListener('click', function () {
      clearSession();
      allOrders = [];
      showLogin('');
    });
    $('refreshBtn').addEventListener('click', function () { loadOrders(false); });
    $('kindFilter').addEventListener('change', renderOrders);
    $('statusFilter').addEventListener('change', renderOrders);
    if (getSession() && getSession().access_token) {
      showOrders(getSession().email);
      loadOrders(false);
    }
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
