// Tour stop cards — text from the Figma frames tour_01 … tour_09 (the Branding Chamber, tour_04, is now a passage) ("Scroll Tour + Portfolio (Résumé)").
// frame = the walk-through frame (Blender timeline marker) where the camera arrives in the room.

export const EMAIL = 'rpahuja_be25@gmail.com';
export const LINKS = {
  phone: '+91-7906633022',
  tel: 'tel:+917906633022',
  mail: `mailto:${EMAIL}`,
  linkedin: 'https://www.linkedin.com/in/rasleen-pahuja-38547037a',
  github: 'https://github.com/rasleenpahuja1351',
};

const pills = (arr) => `<ul class="pills">${arr.map((x) => `<li>${x}</li>`).join('')}</ul>`;

export const STOPS = [
  {
    // the entry screen: shown over the wide shot of the castle front (a web-only prologue, before the gate)
    marker: 'Castle gate', front: true, label: 'CASTLE GATE', nav: null, gate: true,
    html: `
      <span class="eyebrow">A CREATIVE PORTFOLIO · EST. 2026</span>
      <h2>RASLEEN PAHUJA</h2>
      <p class="tc-sub">Designer · Engineering Student · IoT &amp; Embedded Systems Enthusiast</p>
      <p>Walk up to the gate and click the great doors to open them. Every room holds a chapter of my résumé.</p>
      <div class="tc-btns"><button class="btn-gold" data-next>BEGIN THE TOUR</button><button class="btn-ghost" data-skip>SKIP TO PORTFOLIO</button></div>`,
    hint: 'SCROLL TO WALK UP TO THE GATE',
  },
  {
    marker: 'Entrance hall', label: 'ENTRANCE HALL', nav: 'about',
    html: `
      <span class="eyebrow">STOP 02 / 08 · THE WAY IN</span>
      <h2>WHO I AM</h2>
      <p class="tc-sub">The scroll that opens every door</p>
      <p>Engineering student working across design and technology, with a keen interest in embedded systems, microcontrollers and IoT. I create visual content and campaigns for student organizations and build with Python, machine learning and the MERN stack. Adaptable, collaborative and a fast learner.</p>
      <dl class="tc-facts">
        <dt>BASED AT</dt><dd>Thapar Institute of Engineering &amp; Technology, Patiala</dd>
        <dt>STUDYING</dt><dd>2025 – 2029</dd>
        <dt>LANGUAGES</dt><dd>English</dd>
      </dl>`,
  },
  {
    marker: 'Great Hall', label: 'GREAT HALL', nav: 'about',
    html: `
      <span class="eyebrow">STOP 03 / 08 · THE HUB</span>
      <h2>WORK EXPERIENCE</h2>
      <p class="tc-sub">Five banners, five crafts</p>
      <ul class="tc-roles">
        <li><b>Media &amp; Creativity Head</b><small>INSTITUTION'S INNOVATION COUNCIL (IIC) · 2025 – PRESENT</small><span>Lead the council's media and creative direction, keeping design, content and promotion on-brand; run campaigns that grow outreach, participation and an entrepreneurial mindset.</span></li>
        <li><b>Core, Media &amp; Tech</b><small>LEAD SOCIETY · 2026</small><span>Media and tech for a society focused on web dev, AI/ML, software, embedded systems and emerging tech.</span></li>
        <li><b>Core Designer</b><small>FINE ARTS &amp; PHOTOGRAPHY SOCIETY (FAPS) · 2025 – PRESENT</small><span>Posters and social creatives in Canva, Photoshop and Illustrator, aligned with event branding; promotion with cross-functional teams.</span></li>
        <li><b>Core Designer</b><small>SATURNALIA · 2026</small><span>On-theme posters and social media creatives for promotion and outreach.</span></li>
        <li><b>Core Graphic Designer</b><small>HELIX, TIET · 2025 – 2026</small><span>Graphics and promotional creatives for the society's events and social media.</span></li>
      </ul>`,
  },
  {
    // the clean, candle-lit vaulted chamber past the Branding Chamber passage (no Blender marker: frame given)
    marker: 'Apprentice Chamber', frame: 2156, label: "APPRENTICE'S CHAMBER", nav: 'journey',
    html: `
      <span class="eyebrow">STOP 04 / 08 · APPRENTICESHIPS</span>
      <h2>INTERNSHIPS</h2>
      <p class="tc-sub">Where the apprentice learned the craft</p>
      <ul class="tc-mem">
        <li><i class="gold"></i><div><small>EICT × IIT ROORKEE</small><b>Web Development Summer Training Intern</b><span>Trained in full-stack web development with the MERN stack: MongoDB, Express.js, React, Node.js.</span></div></li>
        <li><i class="violet"></i><div><small>ACMC</small><b>Creator Management &amp; Outreach Intern</b><span>Handled creator management and outreach, coordinating with content creators.</span></div></li>
      </ul>
      <p class="tc-note">Gold: web &amp; engineering · Violet: people &amp; outreach</p>`,
  },
  {
    marker: 'Library', label: 'THE LIBRARY', nav: 'works',
    // after the stop: up the stair and a whole round of the first-floor gallery (see libdetour.js)
    detour: { frame: 3580, len: 8, beat: { title: 'The Upper Gallery' } },
    html: `
      <span class="eyebrow">STOP 05 / 08 · PROJECTS</span>
      <h2>SELECTED WORKS</h2>
      <p class="tc-sub">Four tomes on the reading stands</p>
      <ul class="tc-tomes">
        <li><small>TOME I · NOV 2026</small><b>HAR Monitor</b><em class="badge green">DEPLOYED</em><span>Human activity recognition for factory safety: classifies six worker activities from smartphone sensors to trigger line-safety responses; the deployed model hit 93.5% test accuracy. FastAPI backend, live dashboard on Vercel, team of five.</span></li>
        <li><small>TOME II · AUG 2026</small><b>Gemini AI Chatbot</b><em class="badge violet">BUILT</em><span>A Streamlit assistant on the Gemini API with streamed replies and multi-turn memory.</span></li>
        <li><small>TOME III · SEP 2026</small><b>Personal Portfolio Website</b><em class="badge green">LIVE</em><span>A Developer / Creator mode-switch site for my web and design work, built in HTML, CSS and JS on Vercel.</span></li>
        <li><small>TOME IV · DEC 2026</small><b>The Castle Portfolio</b><em class="badge violet">IN PROGRESS</em><span>Designing a cinematic, story-driven site where each section is a castle room, with Blender 3D scenes.</span></li>
      </ul>
      <div class="tc-btns"><button class="btn-ghost" data-exit="projects">OPEN THE LIBRARY</button></div>`,
  },
  {
    marker: 'Portrait gallery', label: 'PORTRAIT GALLERY', nav: 'journey',
    html: `
      <span class="eyebrow">STOP 06 / 08 · ABOUT ME</span>
      <h2>EDUCATION</h2>
      <p class="tc-sub">The portraits of my chapters</p>
      <ul class="tc-edu">
        <li><i>I</i><div><small>2025 – 2029</small><b>Thapar Institute of Engineering &amp; Technology, Patiala</b></div></li>
        <li><i>II</i><div><small>2024</small><b>Class 12, CBSE Board</b></div></li>
        <li><i>III</i><div><small>2022</small><b>Class 10, CBSE Board</b></div></li>
      </ul>
      <p class="tc-note">Engineering student at Thapar Institute, Patiala.</p>`,
  },
  {
    marker: "Headmaster's Study", label: "HEADMASTER'S STUDY", nav: 'skills',
    html: `
      <span class="eyebrow">STOP 07 / 08 · SKILLS &amp; TOOLS</span>
      <h2>SKILLS &amp; TECH STACK</h2>
      <p class="tc-sub">The scroll of record</p>
      <div class="tc-group"><small>KEY SKILLS</small>${pills(['IoT &amp; Embedded Systems', 'Web Development', 'UI/UX Design', 'Video Editing', 'Machine Learning', 'Graphic Design', 'Branding &amp; Marketing', '3D &amp; Animation'])}</div>
      <div class="tc-group"><small>PROGRAMMING</small>${pills(['Python', 'C', 'JavaScript', 'SQL', 'HTML', 'CSS'])}</div>
      <div class="tc-group"><small>WEB &amp; BACKEND</small>${pills(['React', 'Node.js', 'Express.js', 'MongoDB', 'MySQL', 'FastAPI', 'Streamlit'])}</div>
      <div class="tc-group"><small>ML &amp; AI</small>${pills(['TensorFlow / Keras', 'scikit-learn', 'NumPy', 'Pandas', 'Gemini API'])}</div>
      <div class="tc-group"><small>TOOLS</small>${pills(['Git', 'GitHub', 'Vercel', 'Canva', 'Photoshop', 'Illustrator', 'Figma', 'DaVinci Resolve', 'Blender'])}</div>
      <div class="tc-btns"><a class="btn-gold" href="/resume.pdf" download="Rasleen_Pahuja_Resume.pdf" data-resume>DOWNLOAD RÉSUMÉ (PDF)</a><a class="btn-ghost" href="/resume.docx" download="Rasleen_Pahuja_Resume.docx">WORD (.DOCX)</a><a class="btn-ghost" href="/resume.pdf" target="_blank" rel="noopener" data-resume>VIEW</a></div>`,
  },
  {
    marker: 'Owlery', label: 'THE OWLERY', nav: 'contact', owlery: true,
    html: '',     // the Owlery card is the letter the owl drops (see LETTER below)
    hint: 'TOUR COMPLETE · SCROLL TO THE PORTFOLIO',
  },
];

