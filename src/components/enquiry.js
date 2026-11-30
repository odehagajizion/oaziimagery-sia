// Shared by the enquiry forms on the home page and the contact page.
//
// Enquiries go into SIA through app.oaziimagery.org, which passes them to
// SIA's submit-enquiry function (spam checks, storing the enquiry, and the
// confirmation and admin emails). Going through our own domain matters:
// some networks can't reach Supabase's address directly. Local previews post
// to the local SIA app instead.
const LOCAL = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
export const ENQUIRY_ENDPOINT = LOCAL
  ? 'http://localhost:3000/api/public/enquiry'
  : 'https://app.oaziimagery.org/api/public/enquiry';
// If no answer comes back in this time, show an error instead of waiting.
const SEND_TIMEOUT_MS = 25000;
export const FAILED = "Sorry, your message didn't send. Please try again, or email info@oaziimagery.org.";

// Cloudflare Turnstile: an invisible "not a robot" check. It starts as soon
// as the visitor begins filling in the form, so its result is usually ready
// by the time they press Send (a token stays valid for 5 minutes). It shows a
// checkbox only when Cloudflare isn't sure. The widget lives outside the
// page's re-rendered area, so state changes don't reset it. A check that is
// still running is never reset; a token is used once, then a fresh check
// starts. Local previews use Cloudflare's always-pass test key.
// Leave TURNSTILE_SITE_KEY empty to send without the check.
const TURNSTILE_SITE_KEY = LOCAL ? '1x00000000000000000000AA' : '0x4AAAAAAGZ6amKVgy6V4KYx';
// Never let the check hold up Send for long. If it fails or stalls, the form
// is sent without a token and SIA decides whether to accept it.
const TURNSTILE_WAIT_MS = 15000;
const TOKEN_LIFE_MS = 4 * 60 * 1000;

let widget = null;   // Turnstile widget id, once rendered
let check = null;    // { promise, resolve, reject, startedAt, token }

function loadTurnstile() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => reject(new Error('turnstile'));
    document.head.appendChild(s);
  });
}

// Starts a check unless one is running or a fresh token is waiting.
function startCheck() {
  if (!TURNSTILE_SITE_KEY) return;
  if (check && (check.token === null || Date.now() - check.startedAt < TOKEN_LIFE_MS)) return;
  const c = { startedAt: Date.now(), token: null };
  c.promise = new Promise((resolve, reject) => { c.resolve = resolve; c.reject = reject; });
  c.promise.catch(() => {});
  check = c;
  loadTurnstile().then((ts) => {
    if (widget === null) {
      const box = document.createElement('div');
      box.id = 'turnstile-box';
      box.setAttribute('style', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50');
      document.body.appendChild(box);
      widget = ts.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        execution: 'execute',
        appearance: 'interaction-only',
        callback: (token) => { if (check) { check.token = token; check.resolve(token); } },
        'error-callback': () => { if (check) { const failed = check; check = null; failed.reject(new Error('turnstile')); } return true; },
        'expired-callback': () => { check = null; },
      });
    } else {
      ts.reset(widget);
    }
    ts.execute(widget);
  }).catch(() => { if (check === c) { check = null; c.reject(new Error('turnstile')); } });
}

// The token for this send ('' if there is none in time). Each token is used
// once, so the next send starts a fresh check.
function turnstileToken() {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve('');
  startCheck();
  const c = check;
  if (!c) return Promise.resolve('');
  const timeout = new Promise((resolve) => setTimeout(() => resolve(''), TURNSTILE_WAIT_MS));
  return Promise.race([c.promise, timeout]).catch(() => '').then((token) => {
    if (token && check === c) check = null; // used: next send gets a new one
    return token;
  });
}

// Start the check when the visitor first touches an enquiry form.
if (typeof document !== 'undefined' && TURNSTILE_SITE_KEY) {
  document.addEventListener('focusin', (e) => {
    if (e.target && e.target.closest && e.target.closest('form[name^="enquiry"]')) startCheck();
  });
}

// Checks the form here rather than with the browser's own pop-ups, which are
// easy to miss on a phone (some phone browsers show nothing). Returns a
// message listing what's missing, or '' when the form is complete.
export function checkEnquiry(fields) {
  const missing = [];
  if (!(fields.get('name') || '').trim()) missing.push('your name');
  if (!(fields.get('organisation') || '').trim()) missing.push('your organisation');
  const email = (fields.get('email') || '').trim();
  if (!email) missing.push('your email address');
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) missing.push('a valid email address (like name@example.org)');
  if (!(fields.get('message') || '').trim()) missing.push('a few words about your project');
  if (!missing.length) return '';
  const last = missing.pop();
  return 'Please add ' + (missing.length ? missing.join(', ') + ' and ' : '') + last + '.';
}

// Sends the form. Resolves to { ok: true } or { ok: false, error }.
export function sendEnquiry(fields) {
  fields.set('email', (fields.get('email') || '').trim());
  return turnstileToken()
    .then((token) => {
      if (token) fields.set('cf-turnstile-response', token);
      const stop = new AbortController();
      setTimeout(() => stop.abort(), SEND_TIMEOUT_MS);
      return fetch(ENQUIRY_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: fields.toString(), signal: stop.signal });
    })
    .then((r) => r.json().catch(() => ({})).then((data) => {
      if (r.ok && data.ok) return { ok: true };
      // The server explains what to fix (a missing field, or a repeat).
      return { ok: false, error: typeof data.error === 'string' ? data.error : FAILED };
    }))
    .catch(() => ({ ok: false, error: FAILED }));
}

// The submit handler both forms use. `self` is the page component.
export function submitHandler(self) {
  return (e) => {
    e.preventDefault();
    if (self.state.sending) return;
    const fields = new URLSearchParams(new FormData(e.target));
    const problem = checkEnquiry(fields);
    if (problem) return self.setState({ error: problem });
    self.setState({ sending: true, error: '' });
    sendEnquiry(fields).then((r) => self.setState(r.ok ? { sent: true, sending: false } : { sending: false, error: r.error }));
  };
}
