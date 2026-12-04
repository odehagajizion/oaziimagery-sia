// Contact · OAZI IMAGERY

// Sending, checking and spam protection are shared with the home page form.
import { submitHandler } from './enquiry.js';

// Technology projects (Digital Solutions). Links such as
// /contact/?interest=web preselect one; ?interest=digital-solutions starts
// with no choice made so the visitor picks.
const TECH = [['web', 'Website development'], ['systems', 'Business systems'], ['platforms', 'Custom platforms'], ['automation', 'Automation and integrations'], ['software', 'Software and SaaS development'], ['tech', 'Other technology project']];
function initialPicks() {
  const interest = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('interest') : null;
  if (interest === 'digital-solutions') return [];
  if (TECH.some(([id]) => id === interest)) return [interest];
  return ['film'];
}

export default (DCLogic) =>
class Component extends DCLogic {
  constructor(props) { super(props); this.state = { picked: initialPicks(), sent: false, sending: false, error: '', dayIdx: 0, time: '11:00' }; }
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

    const send = submitHandler(this);
    const choice = ([id, label]) => {
      const on = s.picked.indexOf(id) >= 0;
      return { label, pressed: on ? 'true' : 'false',
        toggle: () => this.setState({ picked: on ? s.picked.filter((x) => x !== id) : s.picked.concat(id) }),
        bg: on ? '#2B2D2F' : '#FFFFFF', fg: on ? '#F4EFE9' : '#2B2D2F', border: on ? '#2B2D2F' : '#CFC5B8' };
    };

    return {
      days: days.map((d, i) => Object.assign({ dow: DOW[d.getDay()], day: String(d.getDate()), mon: MON[d.getMonth()], pick: () => this.setState({ dayIdx: i }) }, pill(i === s.dayIdx))),
      times: ['10:00', '11:00', '14:00', '16:00'].map((t) => Object.assign({ label: t, pick: () => this.setState({ time: t }) }, pill(t === s.time))),
      slotText: DOW[sel.getDay()] + ' ' + sel.getDate() + ' ' + MON[sel.getMonth()] + ' at ' + s.time,
      slotIso: `${sel.getFullYear()}-${pad(sel.getMonth() + 1)}-${pad(sel.getDate())}T${s.time}`,
      servicesText: opts.concat(TECH).filter(([id]) => s.picked.indexOf(id) >= 0).map(([, label]) => label).join(', '),
      services: opts.map(choice),
      techServices: TECH.map(choice),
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