// Cinematic titles between the stops (big centred serif, like scene titles in a film).
// SCENES[i] plays while travelling from stop i to stop i + 1; `from`/`to` are fractions of that walk.
// The gate is a pause on the way from the castle front to the entrance hall.
export const GATE_BEAT = { title: 'Through the Iron Gate', sub: 'Click the great doors to open them' };
export const SCENES = [
  [{ from: 0.06, to: 0.52, title: 'A Castle Wrapped in Moonlight', sub: 'Every tower keeps a chapter of my story' },
   { from: 0.6, to: 0.97, title: 'Over the Outer Wall', sub: 'Design, code and a little embedded magic' }],
  [{ from: 0.45, to: 0.9, title: 'The Way In', sub: 'Where the story begins' }],
  [{ from: 0.18, to: 0.88, title: 'The Great Hall', sub: 'Five banners, five crafts' }],
  [{ from: 0.62, to: 0.95, title: "The Apprentice's Chamber", sub: 'Where the apprentice learned the craft' }],   // through the Branding Chamber passage
  [{ from: 0.18, to: 0.88, title: 'The Arcane Library', sub: 'Four tomes on the reading stands' }],
  [],                                                       // Library -> its first-floor gallery
  [{ from: 0.18, to: 0.88, title: 'The Portrait Gallery', sub: 'The faces of my chapters' }],
  [{ from: 0.18, to: 0.88, title: "The Headmaster's Study", sub: 'The scroll of record' }],
  [{ from: 0.18, to: 0.88, title: 'The Owlery', sub: 'Where the owls carry word' }],
];

