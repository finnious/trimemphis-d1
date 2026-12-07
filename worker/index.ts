/**
 * TriMemphis Cloudflare Worker
 *
 * - Serves the static Astro build (./dist) through the ASSETS binding.
 * - Handles form posts at /api/contact (replaces the WordPress/Divi contact forms).
 *     • Every valid submission is saved to the SUBMISSIONS KV namespace.
 *     • If a SEND_EMAIL binding + FORM_TO/FORM_FROM vars are configured, it is also emailed.
 *     • If TURNSTILE_SECRET is set, a Cloudflare Turnstile token is required.
 * - GET /api/submissions?token=ADMIN_TOKEN returns saved submissions as CSV (or JSON with &format=json).
 * - Old WordPress-only URLs 301-redirect to the home page.
 * - While NOINDEX = "true", every response carries X-Robots-Tag: noindex, nofollow.
 */

interface Env {
  ASSETS: Fetcher;
  SUBMISSIONS?: KVNamespace;
  SEND_EMAIL?: SendEmail;
  FORM_TO?: string;
  FORM_FROM?: string;
  TURNSTILE_SECRET?: string;
  ADMIN_TOKEN?: string;
  NOINDEX?: string;
}

type Submission = {
  id: string;
  form: string;
  name: string;
  email: string;
  phone: string;
  goal: string;
  message: string;
  page: string;
  submittedAt: string;
  ip: string;
  userAgent: string;
};

const MAX = { name: 120, email: 200, phone: 40, goal: 80, message: 5000, page: 300, form: 40 };

// Old WordPress URLs that no longer exist in the redesign.
const REDIRECTS: Record<string, string> = {
  '/tri-memphis/': '/',
  '/hello-world/': '/',
  '/category/uncategorized/': '/',
  '/author/finadmin/': '/',
};

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    let response: Response;

    const target = REDIRECTS[url.pathname] ?? REDIRECTS[url.pathname + '/'];
    if (target) {
      response = Response.redirect(new URL(target, url).toString(), 301);
    } else if (url.pathname === '/api/contact') {
      response = await handleContact(request, env, ctx);
    } else if (url.pathname === '/api/submissions') {
      response = await listSubmissions(request, env);
    } else {
      response = await env.ASSETS.fetch(request);
    }

    if (env.NOINDEX === 'true') {
      response = new Response(response.body, response);
      response.headers.set('X-Robots-Tag', 'noindex, nofollow');
    }
    return response;
  },
} satisfies ExportedHandler<Env>;

async function handleContact(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  if (request.method !== 'POST') {
    return json({ ok: false, error: 'Method not allowed' }, 405, { Allow: 'POST' });
  }

  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  let data: Record<string, string> = {};
  try {
    const type = request.headers.get('content-type') || '';
    if (type.includes('application/json')) {
      data = (await request.json()) as Record<string, string>;
    } else {
      const fd = await request.formData();
      fd.forEach((v, k) => { if (typeof v === 'string') data[k] = v; });
    }
  } catch {
    return reply(wantsJson, 400, 'Could not read the form.', request);
  }

  const field = (k: keyof typeof MAX) => String(data[k] ?? '').trim().slice(0, MAX[k]);

  // Honeypot: real people never fill this hidden field. Pretend success for bots.
  if (String(data.company_website ?? '').trim() !== '') {
    return reply(wantsJson, 200, 'Thanks!', request);
  }

  const sub: Submission = {
    id: crypto.randomUUID(),
    form: field('form') || 'contact',
    name: field('name'),
    email: field('email'),
    phone: field('phone'),
    goal: field('goal'),
    message: field('message'),
    page: field('page') || request.headers.get('referer') || '',
    submittedAt: new Date().toISOString(),
    ip: request.headers.get('cf-connecting-ip') || '',
    userAgent: (request.headers.get('user-agent') || '').slice(0, 300),
  };

  if (!sub.name && sub.form !== 'newsletter') {
    return reply(wantsJson, 422, 'Please enter your name.', request);
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(sub.email)) {
    return reply(wantsJson, 422, 'Please enter a valid email address.', request);
  }

  if (env.TURNSTILE_SECRET) {
    const token = String(data['cf-turnstile-response'] ?? '');
    const ok = await verifyTurnstile(token, env.TURNSTILE_SECRET, sub.ip);
    if (!ok) return reply(wantsJson, 403, 'Spam check failed. Please try again.', request);
  }

  if (env.SUBMISSIONS) {
    await env.SUBMISSIONS.put(`sub:${sub.submittedAt}:${sub.id}`, JSON.stringify(sub));
  } else {
    console.warn('SUBMISSIONS KV binding missing; submission only logged', JSON.stringify(sub));
  }

  if (env.SEND_EMAIL && env.FORM_TO && env.FORM_FROM) {
    ctx.waitUntil(sendNotification(env, sub).catch((e) => console.error('Email failed', e)));
  }

  return reply(wantsJson, 200, 'Thanks! Your message has been sent.', request);
}

