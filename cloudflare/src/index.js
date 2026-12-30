// Pneumorest requests Worker (Cloudflare Workers + D1).
//
// Public:  POST /api/orders        insert-only, validated. No reads.
// After a successful insert only, the Worker (not the front-end) sends a
// team notification with the order summary: email via Resend when the
// RESEND_API_KEY secret is set, and WhatsApp via the official WhatsApp
// Cloud API when its secrets are set. Providers are dormant until
// configured; notification failure never undoes the saved order.
// Team:    GET  /api/admin/orders  list latest requests (auth required)
//          PATCH /api/admin/orders/:id  update status + follow-up notes
//          GET  /api/admin/me      auth check
// Auth for /api/admin/* (either is enough):
//   * Authorization: Bearer <TEAM_ACCESS_TOKEN>  (Worker secret, never in frontend)
//   * Cloudflare Access: Cf-Access-Authenticated-User-Email header whose
//     email is listed in env TEAM_EMAILS (comma separated). This is the
//     per-member path: add emails there + in the Access policy later.
//
// No server secret is exposed to the front-end. The front-end only
// knows this Worker's public URL.

const ALLOWED_ORIGINS = [
  'https://sis-labs-eg.github.io',
  'http://localhost:8000',
  'http://127.0.0.1:8000',
];
const STATUSES = ['new', 'contacted', 'in_progress', 'waiting', 'done', 'cancelled'];

function corsHeaders(req) {
  const origin = req.headers.get('Origin') || '';
  const allowed = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    'Access-Control-Allow-Origin': allowed,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}
function json(req, status, body) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) },
  });
}
function str(v, max) {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  if (!s) return null;
  return s.slice(0, max || 2000);
}
function strList(v) {
  if (!Array.isArray(v)) return [];
  return v.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim().slice(0, 200)).slice(0, 30);
}
function intOrNull(v) {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n >= 0 && n <= 130 ? n : null;
}
function timingSafeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function teamEmails(env) {
  return String(env.TEAM_EMAILS || 'sis.support.eg@gmail.com')
    .split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
}
function adminAuth(req, env) {
  // Cloudflare Access path (per-member email, no shared password).
  const accessEmail = (req.headers.get('Cf-Access-Authenticated-User-Email') || '').toLowerCase();
  if (accessEmail && teamEmails(env).includes(accessEmail)) {
    return { ok: true, by: accessEmail, via: 'access' };
  }
  // Team access key path (current hidden login on the static team page).
  const auth = req.headers.get('Authorization') || '';
  const m = auth.match(/^Bearer\s+(.+)$/i);
  if (m && env.TEAM_ACCESS_TOKEN && timingSafeEqual(m[1].trim(), String(env.TEAM_ACCESS_TOKEN))) {
    return { ok: true, by: 'team', via: 'token' };
  }
  return { ok: false };
}