// the contact card the owl delivers
export const LETTER = `
  <div class="letter-content">
    <span class="eyebrow">STOP 08 / 08 · CONTACT</span>
    <h2>SEND AN OWL</h2>
    <p class="tc-sub">Owls usually return within two days</p>
    <div class="tc-contact">
      <a href="${LINKS.tel}"><small>PHONE</small>${LINKS.phone}</a>
      <a href="${LINKS.mail}"><small>EMAIL</small>${EMAIL}</a>
      <a href="${LINKS.linkedin}" target="_blank" rel="noopener"><small>LINKEDIN</small>linkedin.com/in/rasleen-pahuja-38547037a</a>
      <a href="${LINKS.github}" target="_blank" rel="noopener"><small>GITHUB</small>github.com/rasleenpahuja1351</a>
    </div>
    <div class="tc-btns"><button class="btn-gold" data-send-owl>SEND AN OWL</button><button class="btn-ghost" data-exit="home">CONTINUE TO THE PORTFOLIO ↓</button></div>
    <p class="owl-sent" data-owl-sent></p>
  </div>`;

// Project scrolls hanging on the walls of the Apprentice's Chamber, two on each wall: `wall` is N / S (the long
// walls, `at` = x of a bay's centre) or E / W (the end walls, `at` = z). A scroll with a `url` unrolls to show the site's preview and offers a visit; one without is still
// sealed (add `url`, `preview` and the text when that project is ready, and it opens like the others).
export const PROJECTS = [
  {
    wall: 'N', at: -56.9,
    title: 'HAR Monitor',
    eyebrow: 'Machine learning · Live dashboard',
    blurb: 'Phone accelerometer and gyroscope readings, turned into 561 features and read by a Keras network that names what a worker is doing: walking, climbing stairs, sitting, standing or lying. It scores 93.5% on people it has never seen, and a FastAPI service streams its live predictions to the dashboard.',
    tags: ['Python', 'Keras', 'FastAPI', 'JavaScript', 'Vercel'],
    url: 'https://har-monitor-cnn.vercel.app/',
    code: 'https://github.com/rasleenpahuja1351/HAR_Monitor_CNN',
    preview: '/img/projects/har-monitor-white.jpg',
  },
  { wall: 'N', at: -52.38, title: 'Formal Portfolio', eyebrow: 'Arriving shortly' },
  { wall: 'E', at: -9.3, title: 'The Castle Portfolio', eyebrow: 'The site you are walking through' },
  { wall: 'E', at: -14.3, title: 'A New Spell', eyebrow: 'Being written' },
  { wall: 'S', at: -52.34, title: 'A New Spell', eyebrow: 'Being written' },
  { wall: 'S', at: -56.93, title: 'A New Spell', eyebrow: 'Being written' },
  { wall: 'W', at: -15.8, title: 'A New Spell', eyebrow: 'Being written' },
  { wall: 'W', at: -10.8, title: 'A New Spell', eyebrow: 'Being written' },
];

