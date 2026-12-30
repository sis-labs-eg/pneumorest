// Footer year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

const WA_NUMBER = '201557899909';
const SIS_EMAIL = 'sis.support.eg@gmail.com';

// ---- Contact modal ----
const contactModal = document.getElementById('contactModal');
function openContact(){ if(contactModal){ contactModal.hidden = false; document.body.style.overflow = 'hidden'; } }
function closeContact(){ if(contactModal){ contactModal.hidden = true; document.body.style.overflow = ''; } }
document.querySelectorAll('[data-open-contact]').forEach(b => b.addEventListener('click', openContact));
document.querySelectorAll('[data-close-contact]').forEach(b => b.addEventListener('click', closeContact));
if (contactModal) {
  contactModal.addEventListener('click', e => { if (e.target === contactModal) closeContact(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeContact(); });
}

// ---- Helpers ----
function checkedValues(form, name){
  return Array.from(form.querySelectorAll('input[name="'+name+'"]:checked')).map(i => i.value).filter(Boolean);
}
function fieldVal(form, name){
  const el = form.querySelector('[name="'+name+'"]');
  return el ? el.value.trim() : '';
}
function showError(el, msg){
  if(!el) return;
  el.textContent = msg; el.hidden = false;
  el.scrollIntoView({behavior:'smooth', block:'center'});
}
function hideError(el){ if(el) el.hidden = true; }
function openWhatsApp(text){
  const url = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text);
  window.open(url, '_blank', 'noopener');
}
function openEmail(subject, body){
  const url = 'mailto:' + SIS_EMAIL + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  window.location.href = url;
}
function saveRequestFirst(kind){
  if (typeof window.savePneumorestRequest === 'function') {
    return Promise.resolve(window.savePneumorestRequest(kind)).catch(function(){ return { ok: false }; });
  }
  return Promise.resolve({ ok: false, skipped: true });
}
function lines(pairs){
  return pairs.filter(function(p){ return p[1] !== undefined && p[1] !== null && String(p[1]).trim() !== ''; })
    .map(function(p){ return p[0] + p[1]; }).join('\n');
}

// ---- Service request wizard ----
const serviceForm = document.getElementById('serviceForm');
if (serviceForm) {
  const tabs = Array.from(serviceForm.querySelectorAll('.wizard-tab'));
  const panels = Array.from(serviceForm.querySelectorAll('.wizard-panel'));
  const prevBtn = document.getElementById('wizardPrev');
  const nextBtn = document.getElementById('wizardNext');
  const stepLabel = document.getElementById('wizardStepLabel');
  const sendBox = document.getElementById('wizardSend');
  const errEl = document.getElementById('serviceError');
  const specificWrap = document.getElementById('specificDateWrap');
  const specificRadio = document.getElementById('timingSpecificRadio');
  let current = 0;

  function render(){
    tabs.forEach(function(t,i){
      t.classList.toggle('is-active', i === current);
      t.setAttribute('aria-selected', i === current ? 'true' : 'false');
    });
    panels.forEach(function(p,i){ p.classList.toggle('is-active', i === current); });
    prevBtn.hidden = current === 0;
    nextBtn.hidden = current === panels.length - 1;
    stepLabel.textContent = 'خطوة ' + (current + 1) + ' من ' + panels.length;
    sendBox.hidden = current !== panels.length - 1;
  }
  tabs.forEach(function(t){
    t.addEventListener('click', function(){ current = parseInt(t.dataset.tab, 10); hideError(errEl); render(); });
  });
  prevBtn.addEventListener('click', function(){ if(current > 0){ current--; render(); } });
  nextBtn.addEventListener('click', function(){ if(current < panels.length - 1){ current++; render(); } });

  serviceForm.querySelectorAll('input[name="timing"]').forEach(function(r){
    r.addEventListener('change', function(){
      specificWrap.hidden = !(specificRadio && specificRadio.checked);
    });
  });

  function timingText(){
    if (specificRadio && specificRadio.checked) {
      const d = fieldVal(serviceForm, 'specific_date');
      return 'في معاد محدد بتنسيق مسبق مع الفريق' + (d ? ' (' + d.replace('T',' ') + ')' : '');
    }
    const r = serviceForm.querySelector('input[name="timing"]:checked');
    return r ? r.value : '';
  }

  function buildMessage(){
    const services = checkedValues(serviceForm, 'service');
    const problems = checkedValues(serviceForm, 'problem');
    const waSame = serviceForm.querySelector('input[name="whatsapp_same"]');
    const body = lines([
      ['طلب خدمة رعاية تنفسية — Pneumorest\n\n', ''],
      ['الخدمات المطلوبة: ', services.join('، ')],
      ['اسم المريض: ', fieldVal(serviceForm,'patient_name')],
      ['السن: ', fieldVal(serviceForm,'age') ? fieldVal(serviceForm,'age') + ' سنة' : ''],
      ['المشاكل الصحية: ', problems.join('، ')],
      ['التاريخ المرضي: ', fieldVal(serviceForm,'history')],
      ['موعد الخدمة المطلوب: ', timingText()],
      ['ملاحظات الموعد: ', fieldVal(serviceForm,'timing_notes')],
      ['\nبيانات التواصل:\n', ''],
      ['المحافظة / المنطقة: ', fieldVal(serviceForm,'area')],
      ['العنوان: ', fieldVal(serviceForm,'address')],
      ['الاسم للتواصل: ', fieldVal(serviceForm,'contact_name')],
      ['الموبايل: ', fieldVal(serviceForm,'phone')],
      ['عليه واتساب: ', waSame && waSame.checked ? 'نعم، نفس الرقم' : ''],
      ['الإيميل: ', fieldVal(serviceForm,'email')],
      ['ملاحظات إضافية: ', fieldVal(serviceForm,'notes')]
    ]);
    return body;
  }

  function validate(){
    const services = checkedValues(serviceForm, 'service');
    if (!services.length) { current = 0; render(); showError(errEl, 'اختار خدمة واحدة على الأقل من تاب الخدمات.'); return false; }
    if (!fieldVal(serviceForm,'phone')) { current = 3; render(); showError(errEl, 'اكتب رقم موبايل للتواصل في تاب «العنوان وبيانات التواصل».'); return false; }
    hideError(errEl); return true;
  }

  document.getElementById('sendWhatsApp').addEventListener('click', async function(){
    if (!validate()) return;
    await saveRequestFirst('service');
    openWhatsApp(buildMessage());
  });
  document.getElementById('sendEmail').addEventListener('click', async function(){
    if (!validate()) return;
    await saveRequestFirst('service');
    openEmail('طلب خدمة رعاية تنفسية — ' + (fieldVal(serviceForm,'patient_name') || 'Pneumorest'), buildMessage());
  });

  render();
}

