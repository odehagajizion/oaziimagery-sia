// Work · OAZI IMAGERY
// Each project has a short card (challenge, approach, outcome) and a longer
// story with a photo gallery, shown below the card when "View story" is used.
const g = (id, n, alt) => ({ src: `/img/s-${id}-${String(n).padStart(2, '0')}.jpg`, alt });

const PROJECTS = [
  { id: 'women', title: 'Women of the Field: Rural Livelihoods Documentary', sector: 'AGRICULTURE · DOCUMENTARY', tags: ['documentary'],
    img: '/img/s-women-cover.jpg', alt: 'Four women farmers tending their crops, seen from a low angle among the leaves',
    partner: 'CASCADE Project by the Global Alliance for Improved Nutrition (GAIN), with CARE Nigeria',
    place: 'Bauchi, Jigawa, Kebbi and Nasarawa States, Nigeria',
    challenge: 'Show funders the real lives behind the programme\'s numbers.',
    approach: 'A field documentary following women farmers through a working season, told in their own words.',
    impact: 'A film and photo story partners can screen to funders and share online, with the farmers\' voices at the centre.',
    story: [
      'Across Bauchi, Jigawa, Kebbi and Nasarawa States, smallholder farmers, many of them women, are changing how they grow food as the weather gets harsher and the soil more tired. This documentary follows them through the CASCADE Project, implemented by the Global Alliance for Improved Nutrition (GAIN) with CARE Nigeria.',
      'The project gave farmers improved, climate-resilient seed varieties bred to cope with harsh weather and degraded soil across very different growing zones. With the skills to adapt to climate stress, farmers are harvesting more, feeding their families more reliably and passing sustainable practices on to their neighbours.',
      'Told from the field and in the farmers\' own words, the story shows how targeted support can lift livelihoods and build lasting resilience to climate change in Northern Nigeria.'
    ],
    gallery: [
      g('women', 1, 'Two women bent over a pepper field, picking ripe chillies'),
      g('women', 2, 'Six women farmers seated together outside a mud-brick home, smiling'),
      g('women', 3, 'Hands held together, full of freshly picked red chilli peppers'),
      g('women', 4, 'A woman in a cream hijab holding freshly harvested sweet potatoes'),
      g('women', 5, 'Two women farmers working among green crops beside a wall'),
      g('women', 6, 'A woman farmer standing in her field holding up her harvest'),
      g('women', 7, 'Farmers bending to tend rows of crops'),
      g('women', 8, 'Women in orange and purple working in a green field'),
      g('women', 9, 'A woman walking through a wide farm field under a clear sky')
    ] },
  { id: 'street', title: 'Street to Stadium: Youth Football Documentary', sector: 'DOCUMENTARY · SPORTS & YOUTH', tags: ['documentary', 'youth'],
    img: '/img/img025.jpg', alt: 'A youth football team lined up, arms crossed, in black and white',
    partner: 'Enbago Youth & Sports Foundation',
    place: 'Apa-Agatu, Benue State, Nigeria',
    challenge: 'Tell the story of young players beyond the match results.',
    approach: 'A documentary following players, referees and organisers through the foundation\'s annual tournament.',
    impact: 'A documentary that puts young players and their journey in front of fans, sponsors and partners.',
    story: [
      'In Apa-Agatu, a region scarred by conflict and short on opportunities for young people, the Enbago Youth & Sports Foundation has become one of the community\'s most important youth initiatives, discovering, nurturing and empowering young people through sport.',
      'Every year the foundation hosts a football tournament that brings together young men and women from communities across the area. On dusty pitches, in front of packed crowds, players show their talent while learning teamwork, discipline and leadership. Beyond the scoreline, the tournament builds peace and togetherness between communities.',
      'This documentary follows the players, referees and organisers behind it, and shows how structured, inclusive sport gives young people hope, visibility and a real pathway towards their dreams.'
    ],
    gallery: [
      g('street', 1, 'Shooting Star FC players in red, lined up with hands on hips before kick-off'),
      g('street', 2, 'A goalkeeper in orange shorts waits as a player steps up to take a penalty'),
      g('street', 3, 'A young woman in green kicks the ball towards goal as a large crowd watches'),
      g('street', 4, 'A referee in an Enbago shirt holds the match ball'),
      g('street', 5, 'Organisers shake hands in front of the Enbago Youth & Sports Foundation banner'),
      g('street', 6, 'The 2025 men\'s and women\'s champion trophies on the officials\' table'),
      g('street', 7, 'An organiser points across the pitch as volunteers in Enbago shirts look on'),
      g('street', 8, 'A young woman in a green number 10 shirt, seen from below against the sky'),
      g('street', 9, 'Players huddle before a match, in black and white'),
      g('street', 10, 'A player walks back from the penalty spot, framed between the goalkeeper\'s gloves'),
      g('street', 11, 'Two match officials in Enbago shirts, one signalling with the ball'),
      g('street', 12, 'A number 10 player raises both arms to the sky in celebration')
    ] },
  { id: 'care', title: 'Where Care Reaches Last: Community Health Story', sector: 'NGO · DOCUMENTARY', tags: ['documentary', 'health'],
    img: '/img/img026.jpg', alt: 'A mother holding her baby during a community health consultation',
    partner: 'Community medical outreach mobilised by Apochi Owoicho',
    place: 'Apa-Agatu, Benue State, Nigeria',
    challenge: 'Show what health care means for families in the hardest-to-reach places.',
    approach: 'A story of health care arriving in the last mile, told through the families who receive it.',
    impact: 'A story partners can use to advocate for care in last-mile communities.',
    story: [
      'For several years, communities in Apa-Agatu have suffered repeated attacks by suspected bandits: lives lost, people injured, families displaced and farmland destroyed. Many households have been cut off from their homes and livelihoods, with little access to food, health care or basic services.',
      'In response, Apochi Owoicho, a son of the community, mobilised funds, volunteers and medical professionals to bring a full medical outreach to the people who needed it most, with consultations, treatment and medicines delivered where residents live.',
      'This story documents that community-driven response, and shows how local leadership, collective action and timely medical support can restore hope, dignity and resilience in the hardest-to-reach places.'
    ],
    gallery: [
      g('care', 1, 'A woman in a yellow hijab smiles while waiting with other women at the outreach'),
      g('care', 2, 'A volunteer in an Agatu & Apa shirt dispenses tablets with gloved hands'),
      g('care', 3, 'A mother carrying her child on her back waits in line at the outreach'),
      g('care', 4, 'A health worker handing out medicine'),
      g('care', 5, 'A nurse attending to a patient on a hospital bed'),
      g('care', 6, 'A patient resting on a bed with a drip'),
      g('care', 7, 'A doctor consulting with an elderly woman'),
      g('care', 8, 'A health worker checking a patient'),
      g('care', 9, 'Patients and health workers at a consultation table'),
      g('care', 10, 'A doctor writing notes during a consultation'),
      g('care', 11, 'Residents gathered outside under a canopy at the outreach')
    ] },
  { id: 'lead', title: 'International Lead Poisoning Prevention Week', sector: 'PUBLIC HEALTH · CAMPAIGN', tags: ['health'],
    img: '/img/s-lead-01.jpg', alt: 'A campaigner in a Lead Poisoning Prevention Week shirt cheering during the awareness walk',
    partner: 'Resolve to Save Lives (RTSL), UNICEF and the Federal Ministry of Health, Nigeria',
    place: 'Nigeria',
    challenge: 'Turn a little-known environmental health risk into a message people notice and act on.',
    approach: 'Campaign photography of the awareness walk and community outreach, focused on the people carrying the message.',
    impact: 'Images partners can use in media, advocacy and stakeholder engagement on lead poisoning prevention.',
    story: [
      'International Lead Poisoning Prevention Week is a public health awareness campaign that teaches communities about the dangers of lead exposure, how it harms children and what can be done to prevent it.',
      'The campaign raises awareness of common sources of lead in the environment, the health risks of exposure, especially for young children, and the importance of early detection. Through community outreach, media engagement and work with stakeholders, it pushes for safer practices, policy action and a better public understanding of environmental health risks.',
      'Our coverage shows the critical role of advocacy and education in protecting children\'s health and creating safer, lead-free environments.'
    ],
    gallery: [
      g('lead', 1, 'A campaigner in a Lead Poisoning Prevention Week shirt cheering during the awareness walk'),
      g('lead', 2, 'Campaigners holding an "Act now!" sign and a "Lead poisoning is 100% preventable" placard'),
      g('lead', 3, 'Campaigners walking down the road with "Act now" placards'),
      g('lead', 4, 'Two campaigners smiling beside a "Lead poisoning is 100% preventable, act now!" placard'),
      g('lead', 5, 'Campaigners riding in the back of a pickup, holding signs about the dangers of lead poisoning'),
      g('lead', 6, 'Marchers with "Act now!" signs walking beside a truck'),
      g('lead', 7, 'Campaigners dancing and holding up placards in the street'),
      g('lead', 8, 'A campaign band showing the logos of Resolve to Save Lives, UNICEF, Médecins Sans Frontières and the World Health Organization')
    ] },
  { id: 'girls', title: 'Keep the Girls in School: SheWings Campaign', sector: 'NGO · EDUCATION & ADVOCACY', tags: ['youth', 'health'],
    img: '/img/s-girls-01.jpg', alt: 'Schoolgirls in blue hijabs smiling and posing together outside their school',
    partner: 'SheWings Project by CICLICAS',
    place: 'Nigeria',
    challenge: 'Make period poverty visible and discussable without taking away the girls\' dignity.',
    approach: 'Advocacy and field documentation at schools and community sessions, centred on the girls themselves.',
    impact: 'Photos and stories the campaign uses for advocacy, partner reporting and community engagement.',
    story: [
      'Period poverty is one of the quiet reasons girls miss school. The Keep the Girls in School campaign, part of the SheWings Project by CICLICAS, tackles it head on so that adolescent girls can attend class with dignity and confidence.',
      'The campaign provides menstrual health supplies, awareness sessions and psychosocial support, and works with schools, parents and community leaders to make classrooms safe, inclusive places where girls can thrive.',
      'Our coverage sits where health, education and gender equity meet, and shows how targeted menstrual health support cuts absenteeism, keeps girls in school and helps them pursue their full potential.'
    ],
    gallery: [
      g('girls', 1, 'Schoolgirls in blue hijabs smiling and posing together outside their school'),
      g('girls', 2, 'Rows of schoolgirls in blue hijabs during an awareness session'),
      g('girls', 3, 'Hands holding menstrual health supply packs together in a circle'),
      g('girls', 4, 'A schoolgirl in a blue hijab during the campaign'),
      g('girls', 5, 'Students in blue lined up in front of their school building'),
      g('girls', 6, 'Schoolgirls in blue and pink hijabs gathered in the schoolyard'),
      g('girls', 7, 'A woman in a white hijab smiling at the school'),
      { src: '/img/img029.jpg', alt: 'Schoolgirls in red and white uniforms cheering and waving their supply packs' },
      g('girls', 8, 'Students in red uniforms holding campaign signs in front of their school')
    ] },
  { id: 'otukpo', title: 'Otukpo Got Talent Season 10: Celebrating Cultural Heritage', sector: 'CULTURE · DOCUMENTARY', tags: ['documentary', 'youth'],
    img: '/img/s-otukpo-01.jpg', alt: 'A singer performing on stage under green and yellow lights',
    partner: 'Otukpo Got Talent',
    place: 'Otukpo, Benue State, Nigeria',
    challenge: 'Capture the energy of a live stage show and the young talent behind it.',
    approach: 'Live event documentation of performers on stage, from music and dance to spoken word.',
    impact: 'A visual record of Season 10 that gives emerging talent visibility beyond the night itself.',
    story: [
      'Otukpo Got Talent Season 10 is a creative and cultural showcase that brings young people together to celebrate talent, identity and heritage through the performing arts.',
      'The stage gives young performers the chance to express themselves through music, dance, spoken word and other cultural and artistic performances. Beyond entertainment, the show promotes cultural preservation, builds confidence and gives emerging talent visibility and a supportive audience.',
      'Our documentation captures the power of art and culture to amplify young voices, strengthen community bonds and inspire the next generation to embrace their creativity and cultural roots.'
    ],
    gallery: [
      g('otukpo', 1, 'A singer performing on stage under green and yellow lights'),
      g('otukpo', 2, 'Dancers mid-leap on a stage lit in pink and purple'),
      g('otukpo', 3, 'A dance group performing in costume under purple stage lights'),
      g('otukpo', 4, 'A lone performer in a spotlight on a dark stage'),
      g('otukpo', 5, 'A performer on stage beneath blue stage lights')
    ] },
  { id: 'faces', title: 'Faces of Dignity: Community Portrait Series', sector: 'NGO · VISUAL STORYTELLING', tags: ['portraits'],
    img: '/img/img027.jpg', alt: 'A smiling woman in a white hijab in a clinic courtyard',
    partner: 'Portraits from across our field assignments',
    place: 'Across Nigeria',
    challenge: 'Represent community members with dignity, as they choose to be seen.',
    approach: 'A portrait series that shows community members as they choose to be seen: proud, present and dignified.',
    impact: 'A portrait series ready for exhibitions, reports and campaigns.',
    story: [
      'Faces of Dignity brings together portraits made during our field work: farmers, students, mothers and community members, photographed as they choose to be seen. Every portrait is made with consent and with time, never in a rush.',
      'More portraits from this series are coming soon.'
    ],
    gallery: [
      g('faces', 1, 'Portrait of a smiling woman in a bright yellow hijab against an earthen wall'),
      g('faces', 2, 'Portrait of a woman in a patterned dress'),
      g('faces', 3, 'Portrait of a girl in a pink hijab holding a hoe in a green field'),
      g('faces', 4, 'Portrait of a woman in a white hijab holding freshly harvested tubers')
    ] },
  { id: 'ahf', title: 'AHF Nigeria: Girls Act', sector: 'NGO · HEALTH & YOUTH LEADERSHIP', tags: ['health', 'youth'],
    img: '/img/img024.jpg', alt: 'Girls Act members in AHF Nigeria shirts walking through a market',
    partner: 'AIDS Healthcare Foundation (AHF) Nigeria',
    place: 'Nigeria',
    challenge: 'Show girls and young women leading on their own health, not just receiving services.',
    approach: 'Photography of Girls Act members in their communities, centred on their voices and leadership.',
    impact: 'Photos AHF Nigeria can use in reports, campaigns and social media to show the programme in action.',
    story: [
      'Girls Act is a global, girl-led programme by the AIDS Healthcare Foundation (AHF) that empowers girls and young women to be healthy and thrive.',
      'The programme builds leadership, confidence and life skills, and encourages members to take charge of their health, engage with their communities and become advocates for change.',
      'We documented Girls Act members and AHF Nigeria\'s team out in the community: speaking up, reaching their peers and leading the conversation.'
    ],
    gallery: [
      g('ahf', 1, 'A young woman in a red shirt speaking passionately to her community'),
      g('ahf', 2, 'Girls Act members in white AHF Nigeria shirts walking together'),
      g('ahf', 3, 'A large group of Girls Act members and community members smiling together')
    ] }
];