// The Portrait Gallery: the memory behind each photograph (photo = public/img/gallery/photo_NN.jpg, no = the
// number shown on its pop-up; Portrait 07 was taken down at the user's request)
export const GALLERY_MEMORIES = [
  { no: 1, photo: 0, text: "The FAPS design team: the people I designed alongside through late nights, last-minute posters and endless revisions. Every event looked the way it did because of this crew." },
  { no: 2, photo: 1, text: "The hand-painted entrance to Kaleidoscope '26, glowing under strings of fairy lights. The moment it went up, the fest truly began." },
  { no: 3, photo: 2, text: "At Kaleidoscope '26, smiling because the fest we had worked towards for weeks was finally here." },
  { no: 4, photo: 3, text: "The whole FAPS family in a single frame: tired, loud and proud after a long night of the fest. These are the people who made every event happen." },
  { no: 5, photo: 4, text: "Wires everywhere, the laptop open on the flight settings, and a frame that was finally starting to look like a drone. I checked every connection twice, buzzing for the moment the motors would spin." },
  { no: 6, photo: 5, text: "I used to be scared of the stage. Then a random idea turned into a cosplay, and I simply went for it, carrying it off with confidence. Walking out there felt like pure happiness, and I still carry that feeling with me." },
  { no: 8, photo: 7, text: "The day it all came together: frame, motors, propellers and the GPS mast standing tall on top. I must have photographed it a hundred times before it ever left the table." },
  { no: 9, photo: 8, text: "Capturing the media for SAT × LEAD and creating the edits myself. When I joined, I was learning everything from scratch, so covering an event like this felt amazing." },
  { no: 10, photo: 9, text: "Back at Kaleidoscope for a second time, now with experience. When I joined the society I only knew Canva. It taught me Illustrator, Photoshop, Affinity and many more tools along the way." },
  { no: 11, photo: 10, text: "The Capture the Flag round in full swing, teams racing through every clue while the hall buzzed with energy. Being part of it felt so great." },
  { no: 12, photo: 11, text: "Managing the event from the inside. I had attended tech events like this before, but running one showed me a whole new side of them: planning, people and keeping everything on time." },
  { no: 13, photo: 12, text: "FAPS taught me so much and gave me real exposure: events, deadlines and a stage for my work. Along the way it gave me many friends and seniors who were always ready to help." },
  { no: 14, photo: 13, text: "One year I received this member ID card. The next, I designed the card for the whole society, and it was a great opportunity to showcase my design skills." },
  { no: 15, photo: 15, text: "At the alumni conclave, alumni shared their precious guidance on academics, real-life situations and placements: advice I still come back to." },
  { no: 16, photo: 16, text: "I painted this mural by hand: a coder at a laptop, wired into the tools I love, from VS Code and CSS to JavaScript, React and GitHub. Every circuit line went on one brushstroke at a time." },
  { no: 17, photo: 17, text: "From building a drone from scratch to holding the controller and flying it myself: every wire, every motor and every nervous moment led to this one." },
  { no: 18, photo: 18, text: "The moment it lifted off the grass and held steady in the air, every nervous thought turned into pure joy. My first drone, built by hand, really flying." },
];

