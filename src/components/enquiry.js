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

// Cloudflare Turnstile: an invisible "not a robot" check run when the visitor
// presses Send. It shows a checkbox only when Cloudflare isn't sure. The
// widget lives outside the page's re-rendered area, so state changes don't
// reset it. Local previews use Cloudflare's always-pass test key.
// Leave TURNSTILE_SITE_KEY empty to send without the check.
// Paused on the live site (30 Nov 2026): with this key Cloudflare never
// returned a token for real visitors (SIA logged "no token" every time), so
// each send waited 12 seconds for nothing. Likely the widget's set-up in
// Cloudflare. Site key to restore once fixed: 0x4AAAAAAGZ6amKVgy6V4KYx
const TURNSTILE_SITE_KEY = LOCAL ? '1x00000000000000000000AA' : '';
// Never let the check hold up Send for long. If it fails or stalls, the form
// is sent without a token and SIA decides whether to accept it.
const TURNSTILE_WAIT_MS = 12000;
let turnstile = null; // { id, pending }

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

function askTurnstile() {
  return loadTurnstile().then((ts) => new Promise((resolve, reject) => {
    if (!turnstile) {
      const box = document.createElement('div');
      box.id = 'turnstile-box';
      box.setAttribute('style', 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:50');
      document.body.appendChild(box);
      turnstile = { id: null, pending: null };
      turnstile.id = ts.render(box, {
        sitekey: TURNSTILE_SITE_KEY,
        execution: 'execute',
        appearance: 'interaction-only',
        callback: (token) => { const p = turnstile.pending; turnstile.pending = null; if (p) p.resolve(token); },
        'error-callback': () => { const p = turnstile.pending; turnstile.pending = null; if (p) p.reject(new Error('turnstile')); },
      });
    }
    turnstile.pending = { resolve, reject };
    ts.reset(turnstile.id);
    ts.execute(turnstile.id);
  }));
}

function turnstileToken() {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve('');
  const timeout = new Promise((resolve) => setTimeout(() => resolve(''), TURNSTILE_WAIT_MS));
  return Promise.race([askTurnstile(), timeout]).catch(() => '');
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
