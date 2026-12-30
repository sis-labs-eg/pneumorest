// Pneumorest requests -> Supabase (public.requests).
// Anonymous visitors can only INSERT a new request (enforced by RLS +
// column grants + a trigger in supabase/schema.sql). Reading/updating
// orders requires a logged-in team member (see team-orders.html).
// WhatsApp/email remain as an optional patient notification/copy path;
// when Supabase is not configured yet, behaviour is unchanged (the
// existing WhatsApp/email handlers in script.js simply proceed).
(function () {
  'use strict';

  function cfg() {
    var c = window.PNEUMOREST_SUPABASE || {};
    var url = (c.url || '').trim().replace(/\/+$/, '');
    var anonKey = (c.anonKey || '').trim();
    if (!url || !anonKey) return null;
    return { url: url, anonKey: anonKey };
  }
  function isConfigured() { return !!cfg(); }

  function checkedValues(form, name) {
    return Array.from(form.querySelectorAll('input[name="' + name + '"]:checked'))
      .map(function (i) { return i.value; }).filter(Boolean);
  }
  function val(form, name) {
    var el = form.querySelector('[name="' + name + '"]');
    return el ? el.value.trim() : '';
  }
  function radioVal(form, name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : '';
  }
  function parseAge(v) {
    var n = parseInt(v, 10);
    return isNaN(n) ? null : n;
  }
  function detailsSnapshot(form) {
    var out = {};
    try {
      var fd = new FormData(form);
      fd.forEach(function (value, key) {
        if (Object.prototype.hasOwnProperty.call(out, key)) {
          if (!Array.isArray(out[key])) out[key] = [out[key]];
          out[key].push(value);
        } else { out[key] = value; }
      });
    } catch (e) { /* FormData unsupported: details stays empty */ }
    return out;
  }

  function buildPayload(form, kind) {
    var payload = {
      kind: kind,
      contact_name: val(form, 'contact_name') || null,
      phone: val(form, 'phone'),
      email: val(form, 'email') || null,
      area: val(form, 'area') || null,
      address: val(form, 'address') || null,
      notes: val(form, 'notes') || null,
      source_page: window.location.pathname.split('/').pop() || 'index.html',
      details: detailsSnapshot(form)
    };
    if (kind === 'service') {
      var specific = document.getElementById('timingSpecificRadio');
      var timing = radioVal(form, 'timing');
      var specificDate = val(form, 'specific_date');
      var specificIso = null;
      if (specific && specific.checked) {
        timing = 'في معاد محدد بتنسيق مسبق مع الفريق';
        if (specificDate) {
          var d = new Date(specificDate);
          if (!isNaN(d.getTime())) specificIso = d.toISOString();
        }
      }
      var waSame = form.querySelector('input[name="whatsapp_same"]');
      payload.services = checkedValues(form, 'service');
      payload.problems = checkedValues(form, 'problem');
      payload.patient_name = val(form, 'patient_name') || null;
      payload.age = parseAge(val(form, 'age'));
      payload.medical_history = val(form, 'history') || null;
      payload.timing = timing || null;
      payload.specific_date = specificIso;
      payload.timing_notes = val(form, 'timing_notes') || null;
      payload.whatsapp_same = !!(waSame && waSame.checked);
    } else {
      payload.purpose = radioVal(form, 'purpose') || null;
      payload.device_types = checkedValues(form, 'device_type');
      payload.model = val(form, 'model') || null;
      payload.duration = val(form, 'duration') || null;
      payload.prescription = val(form, 'prescription') || null;
      payload.needed_date = val(form, 'needed_date') || null;
    }
    return payload;
  }

  function ensureNotice(form) {
    var existing = form.querySelector('.db-notice');
    if (existing) return existing;
    var notice = document.createElement('p');
    notice.className = 'db-notice';
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    var actions = form.querySelector('.send-actions');
    if (actions && actions.parentNode) {
      actions.parentNode.insertBefore(notice, actions.nextSibling);
    } else {
      form.appendChild(notice);
    }
    return notice;
  }
  function showNotice(form, text, state) {
    var n = ensureNotice(form);
    n.textContent = text;
    n.dataset.state = state || '';
    n.hidden = false;
    return n;
  }

  var lastSaved = {};
  async function savePneumorestRequest(kind) {
    var c = cfg();
    if (!c) return { ok: false, skipped: true };
    var form = document.getElementById(kind === 'service' ? 'serviceForm' : 'deviceForm');
    if (!form) return { ok: false, skipped: true };
    var payload;
    try { payload = buildPayload(form, kind); } catch (e) { return { ok: false, error: e }; }
    var signature = JSON.stringify(payload);
    if (lastSaved[kind] && lastSaved[kind].signature === signature) return lastSaved[kind].result;
    showNotice(form, 'جاري تسجيل الطلب في النظام…', 'busy');
    try {
      var res = await fetch(c.url + '/rest/v1/requests', {
        method: 'POST',
        headers: {
          apikey: c.anonKey,
          Authorization: 'Bearer ' + c.anonKey,
          'Content-Type': 'application/json',
          Prefer: 'return=representation'
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json().catch(function () { return []; });
      var row = Array.isArray(data) && data.length ? data[0] : null;
      var result = { ok: true, id: row && row.id ? row.id : null };
      lastSaved[kind] = { signature: signature, result: result };
      showNotice(form, 'تمام، طلبك اتسجل عندنا في النظام' +
        (result.id ? ' (رقم الطلب: ' + String(result.id).slice(0, 8) + ')' : '') +
        '. الفريق هيتواصل معاك، وإرسال واتساب أو الإيميل اختياري بعد التسجيل لو حابب تبعت نسخة.', 'success');
      return result;
    } catch (e) {
      showNotice(form, 'معذرة، تعذّر التسجيل المباشر دلوقتي. تقدر تبعت الطلب بزر واتساب أو الإيميل اللي تحت وهيوصلنا بردو.', 'error');
      return { ok: false, error: e };
    }
  }

  function enhanceForm(form, kind, btnId) {
    if (!form || !isConfigured()) return;
    var actions = form.querySelector('.send-actions');
    if (!actions || !actions.parentNode) return;
    if (!form.querySelector('.db-save-btn')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn db-save-btn';
      btn.id = btnId;
      btn.textContent = 'تسجيل الطلب في النظام';
      btn.addEventListener('click', function () { savePneumorestRequest(kind); });
      actions.parentNode.insertBefore(btn, actions);
    }
    form.querySelectorAll('.field-hint').forEach(function (h) {
      h.textContent = 'طلبك هيتسجل عندنا مباشرة في النظام أول ما تدوس «تسجيل الطلب». إرسال واتساب أو الإيميل اختياري بعد التسجيل لو حابب تبعت نسخة.';
    });
  }
  function init() {
    enhanceForm(document.getElementById('serviceForm'), 'service', 'dbSaveService');
    enhanceForm(document.getElementById('deviceForm'), 'device', 'dbSaveDevice');
  }

  window.savePneumorestRequest = savePneumorestRequest;
  window.PneumorestOrders = { isConfigured: isConfigured, buildPayload: buildPayload };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
