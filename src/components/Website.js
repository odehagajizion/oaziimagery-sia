// OAZI IMAGERY · Your story. Our strategy. Shared impact.

// The enquiry form at the bottom of the home page sends exactly like the
// contact page's form (shared module).
import { submitHandler } from './enquiry.js';

export default (DCLogic) =>
class Component extends DCLogic {
  constructor(props) { super(props); this.state = { sent: false, sending: false, error: '' }; }
  renderVals() {
    const s = this.state;
    return {
      send: submitHandler(this),
      sent: s.sent,
      notSent: !s.sent,
      sending: s.sending,
      error: s.error,
      submitLabel: s.sending ? 'Sending…' : 'Start a conversation →',
      reset: () => this.setState({ sent: false, error: '' }),
    };
  }
}
;