async function handleInsert(req, env) {
  let body;
  try { body = await req.json(); } catch { return json(req, 400, { ok: false, error: 'invalid_json' }); }
  if (!body || typeof body !== 'object') return json(req, 400, { ok: false, error: 'invalid_body' });
  // Honeypot: real forms never send _hp. Bots that fill every field get a fake success.
  if (body._hp) return json(req, 200, { ok: true, id: null });
  const kind = body.kind === 'device' ? 'device' : 'service';
  const phone = str(body.phone, 40);
  if (!phone) return json(req, 400, { ok: false, error: 'phone_required' });
  // Light abuse guard: at most 30 inserts in the last minute (global).
  try {
    const since = new Date(Date.now() - 60000).toISOString();
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM requests WHERE created_at >= ?').bind(since).first();
    if (c && Number(c.n) > 30) return json(req, 429, { ok: false, error: 'rate_limited' });
  } catch { /* guard is best-effort */ }

  const now = new Date().toISOString();
  const id = crypto.randomUUID();
  const clean = {
    contact_name: str(body.contact_name, 120),
    phone,
    email: str(body.email, 160),
    area: str(body.area, 120),
    address: str(body.address, 500),
    notes: str(body.notes, 2000),
    source_page: str(body.source_page, 120),
  };
  let row;
  if (kind === 'service') {
    row = {
      ...clean,
      services: JSON.stringify(strList(body.services)),
      problems: JSON.stringify(strList(body.problems)),
      patient_name: str(body.patient_name, 120),
      age: intOrNull(body.age),
      medical_history: str(body.medical_history, 2000),
      timing: str(body.timing, 200),
      specific_date: str(body.specific_date, 60),
      timing_notes: str(body.timing_notes, 1000),
      whatsapp_same: body.whatsapp_same ? 1 : 0,
      purpose: null, device_types: '[]', model: null, duration: null, prescription: null, needed_date: null,
    };
  } else {
    row = {
      ...clean,
      services: '[]', problems: '[]', patient_name: null, age: null,
      medical_history: null, timing: null, specific_date: null, timing_notes: null, whatsapp_same: 0,
      purpose: str(body.purpose, 60),
      device_types: JSON.stringify(strList(body.device_types)),
      model: str(body.model, 200),
      duration: str(body.duration, 200),
      prescription: str(body.prescription, 2000),
      needed_date: str(body.needed_date, 60),
    };
  }
  const details = (body.details && typeof body.details === 'object') ? JSON.stringify(body.details).slice(0, 8000) : '{}';
  await env.DB.prepare(
    `INSERT INTO requests
     (id, kind, created_at, updated_at, status, followup_notes, updated_by,
      contact_name, phone, email, area, address, notes, source_page,
      services, problems, patient_name, age, medical_history, timing,
      specific_date, timing_notes, whatsapp_same, purpose, device_types,
      model, duration, prescription, needed_date, details)
     VALUES (?, ?, ?, ?, 'new', NULL, NULL,
      ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
      ?, ?, ?, ?, ?)`
  ).bind(
    id, kind, now, now,
    row.contact_name, row.phone, row.email, row.area, row.address, row.notes, row.source_page,
    row.services, row.problems, row.patient_name, row.age, row.medical_history, row.timing,
    row.specific_date, row.timing_notes, row.whatsapp_same, row.purpose, row.device_types,
    row.model, row.duration, row.prescription, row.needed_date, details
  ).run();
  const summary = orderSummary({ id, kind, ...row }, now);
  const notified = {
    email: await notifyEmail(env, summary),
    whatsapp: await notifyWhatsApp(env, summary),
  };
  return json(req, 201, { ok: true, id, notified });
}

function listText(v) {
  try {
    const a = JSON.parse(v || '[]');
    return Array.isArray(a) ? a.filter(Boolean).join('، ') : '';
  } catch { return ''; }
}
function orderSummary(row, now) {
  const title = row.kind === 'device'
    ? 'طلب جهاز جديد — Pneumorest'
    : 'طلب خدمة رعاية تنفسية جديد — Pneumorest';
  const lines = [title, ''];
  const add = (label, value) => {
    const v = value === null || value === undefined ? '' : String(value).trim();
    if (v) lines.push(label + ': ' + v);
  };
  add('رقم الطلب', row.id);
  add('وقت الطلب (UTC)', now);
  if (row.kind === 'device') {
    add('الغرض', row.purpose);
    add('نوع الجهاز', listText(row.device_types));
    add('الموديل المطلوب', row.model);
    add('مدة الاحتياج المتوقعة', row.duration);
    add('وصفة / إعدادات الطبيب', row.prescription);
    add('محتاجه إمتى', row.needed_date);
  } else {
    add('الخدمات المطلوبة', listText(row.services));
    add('اسم المريض', row.patient_name);
    add('السن', row.age === null || row.age === undefined ? '' : row.age + ' سنة');
    add('المشاكل الصحية', listText(row.problems));
    add('التاريخ المرضي', row.medical_history);
    add('الموعد المطلوب', row.timing);
    add('تاريخ الموعد المحدد', row.specific_date);
    add('ملاحظات الموعد', row.timing_notes);
    add('الموبايل عليه واتساب', row.whatsapp_same ? 'نعم، نفس الرقم' : '');
  }
  lines.push('', 'بيانات التواصل:');
  add('الاسم للتواصل', row.contact_name);
  add('الموبايل', row.phone);
  add('الإيميل', row.email);
  add('المحافظة / المنطقة', row.area);
  add('العنوان', row.address);
  add('ملاحظات إضافية', row.notes);
  return { title, text: lines.join('\n') };
}

async function notifyEmail(env, summary) {
  if (!env.RESEND_API_KEY) return 'not_configured';
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + String(env.RESEND_API_KEY),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: String(env.NOTIFY_FROM_EMAIL || 'Pneumorest <onboarding@resend.dev>'),
        to: [String(env.NOTIFY_TO_EMAIL || 'sis.support.eg@gmail.com')],
        subject: summary.title,
        text: summary.text,
      }),
    });
    if (!res.ok) console.log('notify email failed status=' + res.status);
    return res.ok ? 'sent' : 'failed';
  } catch (e) {
    console.log('notify email error ' + (e && e.message ? e.message : 'unknown'));
    return 'failed';
  }
}