// Graphic designs on roll-up scrolls in the Arcane Library's upper gallery, in the order you pass them on the
// round. `face` is the bookshelf they hang on (the direction, in degrees, of its face's normal from the room's
// middle) and `r` how far that shelf stands from the middle; `video` designs loop on the cloth and in the pop-up.
export const DESIGNS = [
  { id: 'oni-samurai', face: 18, r: 12.13, src: '/img/designs/oni-samurai.jpg', w: 985, h: 1422,
    title: 'Blade & Mask', kind: 'Poster · Anime ink',
    text: 'A masked swordswoman and a snarling oni, split by one blood-red blade. Black, bone-white and crimson only, with brush-stroke lettering running down the edge like a battle cry.' },
  { id: 'shawn-mendes', face: -18, r: 11.92, src: '/img/designs/shawn-mendes.jpg', w: 914, h: 1600,
    title: 'Shawn Mendes', kind: 'Music poster',
    text: 'Caught mid-song, eyes closed, guitar in hand. Sepia paper texture, a faded vinyl backdrop and bold slab lettering make the music feel loud on a still page.' },
  { id: 'dead-poets-society', face: -54, r: 11.79, src: '/img/designs/dead-poets-society.jpg', w: 735, h: 1049,
    title: 'Dead Poets Society', kind: 'Film poster · Collage',
    text: 'Carpe diem in crimson and silver: film stills, flowing script and the film\u2019s most quoted lines layered into one collage that asks you, what will your verse be?' },
  { id: 'statue-of-liberty', face: -126, r: 11.77, src: '/img/designs/statue-of-liberty.jpg', w: 1080, h: 1350,
    title: 'Statue of Liberty', kind: 'Visual artwork · Editorial',
    text: 'A blackletter headline, torn paper and red smoke. Lady Liberty rises through quotes on freedom in a gritty editorial piece about hope and standing tall.' },
  { id: 'taylor-swift', face: -162, r: 11.89, src: '/img/designs/taylor-swift.jpg', w: 793, h: 1122,
    title: 'Taylor Swift', kind: 'Fan poster · Scrapbook',
    text: 'Lover, 1989 and Red, each era in its own colour: a scrapbook of music-player cards, hand-drawn outlines and lyrics scattered over crushed black paper.' },
  { id: 'nightcrawler', face: 162, r: 12.1, src: '/img/designs/nightcrawler.mp4', video: true, w: 600, h: 848,
    title: 'Nightcrawler', kind: 'Animated film poster · Motion',
    text: 'A neo-noir thriller on a poster that refuses to stay still: blood-red ink, black night and gritty halftone, with the title flickering to life in a looping piece of motion design.' },
];
