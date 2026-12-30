// Pneumorest requests -> Cloudflare Worker + D1 (pneumorest-requests).
// Anonymous visitors can only POST a new request to the Worker's
// insert-only endpoint (validated server-side; see cloudflare/src/index.js).
// Reading/updating orders requires team auth (see team-orders.html).
// No server secret is used here: only the public Worker URL from config.js.
// The single «أطلب الآن» button in each form POSTs once (double-submit
// guarded, validated first); the Worker notifies the team after a
// successful save. No WhatsApp/email buttons remain in the forms.
(function () {
  'use strict';

  function cfg() {
    var c = window.PNEUMOREST_WORKER || {};
    var url = (c.url || '').trim().replace(/\/+$/, '');
    if (!url) return null;
    return { url: url };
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

  var inFlight = {};
  var completed = {};

  function orderBtn(kind) {
    return document.getElementById(kind === 'service' ? 'dbSaveService' : 'dbSaveDevice');
  }
  function setBtnBusy(kind) {
    var btn = orderBtn(kind);
    if (btn) { btn.disabled = true; btn.textContent = 'جاري إرسال الطلب…'; }
  }
  function setBtnRestored(kind) {
    var btn = orderBtn(kind);
    if (btn) { btn.disabled = false; btn.textContent = 'أطلب الآن'; }
  }
  function setBtnDone(kind) {
    var btn = orderBtn(kind);
    if (btn) { btn.disabled = true; btn.textContent = 'تم إرسال الطلب ✓'; }
  }

  async function savePneumorestRequest(kind) {
    var c = cfg();
    if (!c) return { ok: false, skipped: true };
    var form = document.getElementById(kind === 'service' ? 'serviceForm' : 'deviceForm');
    if (!form) return { ok: false, skipped: true };
    if (completed[kind]) return completed[kind];
    if (inFlight[kind]) return { ok: false, pending: true };
    var validators = window.PneumorestValidate || {};
    if (typeof validators[kind] === 'function' && !validators[kind]()) {
      return { ok: false, invalid: true };
    }
    var payload;
    try { payload = buildPayload(form, kind); } catch (e) { return { ok: false, error: e }; }
    inFlight[kind] = true;
    setBtnBusy(kind);
    showNotice(form, 'جاري إرسال الطلب…', 'busy');
    try {
      payload._hp = '';
      var res = await fetch(c.url + '/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      var data = await res.json().catch(function () { return {}; });
      var result = { ok: true, id: data && data.id ? data.id : null };
      completed[kind] = result;
      setBtnDone(kind);
      showNotice(form, 'تمام، طلبك اتسجل عندنا ووصل الفريق' +
        (result.id ? ' (رقم الطلب: ' + String(result.id).slice(0, 8) + ')' : '') +
        '. الفريق هيتواصل معاك على رقم الموبايل اللي كتبته لمتابعة التنفيذ.', 'success');
      return result;
    } catch (e) {
      showNotice(form, 'معذرة، تعذّر إرسال الطلب دلوقتي — الطلب متسجلش. راجع البيانات وحاول تاني، ولو المشكلة مستمرة تواصل مع الفريق من زرار «تواصل مع الفريق».', 'error');
      setBtnRestored(kind);
      return { ok: false, error: e };
    } finally {
      inFlight[kind] = false;
    }
  }

  function enhanceForm(form, kind) {
    if (!form || !isConfigured()) return;
    var btn = form.querySelector('.db-save-btn');
    if (btn) {
      btn.addEventListener('click', function () { savePneumorestRequest(kind); });
    }
  }
  function init() {
    enhanceForm(document.getElementById('serviceForm'), 'service');
    enhanceForm(document.getElementById('deviceForm'), 'device');
  }

  window.savePneumorestRequest = savePneumorestRequest;
  window.PneumorestOrders = { isConfigured: isConfigured, buildPayload: buildPayload };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
