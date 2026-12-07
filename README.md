# The Castle Portfolio — Rasleen Pahuja

A cinematic, story-driven portfolio. Instead of scrolling through sections, you walk through a moonlit castle
built in Blender: every room holds a chapter of my résumé, and you scroll, click and look around to explore it.

**Designer · Engineering student · IoT & embedded systems enthusiast**

Designer and developer. I create brand visuals and motion in Photoshop, Illustrator, Figma and Blender, build full-stack web apps with React and Node.js, train machine-learning models in Python, and tinker with IoT and embedded systems.

## The walk-through

| Stop | Room | What it holds |
|---|---|---|
| 01 | Castle Gate | The entry: click the great doors to open them |
| 02 | Entrance Hall | Who I am |
| 03 | Great Hall | Work experience, five banners for five crafts |
| — | Branding Chamber | A passage on the way to the next room |
| 04 | Apprentice's Chamber | Internships, plus project scrolls that unfold to show live websites |
| 05 | Arcane Library | Selected projects; the tour climbs to the **Upper Gallery**, where graphic-design scrolls unroll |
| 06 | Portrait Gallery | Education, and photographs that each open a memory |
| 07 | Headmaster's Study | Skills and tools, and a résumé board with a PDF download |
| 08 | The Owlery | Contact: a guide owl delivers the contact scroll |

Below the castle is a classic one-page portfolio (About, Projects, Skills, Experience, Contact) for anyone who
prefers to skip the tour.

## Controls

- **Scroll / W S / swipe**: walk on or back
- **Drag, A D / ← →, or rest the cursor near the screen edge**: look around
- **Click**: open the gate, unroll a scroll, open a portrait's memory, or click a doorway or far wall to walk there
- **Space**: stop and hold where you are, then walk on
- **Ctrl + / Ctrl − (or pinch)**: zoom into what is under the cursor; **Ctrl 0** resets
- **M**: map · **Esc**: close a pop-up or leave the tour

## Built with

- [three.js](https://threejs.org/) for the real-time 3D: a Blender scene exported as a Draco-compressed glTF,
  driven along the camera path from the Blender walk-through animation
- Custom shaders: procedural brick and stone with relief, candle-light pool, bloom, and a contrast-adaptive sharpen
- [Vite](https://vitejs.dev/) for development and the production build
- Plain HTML, CSS and JavaScript for the interface (no framework)
- Blender for the castle, the camera path and the lighting

## Run it locally

Requires [Node.js](https://nodejs.org/) 18 or newer.

```bash
npm install
npm run dev        # http://localhost:5173
```

## Build and deploy

```bash
npm run build      # writes the static site to dist/
npm run preview    # serves dist/ locally to check it
```

`dist/` is a fully static site and can be hosted anywhere:

- **Vercel**: import the repository, framework preset *Vite*, build command `npm run build`, output `dist`.
- **Netlify**: build command `npm run build`, publish directory `dist`.
- **GitHub Pages**: the site loads its files from the root (`/models/...`, `/img/...`), so serve it from a user
  site (`username.github.io`) or a custom domain, or set `base` in `vite.config.js` for a project page.

## Project structure

```
index.html            page shell: landing, the tour overlay, the one-page portfolio
src/
  main.js             start-up, page sections, switching between the site and the tour
  castle.js           the 3D castle: loading, materials, lights, post-processing, the camera along the path
  tour.js             the walk: stops, pace, cards, clicks, hold, map, the Owlery finale
  content.js          all the text: stop cards, projects, gallery memories, designs, contact
  libdetour.js        the side route up to the Library's upper gallery
  scrolls.js          project scrolls in the Apprentice's Chamber
  designscrolls.js    design scrolls in the Library's upper gallery
  guideowl.js, owl.js the guide owl and the owl that carries messages
  hallcandles.js      the floating candles of the Great Hall
  doorfx.js, motion.js, audio.js   light through the doors, text animations, ambience
  style.css           all styling
public/
  models/             castle.glb (the Blender export), the owl and the torch
  data/tour.json      the camera path, lights and material data exported from Blender
  img/                photos, project previews, designs, map, artwork
  audio/              ambience
  draco/              the Draco decoder for the compressed model
  resume.pdf, resume.docx
```

## Credits

- Owl model: ["Owl Animation Fly"](https://sketchfab.com/3d-models/owl-animation-fly-2d1d4cdd118b4f929c61b13a05909bd4)
  by [GremorySaiyan](https://sketchfab.com/GremorySaiyan), Sketchfab Standard licence.
- Torch model: this work is based on ["Manor Torch"](https://sketchfab.com/3d-models/manor-torch-09ad1f3d3256404d85f30a738e38db68)
  by [RomarovArt](https://sketchfab.com/RomarArt), licensed under
  [CC-BY-4.0](http://creativecommons.org/licenses/by/4.0/) (textures downscaled for the web).
- Fonts: Cinzel, Cormorant Garamond, Inter and Pinyon Script via [Fontsource](https://fontsource.org/) (SIL Open Font License).
- three.js and Vite: MIT licence.
- Posters and designs shown in the Upper Gallery are my own fan and study pieces; the films, artists and
  characters they feature belong to their respective owners.

## Licence

The code is shared for viewing and learning. The castle, the writing, the photographs, the designs and the résumé
are personal work: © 2026 Rasleen Pahuja, all rights reserved. Please don't reuse them without asking.