async function verifyTurnstile(token: string, secret: string, ip: string): Promise<boolean> {
  if (!token) return false;
  const body = new FormData();
  body.append('secret', secret);
  body.append('response', token);
  if (ip) body.append('remoteip', ip);
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
  const out = (await r.json()) as { success?: boolean };
  return !!out.success;
}

async function sendNotification(env: Env, sub: Submission) {
  const subject = `New ${sub.form} form submission – ${sub.name || sub.email}`;
  const text = [
    `Form: ${sub.form}`,
    `Name: ${sub.name}`,
    `Email: ${sub.email}`,
    `Phone: ${sub.phone}`,
    `Goal: ${sub.goal}`,
    `Page: ${sub.page}`,
    `Submitted: ${sub.submittedAt}`,
    '',
    sub.message,
  ].join('\n');
  const raw = [
    `From: TriMemphis Website <${env.FORM_FROM}>`,
    `To: <${env.FORM_TO}>`,
    `Reply-To: <${sub.email}>`,
    `Subject: ${subject.replace(/[\r\n]/g, ' ')}`,
    `Message-ID: <${sub.id}@${env.FORM_FROM!.split('@')[1]}>`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    text,
  ].join('\r\n');
  // @ts-ignore EmailMessage is provided by the Workers runtime
  const { EmailMessage } = await import('cloudflare:email');
  await env.SEND_EMAIL!.send(new EmailMessage(env.FORM_FROM!, env.FORM_TO!, raw));
}

async function listSubmissions(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get('token') || request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!env.ADMIN_TOKEN || token !== env.ADMIN_TOKEN) return json({ ok: false, error: 'Unauthorized' }, 401);
  if (!env.SUBMISSIONS) return json({ ok: false, error: 'No SUBMISSIONS KV binding' }, 500);

  const rows: Submission[] = [];
  let cursor: string | undefined;
  do {
    const page = await env.SUBMISSIONS.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      const v = await env.SUBMISSIONS.get(k.name);
      if (v) rows.push(JSON.parse(v));
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  rows.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

  if (url.searchParams.get('format') === 'json') return json({ ok: true, count: rows.length, rows });
  const cols: (keyof Submission)[] = ['submittedAt', 'form', 'name', 'email', 'phone', 'goal', 'message', 'page'];
  const esc = (s: string) => `"${String(s ?? '').replace(/"/g, '""')}"`;
  const csv = [cols.join(','), ...rows.map((r) => cols.map((c) => esc(r[c])).join(','))].join('\n');
  return new Response(csv, {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="trimemphis-submissions.csv"' },
  });
}

function reply(wantsJson: boolean, status: number, message: string, request: Request): Response {
  if (wantsJson) return json({ ok: status < 300, message }, status);
  // No-JS fallback: send the visitor to the thank-you page (or back with an error flag).
  const dest = new URL(status < 300 ? '/thank-you/' : request.headers.get('referer') || '/', request.url);
  if (status >= 300) dest.searchParams.set('form_error', message);
  return Response.redirect(dest.toString(), 303);
}

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers },
  });
}