async function notifyWhatsApp(env, summary) {
  if (!env.WHATSAPP_TOKEN || !env.WHATSAPP_PHONE_NUMBER_ID) return 'not_configured';
  const to = String(env.WHATSAPP_TO || '201557899909').replace(/\D/g, '');
  let payload;
  if (env.WHATSAPP_TEMPLATE_NAME) {
    payload = {
      messaging_product: 'whatsapp', to, type: 'template',
      template: {
        name: String(env.WHATSAPP_TEMPLATE_NAME),
        language: { code: String(env.WHATSAPP_TEMPLATE_LANG || 'ar') },
        components: [{ type: 'body', parameters: [{ type: 'text', text: summary.text.slice(0, 900) }] }],
      },
    };
  } else {
    payload = {
      messaging_product: 'whatsapp', to, type: 'text',
      text: { body: summary.text.slice(0, 4000) },
    };
  }
  try {
    const res = await fetch(
      'https://graph.facebook.com/v21.0/' + encodeURIComponent(String(env.WHATSAPP_PHONE_NUMBER_ID)) + '/messages',
      {
        method: 'POST',
        headers: {
          'Authorization': 'Bearer ' + String(env.WHATSAPP_TOKEN),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      }
    );
    if (!res.ok) console.log('notify whatsapp failed status=' + res.status);
    return res.ok ? 'sent' : 'failed';
  } catch (e) {
    console.log('notify whatsapp error ' + (e && e.message ? e.message : 'unknown'));
    return 'failed';
  }
}

function parseRow(r) {
  if (!r) return r;
  const out = { ...r, whatsapp_same: !!r.whatsapp_same };
  for (const k of ['services', 'problems', 'device_types', 'details']) {
    try { out[k] = JSON.parse(r[k] || (k === 'details' ? '{}' : '[]')); } catch { out[k] = k === 'details' ? {} : []; }
  }
  return out;
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(req) });
    }
    if (path === '/health' || path === '/') {
      return json(req, 200, { ok: true, service: 'pneumorest-requests' });
    }
    if (path === '/api/orders') {
      if (req.method !== 'POST') return json(req, 405, { ok: false, error: 'method_not_allowed' });
      try { return await handleInsert(req, env); }
      catch (e) { return json(req, 500, { ok: false, error: 'server_error' }); }
    }
    if (path === '/api/admin/me') {
      const a = adminAuth(req, env);
      if (!a.ok) return json(req, 401, { ok: false, error: 'team_auth_required' });
      return json(req, 200, { ok: true, by: a.by, via: a.via });
    }
    if (path === '/api/admin/orders') {
      const a = adminAuth(req, env);
      if (!a.ok) return json(req, 401, { ok: false, error: 'team_auth_required' });
      if (req.method !== 'GET') return json(req, 405, { ok: false, error: 'method_not_allowed' });
      const { results } = await env.DB.prepare(
        'SELECT * FROM requests ORDER BY created_at DESC LIMIT 200'
      ).all();
      return json(req, 200, { ok: true, orders: (results || []).map(parseRow) });
    }
    const m = path.match(/^\/api\/admin\/orders\/([0-9a-fA-F-]{36})$/);
    if (m) {
      const a = adminAuth(req, env);
      if (!a.ok) return json(req, 401, { ok: false, error: 'team_auth_required' });
      if (req.method !== 'PATCH') return json(req, 405, { ok: false, error: 'method_not_allowed' });
      let body;
      try { body = await req.json(); } catch { return json(req, 400, { ok: false, error: 'invalid_json' }); }
      if (!STATUSES.includes(body.status)) return json(req, 400, { ok: false, error: 'invalid_status' });
      const now = new Date().toISOString();
      const res = await env.DB.prepare(
        'UPDATE requests SET status = ?, followup_notes = ?, updated_at = ?, updated_by = ? WHERE id = ?'
      ).bind(body.status, str(body.followup_notes, 4000), now, a.by, m[1]).run();
      if (!res.meta || res.meta.changes === 0) return json(req, 404, { ok: false, error: 'not_found' });
      return json(req, 200, { ok: true, updated_at: now, updated_by: a.by });
    }
    return json(req, 404, { ok: false, error: 'not_found' });
  },
};
