const L = require('./lib')
const { d, P, C, H1, H2, table, reg, reset, runs, numberingConfig, styles, TEXT_W, fs } = L
const REFS = require('./refs')
const OUT = process.argv[2]

const team = [
  ['102303472', 'Rakshit Aggarwal'],
  ['102315253', 'Archit Aggarwal'],
  ['102315268', 'Amanya Ahuja'],
  ['102315282', 'Dhruv Garg'],
  ['102315269', 'Harshdeep Jakhar'],
]
const TITLE = 'XPLOR: eXtended Platform for Floor Plan Layout and Realization'
const MENTOR = 'Dr. Prashant Singh Rana'

const cp = (text, size = 24, bold = true, after = 120, color) =>
  new d.Paragraph({
    alignment: d.AlignmentType.CENTER,
    spacing: { after, line: 276 },
    children: runs(text, { size, bold, color }),
  })

function cover() {
  return [
    new d.Paragraph({ spacing: { before: 600 }, children: [] }),
    cp(TITLE, 36, true, 480),
    cp('Capstone Project Report', 28, true, 120),
    cp('End-Semester Evaluation', 28, true, 480),
    cp('Submitted by:', 26, true, 200),
    ...team.map(([r, n]) => cp(`(${r})  ${n.toUpperCase()}`, 24, true, 60)),
    new d.Paragraph({ spacing: { after: 200 }, children: [] }),
    cp('BE Fourth Year – COE [[check year and branch]]', 24, true, 120),
    cp('CPG No: 196', 24, true, 300),
    cp('Under the Mentorship of', 24, false, 80),
    cp(MENTOR, 24, true, 60),
    cp('Associate Professor', 24, false, 300),
    new d.Paragraph({
      alignment: d.AlignmentType.CENTER,
      spacing: { after: 300 },
      children: [new d.ImageRun({ type: 'png', data: fs.readFileSync('logo_0.png'), transformation: { width: 200, height: 97 } })],
    }),
    cp('Computer Science and Engineering Department', 26, true, 60),
    cp('Thapar Institute of Engineering and Technology, Patiala', 26, true, 60),
    cp('December 2026', 26, true, 0),
  ]
}

// Signature table without a numbered caption (does not count in the List of Tables).
function signTable() {
  const out = table(null, 'Team members', ['Roll No.', 'Name', 'Signature'], team.map(([r, n]) => [r, n, '']), [0.25, 0.45, 0.3], { center: [0] }).slice(1)
  reg.ntab -= 1
  reg.lot.pop()
  return out
}

