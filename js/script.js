// Footer year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();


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

  function validate(){
    const services = checkedValues(serviceForm, 'service');
    if (!services.length) { current = 0; render(); showError(errEl, 'اختار خدمة واحدة على الأقل من تاب الخدمات.'); return false; }
    if (!fieldVal(serviceForm,'phone')) { current = 3; render(); showError(errEl, 'اكتب رقم موبايل للتواصل في تاب «العنوان وبيانات التواصل».'); return false; }
    hideError(errEl); return true;
  }

  window.PneumorestValidate = window.PneumorestValidate || {};
  window.PneumorestValidate.service = validate;

  render();
}

// ---- Device form ----
const deviceForm = document.getElementById('deviceForm');
if (deviceForm) {
  const errEl = document.getElementById('deviceError');
  function validate(){
    const types = checkedValues(deviceForm, 'device_type');
    if (!types.length) { showError(errEl, 'اختار نوع الجهاز المطلوب — أو «غير متأكد — محتاج استشارة».'); return false; }
    if (!fieldVal(deviceForm,'phone')) { showError(errEl, 'اكتب رقم موبايل للتواصل عشان نأكد التوافر والسعر.'); return false; }
    hideError(errEl); return true;
  }
  window.PneumorestValidate = window.PneumorestValidate || {};
  window.PneumorestValidate.device = validate;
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