export default (DCLogic) =>
class Component extends DCLogic {
  constructor(props) {
    super(props);
    this.state = { filter: 'all', active: 'women', photo: -1 };
    this.jump = false;
    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', (e) => {
        if (this.state.photo < 0) return;
        const n = this.current().gallery.length;
        if (e.key === 'Escape') this.setState({ photo: -1 });
        else if (e.key === 'ArrowRight') this.setState({ photo: (this.state.photo + 1) % n });
        else if (e.key === 'ArrowLeft') this.setState({ photo: (this.state.photo - 1 + n) % n });
      });
    }
  }
  current() { return PROJECTS.find((p) => p.id === this.state.active) || PROJECTS[0]; }
  renderVals() {
    const s = this.state;
    const projects = PROJECTS;
    const filterDefs = [['all', 'All work'], ['documentary', 'Documentary'], ['health', 'Health'], ['youth', 'Youth & sports'], ['portraits', 'Portraits']];
    const shownList = projects.filter((p) => s.filter === 'all' || p.tags.indexOf(s.filter) >= 0);
    const order = shownList.length ? shownList : projects;
    let idx = order.findIndex((p) => p.id === s.active);
    if (idx < 0) idx = 0;
    const base = order[idx];
    const active = { ...base, hasGallery: base.gallery.length > 0, count: `${base.gallery.length} photos`,
      gallery: base.gallery.map((ph, i) => ({ ...ph, open: () => this.setState({ photo: i }) })) };
    const go = (d) => () => this.setState({ active: order[(idx + d + order.length) % order.length].id, photo: -1 });
    const n = base.gallery.length;
    const lb = s.photo >= 0 && n ? { ...base.gallery[s.photo], pos: `${s.photo + 1} / ${n}`,
      close: () => this.setState({ photo: -1 }),
      prev: () => this.setState({ photo: (s.photo - 1 + n) % n }),
      next: () => this.setState({ photo: (s.photo + 1) % n }) } : null;
    const focusStory = this.jump;
    this.jump = false;
    return {
      filters: filterDefs.map(([id, label]) => {
        const on = s.filter === id;
        const count = id === 'all' ? projects.length : projects.filter((p) => p.tags.indexOf(id) >= 0).length;
        return { label, count: String(count), pressed: on ? 'true' : 'false',
          pick: () => { const first = projects.find((p) => id === 'all' || p.tags.indexOf(id) >= 0); this.setState({ filter: id, active: first ? first.id : s.active, photo: -1 }); },
          bg: on ? '#16429B' : 'transparent', fg: on ? '#FFFFFF' : '#F4EFE9', border: on ? '#16429B' : '#4A433D' };
      }),
      active,
      lb,
      focusStory,
      readStory: () => { this.jump = true; this.forceUpdate(); },
      prev: go(-1),
      next: go(1),
      shown: shownList.map((p) => ({ ...p, pressed: p.id === active.id ? 'true' : 'false', ring: p.id === active.id ? '#16429B' : 'transparent',
        open: () => { this.jump = true; this.setState({ active: p.id, photo: -1 }); } }))
    };
  }
}
;