function frontMatter() {
  const out = []
  out.push(H1('ABSTRACT'))
  for (const t of [
    'Converting a floor plan into a three-dimensional (3D) space that users can explore typically requires computer-aided design (CAD), modelling and rendering tools, along with the expertise to operate them. Although research on automated floor-plan recognition has reported promising pixel-level performance, it has not consistently produced clean, editable geometry or accessible products for non-expert users. This report presents XPLOR, a web-based platform that converts floor-plan images or Drawing Exchange Format (DXF) files into editable home layouts and furnished, navigable 3D environments directly in the browser.',
    'A U-Net architecture with a Mix Transformer (MiT-B3) encoder segments floor-plan images into five classes: background, walls, doors, windows and rooms. The network was trained on the CubiCasa5k dataset using simulated smartphone-photograph augmentation. It achieved a mean F1 score of 0.902 and a mean intersection over union (IoU) of 0.828 on 400 clean test plans, alongside a mean F1 score of 0.873 on photo-like versions of the same plans, outperforming the U-Net ResNet-34 and DeepLabV3+ baselines.',
    'A vectorisation pipeline converts the predicted segmentation masks into wall centre lines, openings and room polygons, and geometric post-processing rules further improve the resulting geometry. When evaluated using the actual import pipeline against vector ground truth, the system achieved a wall F1 score of 0.943, successfully closed 86.5% of rooms, aligned all detected doors and windows with their corresponding walls, and increased the proportion of plans with a correct wall count from 48.2% to 63.0%. DXF drawings are imported with exact geometry by pairing wall faces to derive centre lines.',
    'All views operate on a shared home document through validated commands, ensuring that edits follow consistent rules and can be undone. The 3D environment incorporates environment lighting, soft shadows, ambient occlusion and physically based materials within a fixed rendering budget, alongside first-person navigation and a dollhouse view. The system comprises a React client, an Express application programming interface (API) backed by PostgreSQL, and a FastAPI service that runs the segmentation model on team-managed graphics processing unit (GPU) hardware. Its estimated monthly operating cost ranges from USD 0 to 25, and approximately 880 automated tests validate the system.',
    '**Keywords:** floor-plan recognition, semantic segmentation, SegFormer, U-Net, vectorisation, 3D reconstruction, web 3D, furniture layout, virtual walkthrough.',
  ])
    out.push(P(t))

  out.push(H1('DECLARATION'))
  out.push(
    P(`We hereby declare that the design principles and working prototype model of the project entitled **${TITLE}** is an authentic record of our own work carried out in the Computer Science and Engineering Department, TIET, Patiala, under the guidance of **${MENTOR}** during the 7th semester (2026). [[check semester]]`),
  )
  out.push(P('Date: [[date]]', { before: 240 }))
  out.push(...signTable())
  out.push(P('*Counter Signed By:*', { before: 360 }))
  out.push(P('Mentor:', { after: 600 }))
  out.push(P(`**${MENTOR}**`, { after: 0, line: 276 }))
  out.push(P('Associate Professor', { after: 0, line: 276 }))
  out.push(P('Computer Science & Engineering Department', { after: 0, line: 276 }))
  out.push(P('TIET, Patiala', { line: 276 }))

  out.push(H1('ACKNOWLEDGEMENT'))
  out.push(P(`We would like to express our sincere thanks to our mentor, **${MENTOR}**, for his guidance, encouragement and technical insight throughout this project. His feedback at every stage helped us to keep the work focused and methodologically rigorous. [[check pronoun with the mentor]]`))
  out.push(P('We are also thankful to [[Name of the Head of Department]], Head, Computer Science and Engineering Department, the entire faculty and staff of the department, and our friends who devoted their valuable time and helped us in all possible ways towards the successful completion of this project. We thank all those who have contributed directly or indirectly to this project, including the authors of the CubiCasa5k dataset and the open-source projects and free 3D asset libraries on which XPLOR is built.'))
  out.push(P('Lastly, we would like to thank our families for their unyielding love and encouragement. They always wanted the best for us and we admire their determination and sacrifice.'))
  out.push(P('Date: [[date]]', { before: 240 }))
  out.push(...signTable())

  out.push(H1('TABLE OF CONTENTS'))
  out.push(new d.TableOfContents('Table of Contents', { hyperlink: true, headingStyleRange: '1-3' }))
  out.push(P('[[In Word: right-click the table above and choose Update Field → Update entire table.]]', { align: d.AlignmentType.LEFT }))

  out.push(H1('LIST OF TABLES'))
  out.push(new d.TableOfContents('List of Tables', { hyperlink: true, captionLabelIncludingNumbers: 'Table' }))
  out.push(H1('LIST OF FIGURES'))
  out.push(new d.TableOfContents('List of Figures', { hyperlink: true, captionLabelIncludingNumbers: 'Figure' }))

  out.push(H1('LIST OF ABBREVIATIONS'))
  const ab = [
    ['2D / 3D', 'Two-dimensional / three-dimensional'], ['AI', 'Artificial intelligence'], ['AO', 'Ambient occlusion'],
    ['API', 'Application programming interface'], ['CAD', 'Computer-aided design'],
    ['CC0', 'Creative Commons Zero (public domain dedication)'], ['CC BY', 'Creative Commons Attribution licence'],
    ['CC BY-NC', 'Creative Commons Attribution–NonCommercial licence'], ['CDN', 'Content delivery network'],
    ['CI', 'Continuous integration'], ['CNN', 'Convolutional neural network'], ['CPU', 'Central processing unit'],
    ['CSG', 'Constructive solid geometry'], ['CSRF', 'Cross-site request forgery'],
    ['CUDA', 'Compute Unified Device Architecture'], ['DWG', 'AutoCAD drawing format'], ['DXF', 'Drawing Exchange Format'],
    ['FCN', 'Fully convolutional network'], ['FN / FP / TP', 'False negatives / false positives / true positives'],
    ['fps', 'Frames per second'], ['FR', 'Functional requirement'], ['GAN', 'Generative adversarial network'],
    ['glTF / GLB', 'GL Transmission Format / its binary form'], ['GPU', 'Graphics processing unit'],
    ['HTTP(S)', 'Hypertext Transfer Protocol (Secure)'], ['IoU', 'Intersection over union'],
    ['JPEG', 'Joint Photographic Experts Group (image format)'], ['JSON', 'JavaScript Object Notation'],
    ['KTX2', 'Khronos Texture 2.0'], ['mAP', 'Mean average precision'], ['MiT', 'Mix Transformer (SegFormer encoder)'],
    ['OCR', 'Optical character recognition'], ['ORM', 'Object-relational mapping'],
    ['OWASP', 'Open Worldwide Application Security Project'], ['PBR', 'Physically based rendering'],
    ['PDF', 'Portable Document Format'], ['PNG', 'Portable Network Graphics'], ['R-CNN', 'Region-based convolutional neural network'],
    ['REST', 'Representational state transfer'], ['RFC', 'Request for Comments'], ['S3', 'Amazon Simple Storage Service'],
    ['SDG', 'Sustainable Development Goal'], ['SO', 'Student outcome'], ['SRS', 'Software Requirements Specification'],
    ['SVG', 'Scalable Vector Graphics'], ['TLS', 'Transport Layer Security'], ['USD', 'US dollars'], ['VR', 'Virtual reality'],
    ['WCAG', 'Web Content Accessibility Guidelines'], ['XML', 'Extensible Markup Language'], ['YOLO', 'You Only Look Once (detector)'],
  ]
  const border = { style: d.BorderStyle.SINGLE, size: 4, color: '000000' }
  const none = { style: d.BorderStyle.NONE, size: 0, color: 'FFFFFF' }
  const W = [Math.round(TEXT_W * 0.25), TEXT_W - Math.round(TEXT_W * 0.25)]
  out.push(
    new d.Table({
      width: { size: TEXT_W, type: d.WidthType.DXA },
      columnWidths: W,
      rows: ab.map(
        ([a, b]) =>
          new d.TableRow({
            children: [a, b].map(
              (t, i) =>
                new d.TableCell({
                  width: { size: W[i], type: d.WidthType.DXA },
                  borders: { top: border, bottom: border, left: none, right: none },
                  margins: { top: 40, bottom: 40, left: 80, right: 80 },
                  children: [new d.Paragraph({ spacing: { line: 240 }, children: [new d.TextRun({ text: t, bold: i === 0, size: 22 })] })],
                }),
            ),
          }),
      ),
    }),
  )
  return out
}

