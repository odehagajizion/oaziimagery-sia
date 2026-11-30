// Contact · OAZI IMAGERY

// Enquiries go into SIA through app.oaziimagery.org, which passes them to
// SIA's submit-enquiry function (spam checks, storing the enquiry, and the
// confirmation and admin emails). Going through our own domain matters:
// some networks can't reach Supabase's address directly. Local previews post
// to the local SIA app instead.
const LOCAL = typeof location !== 'undefined' && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const ENQUIRY_ENDPOINT = LOCAL
  ? 'http://localhost:3000/api/public/enquiry'
  : 'https://app.oaziimagery.org/api/public/enquiry';
// If no answer comes back in this time, show an error instead of waiting.
const SEND_TIMEOUT_MS = 25000;
const FAILED = "Sorry, your message didn't send. Please try again, or email info@oaziimagery.org.";

// Cloudflare Turnstile: an invisible "not a robot" check run when the visitor
// presses Send. It shows a checkbox only when Cloudflare isn't sure. The
// widget lives outside the page's re-rendered area, so picking a day or time
// doesn't reset it. Local previews use Cloudflare's always-pass test key.
// Leave TURNSTILE_SITE_KEY empty to send without the check.
// Paused on the live site: Send stopped working for visitors with the real
// key (30 Nov 2026). Site key to restore once fixed: 0x4AAAAAAGZ6amKVgy6V4KYx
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

function turnstileToken() {
  if (!TURNSTILE_SITE_KEY) return Promise.resolve('');
  const timeout = new Promise((resolve) => setTimeout(() => resolve(''), TURNSTILE_WAIT_MS));
  return Promise.race([askTurnstile(), timeout]).catch(() => '');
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

export default (DCLogic) =>
class Component extends DCLogic {
  constructor(props) { super(props); this.state = { picked: ['film'], sent: false, sending: false, error: '', dayIdx: 0, time: '11:00' }; }
  renderVals() {
    const s = this.state;
    const opts = [['strategy', 'Communications strategy'], ['advisory', 'Communications advisory'], ['film', 'Documentary or brand film'], ['campaign', 'Campaign delivery'], ['digital', 'Digital content'], ['photo', 'Photography'], ['training', 'Training'], ['other', 'Something else']];
    const days = [];
    const d0 = new Date(); d0.setDate(d0.getDate() + 1);
    while (days.length < 6) { if (d0.getDay() !== 0 && d0.getDay() !== 6) days.push(new Date(d0)); d0.setDate(d0.getDate() + 1); }
    const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const sel = days[s.dayIdx] || days[0];
    const pad = (n) => String(n).padStart(2, '0');
    const pill = (on) => ({ bg: on ? '#2B2D2F' : '#FFFFFF', fg: on ? '#F4EFE9' : '#2B2D2F', border: on ? '#2B2D2F' : '#CFC5B8', checked: on ? 'true' : 'false' });

    const send = (e) => {
      e.preventDefault();
      if (s.sending) return;
      const fields = new URLSearchParams(new FormData(e.target));
      // Check the form here rather than with the browser's own pop-ups, which
      // are easy to miss on a phone (some phone browsers show nothing).
      const missing = [];
      if (!(fields.get('name') || '').trim()) missing.push('your name');
      if (!(fields.get('organisation') || '').trim()) missing.push('your organisation');
      const email = (fields.get('email') || '').trim();
      if (!email) missing.push('your email address');
      else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) missing.push('a valid email address (like name@example.org)');
      if (!(fields.get('message') || '').trim()) missing.push('a few words about your story');
      if (missing.length) {
        const last = missing.pop();
        this.setState({ error: 'Please add ' + (missing.length ? missing.join(', ') + ' and ' : '') + last + '.' });
        return;
      }
      fields.set('email', email);
      this.setState({ sending: true, error: '' });
      turnstileToken()
        .then((token) => {
          if (token) fields.set('cf-turnstile-response', token);
          const stop = new AbortController();
          setTimeout(() => stop.abort(), SEND_TIMEOUT_MS);
          return fetch(ENQUIRY_ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: fields.toString(), signal: stop.signal });
        })
        .then((r) => r.json().catch(() => ({})).then((data) => {
          if (r.ok && data.ok) return this.setState({ sent: true, sending: false });
          // The server explains what to fix (a missing field, or a repeat).
          this.setState({ sending: false, error: typeof data.error === 'string' ? data.error : FAILED });
        }))
        .catch(() => this.setState({ sending: false, error: FAILED }));
    };

    return {
      days: days.map((d, i) => Object.assign({ dow: DOW[d.getDay()], day: String(d.getDate()), mon: MON[d.getMonth()], pick: () => this.setState({ dayIdx: i }) }, pill(i === s.dayIdx))),
      times: ['10:00', '11:00', '14:00', '16:00'].map((t) => Object.assign({ label: t, pick: () => this.setState({ time: t }) }, pill(t === s.time))),
      slotText: DOW[sel.getDay()] + ' ' + sel.getDate() + ' ' + MON[sel.getMonth()] + ' at ' + s.time,
      slotIso: `${sel.getFullYear()}-${pad(sel.getMonth() + 1)}-${pad(sel.getDate())}T${s.time}`,
      servicesText: opts.filter(([id]) => s.picked.indexOf(id) >= 0).map(([, label]) => label).join(', '),
      services: opts.map(([id, label]) => {
        const on = s.picked.indexOf(id) >= 0;
        return { label, pressed: on ? 'true' : 'false',
          toggle: () => this.setState({ picked: on ? s.picked.filter((x) => x !== id) : s.picked.concat(id) }),
          bg: on ? '#2B2D2F' : '#FFFFFF', fg: on ? '#F4EFE9' : '#2B2D2F', border: on ? '#2B2D2F' : '#CFC5B8' };
      }),
      sent: s.sent,
      notSent: !s.sent,
      sending: s.sending,
      error: s.error,
      submitLabel: s.sending ? 'Sending…' : 'Start a conversation →',
      send,
      reset: () => this.setState({ sent: false, error: '' })
    };
  }
}
;