// ---- Device form ----
const deviceForm = document.getElementById('deviceForm');
if (deviceForm) {
  const errEl = document.getElementById('deviceError');
  function buildMessage(){
    const types = checkedValues(deviceForm, 'device_type');
    const purposeEl = deviceForm.querySelector('input[name="purpose"]:checked');
    const body = lines([
      ['طلب جهاز — Pneumorest\n\n', ''],
      ['الغرض: ', purposeEl ? purposeEl.value : ''],
      ['نوع الجهاز: ', types.join('، ')],
      ['الموديل المطلوب: ', fieldVal(deviceForm,'model')],
      ['مدة الاحتياج المتوقعة: ', fieldVal(deviceForm,'duration')],
      ['وصفة / إعدادات الطبيب: ', fieldVal(deviceForm,'prescription')],
      ['محتاجه إمتى؟ ', fieldVal(deviceForm,'needed_date')],
      ['المحافظة / المنطقة: ', fieldVal(deviceForm,'area')],
      ['العنوان: ', fieldVal(deviceForm,'address')],
      ['الاسم للتواصل: ', fieldVal(deviceForm,'contact_name')],
      ['الموبايل: ', fieldVal(deviceForm,'phone')],
      ['تفاصيل إضافية: ', fieldVal(deviceForm,'notes')]
    ]);
    return body;
  }
  function validate(){
    const types = checkedValues(deviceForm, 'device_type');
    if (!types.length) { showError(errEl, 'اختار نوع الجهاز المطلوب — أو «غير متأكد — محتاج استشارة».'); return false; }
    if (!fieldVal(deviceForm,'phone')) { showError(errEl, 'اكتب رقم موبايل للتواصل عشان نأكد التوافر والسعر.'); return false; }
    hideError(errEl); return true;
  }
  document.getElementById('deviceWhatsApp').addEventListener('click', async function(){
    if (!validate()) return;
    await saveRequestFirst('device');
    openWhatsApp(buildMessage());
  });
  document.getElementById('deviceEmail').addEventListener('click', async function(){
    if (!validate()) return;
    await saveRequestFirst('device');
    openEmail('طلب جهاز من Pneumorest — ' + (fieldVal(deviceForm,'contact_name') || ''), buildMessage());
  });
}

// ---- Reveal on scroll (guarded; kept for any .reveal content) ----
const revealEls = document.querySelectorAll('.reveal');
if (revealEls.length) {
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(entries => {
      entries.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } });
    }, { threshold: 0.08 });
    revealEls.forEach(el => io.observe(el));
  } else {
    revealEls.forEach(el => el.classList.add('in'));
  }
}

// ---- Mobile menu ----
const menuBtn = document.querySelector('.menu-btn');
const mainNav = document.querySelector('.main-nav');
if (menuBtn && mainNav) {
  menuBtn.addEventListener('click', function(){
    const open = mainNav.classList.toggle('open');
    menuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    menuBtn.setAttribute('aria-label', open ? 'إغلاق القائمة' : 'فتح القائمة');
  });
  mainNav.querySelectorAll('a, button').forEach(function(el){
    el.addEventListener('click', function(){
      mainNav.classList.remove('open');
      menuBtn.setAttribute('aria-expanded', 'false');
      menuBtn.setAttribute('aria-label', 'فتح القائمة');
    });
  });
}

// ---- Emergency tabs (ministry numbers / private ambulance companies) ----
(function(){
  const tabs = Array.from(document.querySelectorAll('[data-emergency-tab]'));
  if (!tabs.length) return;
  const panels = Array.from(document.querySelectorAll('[data-emergency-panel]'));
  function activate(tab, focus){
    tabs.forEach(function(t){
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
      t.tabIndex = active ? 0 : -1;
    });
    panels.forEach(function(panel){
      panel.hidden = panel.id !== tab.getAttribute('data-emergency-tab');
    });
    if (focus) tab.focus();
  }
  tabs.forEach(function(tab, i){
    tab.addEventListener('click', function(){ activate(tab, false); });
    tab.addEventListener('keydown', function(e){
      let next = null;
      if (e.key === 'ArrowLeft') next = tabs[(i + 1) % tabs.length];
      if (e.key === 'ArrowRight') next = tabs[(i - 1 + tabs.length) % tabs.length];
      if (e.key === 'Home') next = tabs[0];
      if (e.key === 'End') next = tabs[tabs.length - 1];
      if (next) { e.preventDefault(); activate(next, true); }
    });
  });
  if (location.hash === '#private-ambulance') {
    const priv = tabs.find(function(t){ return t.getAttribute('data-emergency-tab') === 'panel-private'; });
    if (priv) activate(priv, false);
  }
})();