function references() {
  const out = [H1('APPENDIX A: REFERENCES')]
  out.push(new d.Paragraph({ spacing: { after: 240 }, children: [] }))
  const order = [...reg.cites.entries()].sort((a, b) => a[1] - b[1])
  for (const [old, n] of order) {
    const text = REFS[old]
    if (!text) throw new Error('missing reference ' + old)
    const parts = text.split(/(\*[^*]+\*)/).filter(Boolean)
    out.push(
      new d.Paragraph({
        alignment: d.AlignmentType.JUSTIFIED,
        spacing: { line: 240, after: 100 },
        indent: { left: 600, hanging: 600 },
        children: [
          new d.TextRun({ text: `[${n}]\t` }),
          ...parts.map((p) => (p.startsWith('*') ? new d.TextRun({ text: p.slice(1, -1), italics: true }) : new d.TextRun(p))),
        ],
        tabStops: [{ type: d.TabStopType.LEFT, position: 600 }],
      }),
    )
  }
  return out
}

function appendixB() {
  return [
    H1('APPENDIX B: PLAGIARISM REPORT'),
    P('[[Attach the plagiarism report generated by the department’s tool here.]]'),
    H1('SUSTAINABLE DEVELOPMENT GOALS (SDG) MAPPING REPORT'),
    P('**CPG No:** 196', { after: 60 }),
    P(`**Project Title:** ${TITLE}`, { after: 60 }),
    P('**SDGs Mapped:**'),
    H2('SDG 9 – Industry, Innovation and Infrastructure'),
    P('The project applies deep learning, real-time 3D graphics and a low-cost cloud architecture to automate a task that currently requires specialised software and expertise. It demonstrates how team-managed GPU hardware, open-source software and free service tiers can deliver an AI service as a usable product, which may support innovation in digital tools for the construction and housing sector.'),
    H2('SDG 11 – Sustainable Cities and Communities'),
    P('By enabling homeowners, tenants and prospective buyers to interpret floor plans, room dimensions and furniture fit before purchasing, renting or renovating a property, XPLOR may support better-informed housing decisions and make spatial planning accessible to individuals without technical training.'),
    H2('SDG 12 – Responsible Consumption and Production'),
    P('Digital walkthroughs may reduce reliance on printed drawings and physical mock-ups, the number of journeys undertaken solely to assess a space and the purchase of furniture that does not fit. The rendering engine draws frames only when the scene changes, which is expected to reduce energy consumption on users’ devices.'),
    P('**Technologies Used**', { after: 60 }),
    P('Deep learning (semantic segmentation with a transformer encoder), computer vision, web 3D graphics (WebGL, three.js), cloud computing, PostgreSQL, Docker and secure tunnelling.'),
  ]
}

