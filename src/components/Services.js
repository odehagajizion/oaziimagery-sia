// Services · OAZI IMAGERY
export default (DCLogic) =>
class Component extends DCLogic {
  constructor(props) { super(props); this.state = { need: 'clarity', tab: 'consultation', faq: 0 }; }
  renderVals() {
    const s = this.state;
    const needs = [
      ['clarity', "We're not sure what to say, or to whom"],
      ['guidance', 'We need steady expert guidance, month to month'],
      ['produce', 'We need a film or campaign made and launched'],
      ['all', 'We need all of it, from strategy to impact report'],
      ['digital', 'We need a website, platform or system built']
    ];
    const recs = {
      clarity: { name: 'Communications Strategy & Consultation', why: 'Understand your communications challenges, identify your audiences and develop a practical strategy.', step: 'A free discovery call, then a communication audit.', cta: 'Book a consultation' },
      guidance: { name: 'Strategic Communications Advisory', why: 'Get continuous strategic guidance, communications planning and expert support for your organisation.', step: 'A discovery call to agree priorities for your first 90 days.', cta: 'Discuss a retainer' },
      produce: { name: 'Creative Production & Campaign Delivery', why: 'Turn strategy into documentaries, campaigns, photography, digital content and measurable communication outcomes.', step: 'Share your brief and timeline, and we reply within 48 hours.', cta: 'Start a production' },
      all: { name: 'End-to-end partnership', why: 'All three pillars as one plan: strategy, guidance, production and a documented impact report, with one accountable team.', step: 'A discovery call to scope the whole story with you.', cta: 'Plan a partnership' },
      digital: { name: 'Digital Solutions', why: 'Websites, business systems, custom platforms, automation and software, designed and built in-house to help your organisation work smarter.', step: 'Tell us what you need built, and we reply within 48 hours to arrange a discovery call.', cta: 'Tell us about your project', href: 'Contact.dc.html?interest=digital-solutions' }
    };
    // Technology offerings (Digital Solutions). `interest` preselects the
    // matching choice on the contact form.
    const offerings = [
      ['web', 'Websites and Digital Experiences', 'High-performing websites, landing pages and digital platforms designed to strengthen your online presence, communicate your value and turn visitors into customers, enquiries and supporters.',
        ['Business and organisational websites', 'Landing pages and campaign microsites', 'Website redesign and optimisation', 'Responsive web experiences', 'Search engine optimisation foundations', 'Website performance and conversion optimisation']],
      ['systems', 'Business and Operations Systems', 'Custom systems for managing clients, bookings, projects, teams, payments, documentation and reporting. Bring your operations together in one organised digital environment.',
        ['Customer relationship management systems', 'Client and project management', 'Booking and appointment management', 'Internal operations dashboards', 'Team and workflow management', 'Reporting and administrative systems']],
      ['platforms', 'Custom Platforms and Portals', 'Purpose-built platforms for organisations, institutions and businesses. From application and registration portals to membership systems, learning platforms and client dashboards.',
        ['Application and registration portals', 'Member and client portals', 'Learning management platforms', 'Organisational platforms', 'Digital communities', 'Data collection and programme management platforms']],
      ['automation', 'Automation, Integrations and AI', 'Connect your tools, streamline repetitive processes, automate workflows and use data and AI to make everyday operations more efficient.',
        ['Workflow automation', 'API integrations', 'Third-party service integrations', 'Automated notifications and follow-ups', 'Data and reporting dashboards', 'Practical AI-powered business workflows']],
      ['software', 'Software and SaaS Development', 'From concept to deployment, we design, develop and deliver custom software products, web applications and scalable digital solutions.',
        ['Product discovery and technical planning', 'MVP development', 'Custom web applications', 'SaaS product development', 'Software architecture', 'Testing, deployment and ongoing technical support']]
    ];
    // What OAZI IMAGERY SIA does today (verified, live functionality only).
    const sia = [
      'Enquiries from this website and discovery call booking',
      'Proposals and electronically signed service agreements',
      'Invoices and secure online payments',
      'Production planning: shoot days, tasks, deliverables and costs',
      'Review links and client approvals for each cut',
      'Final file delivery and client ratings',
      'Impact check-ins at 30, 60 and 90 days, and impact reports',
      'A private space for each client, with automatic email updates'
    ];
    const pillars = {
      consultation: { kicker: 'Pillar 01', title: 'Communications Strategy & Consultation', desc: 'Understand your communications challenges, identify your audiences and develop a practical strategy.', best: 'A new campaign, a rebrand, or a message that is not landing.', outcome: 'A written strategy and framework your team can act on immediately.', items: ['Communication audits', 'Campaign strategy development', 'Brand narrative positioning', 'Advocacy framework design', 'AI readiness assessment'], cta: 'Book a consultation' },
      advisory: { kicker: 'Pillar 02', title: 'Strategic Communications Advisory', desc: 'Get continuous strategic guidance, communications planning and expert support for your organisation.', best: 'Organisations with a steady stream of programmes, launches or stakeholders.', outcome: 'Senior strategic support on call, and better decisions every month.', items: ['Monthly strategic retainers', 'Campaign oversight and review', 'AI tools integration advisory', 'Crisis communications guidance', 'Stakeholder engagement strategy'], cta: 'Discuss a retainer' },
      implementation: { kicker: 'Pillar 03', title: 'Creative Production & Campaign Delivery', desc: 'Turn strategy into documentaries, campaigns, photography, digital content and measurable communication outcomes.', best: 'A film, campaign or content series with a deadline and a goal.', outcome: 'Finished films and campaigns, plus a documented impact report.', items: ['Documentary and brand films', 'Digital campaigns and outreach', 'Photography and visual content', 'Advocacy content series', 'Impact reporting and visualisation'], cta: 'Start a production' }
    };
    const faqData = [
      ['Can we start with just one pillar?', 'Yes. Many clients begin with a consultation, then add advisory or implementation once the strategy is clear. You can also engage all three as one partnership.'],
      ['How quickly will we hear back?', 'Every enquiry is answered personally within 48 hours, usually by the founder.'],
      ['How do you use AI, and is it safe?', 'We integrate AI into research, creative development, content production and campaign optimisation. Every AI output is reviewed, validated and refined by an expert before it reaches you or the public.'],
      ['Where do you work?', 'Everywhere our partners need us. We started in Benue State, we are based in Abuja, and we work with organisations across Nigeria and around the world, including field work in rural and hard-to-reach communities.'],
      ['How is pricing set?', 'Every project is scoped and quoted after a free discovery call, so you only pay for what your story needs. Quotes are in naira, with a deposit to begin and the balance on delivery.'],
      ['What do we receive at the end?', 'Your finished work, plus a documented impact report: evidence of what changed, not just what was produced.'],
      ['Who builds your websites and software?', 'Technology solutions are engineered in-house by Ceempod Technologies, the technology arm of OAZI GROUP, and delivered through OAZI IMAGERY as your strategic partner. You work with one team from the first conversation to launch.']
    ];
    return {
      needs: needs.map(([id, label]) => {
        const on = s.need === id;
        return { label, checked: on ? 'true' : 'false', pick: () => this.setState({ need: id }),
          bg: on ? '#F4EFE9' : 'transparent', fg: on ? '#2B2D2F' : '#F4EFE9', border: on ? '#F4EFE9' : '#4A433D',
          dot: on ? '#16429B' : 'transparent', dotBorder: on ? '#16429B' : '#B5ADA5' };
      }),
      rec: Object.assign({ href: 'Contact.dc.html' }, recs[s.need]),
      offerings: offerings.map(([id, title, desc, items], i) => ({
        kicker: 'Solution 0' + (i + 1), title, desc,
        items: items.map((t) => ({ text: t })),
        href: 'Contact.dc.html?interest=' + id,
        aria: 'Ask about ' + title
      })),
      sia: sia.map((t) => ({ text: t })),
      tabs: [['consultation', '01 Strategy & Consultation'], ['advisory', '02 Advisory'], ['implementation', '03 Production & Delivery']].map(([id, label]) => {
        const on = s.tab === id;
        return { label, selected: on ? 'true' : 'false', pick: () => this.setState({ tab: id }),
          bg: on ? '#2B2D2F' : 'transparent', fg: on ? '#F4EFE9' : '#2B2D2F', border: on ? '#2B2D2F' : '#CFC5B8' };
      }),
      pillar: Object.assign({}, pillars[s.tab], { items: pillars[s.tab].items.map((t) => ({ text: t })) }),
      faqs: faqData.map(([q, a], i) => {
        const open = s.faq === i;
        return { q, a, open, expanded: open ? 'true' : 'false', sign: open ? '−' : '+', toggle: () => this.setState({ faq: open ? -1 : i }) };
      })
    };
  }
}
;