function content() {
  return {
    front: frontMatter(),
    main: [...require('./ch1')(), ...require('./ch2')(), ...require('./ch3')(), ...require('./ch4')(), ...require('./ch5')(), ...require('./ch67')()],
  }
}

// Pass 1 collects figure / table numbers and citation order; pass 2 builds.
reset(1)
content()
reset(2)
const { front, main } = content()
const tail = [...references(), ...appendixB()]

const footer = new d.Footer({
  children: [new d.Paragraph({ alignment: d.AlignmentType.CENTER, children: [new d.TextRun({ children: [d.PageNumber.CURRENT], size: 22 })] })],
})
const page = {
  size: { width: 11906, height: 16838 },
  margin: { top: 1440, bottom: 1440, right: 1440, left: 2160, footer: 600 },
}
const doc = new d.Document({
  creator: 'XPLOR team (CPG 196)',
  title: TITLE,
  features: { updateFields: true },
  styles: styles(),
  numbering: { config: numberingConfig() },
  sections: [
    { properties: { page }, children: cover() },
    { properties: { page: { ...page, pageNumbers: { start: 1, formatType: d.NumberFormat.LOWER_ROMAN } } }, footers: { default: footer }, children: front },
    { properties: { page: { ...page, pageNumbers: { start: 1, formatType: d.NumberFormat.DECIMAL } } }, footers: { default: footer }, children: [...main, ...tail] },
  ],
})
d.Packer.toBuffer(doc).then((buf) => {
  fs.writeFileSync(OUT, buf)
  console.log('written', OUT, buf.length, 'bytes;', reg.nfig, 'figures,', reg.ntab, 'tables,', reg.cites.size, 'references')
})
