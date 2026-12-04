const { P, H1, H2, H3, bullet, numbered, table, fref, tref } = require('./lib')

// Style: British spelling (-ise); present tense for facts and aims, past for
// methods and results, present perfect for research trends, future only for
// proposed work; third person; abbreviations defined at first use.
module.exports = () => [
  H1('CHAPTER 1: INTRODUCTION'),
  H2('1.1 Project Overview'),
  P(
    'XPLOR (eXtended Platform for Floor Plan Layout and Realization) is a web platform that converts a two-dimensional (2D) floor plan into an editable drawing and a furnished, walkable three-dimensional (3D) home. A user uploads an image of a plan or a computer-aided design (CAD) drawing in Drawing Exchange Format (DXF). The platform returns the walls, doors, windows and rooms as editable objects within seconds and shows them in a 2D editor and a 3D view. The user can then furnish the rooms from a library of realistic furniture and walk through the result at eye height in the browser, without installing software or learning a modelling tool.',
  ),
  P(
    'The project began in March 2026 as a proposal for an artificial intelligence (AI) pipeline from 2D plans to 3D models and virtual reality (VR) for architects, developers and their clients [1]–[5]. During the year the team narrowed the first audience to homeowners, most of whom have never used a CAD tool. The design principle also changed: a deterministic, tested core with AI at its edges. The trained model proposes walls and openings, and rule-based code checks, cleans and applies them, so that the document a user edits remains valid.',
  ),
  P('The delivered system consists of three services and one shared package:'),
  bullet(
    '**AI service:** a Python service built on FastAPI and PyTorch. A semantic segmentation network, a U-Net decoder [17] on a Mix Transformer (MiT-B3) encoder [16] trained on the CubiCasa5k dataset [12], labels every pixel of a plan as background, wall, door, window or room. A vectoriser then converts the label mask into wall centre lines, openings and room polygons.',
  ),
  bullet(
    '**Main application programming interface (API):** a Node.js service built on Express 5, Prisma and PostgreSQL. It handles accounts and sessions, projects, background jobs, the import bridge, DXF import, the furniture recommender and the restyle planner.',
  ),
  bullet(
    '**Client:** a React 19 and TypeScript web application with a dashboard, a 2D editor built on Konva and a 3D editor built on three.js through React Three Fiber. The 3D editor provides environment lighting, physically based materials, a first-person walk mode and a dollhouse view.',
  ),
  bullet(
    '**@xplor/home:** a shared TypeScript package that defines the single home document (home-v1, in metres) and every command that may change it. Both editors edit the same document through the same rules and share one undo history.',
  ),
  P(
    'The AI service runs on a workstation owned by the team, with an NVIDIA Quadro P6000 graphics processing unit (GPU). The cloud-hosted API reaches it through a Cloudflare Tunnel protected by a shared secret. This arrangement keeps the running cost low while serving a model with 47.4 million parameters.',
  ),

  H3('1.1.1 Technical Terminology'),
  P(tref('terms') + ' defines the technical terms used in this report.'),
  ...table(
    'terms',
    'Technical terms used in this report',
    ['Term', 'Meaning in this project'],
    [
      ['Semantic segmentation', 'Assignment of a class (wall, door, window, room or background) to every pixel of an image.'],
      ['U-Net', 'An encoder–decoder network with skip connections that recovers fine detail; first used for biomedical images [17].'],
      ['MiT-B3', 'The Mix Transformer encoder of SegFormer [16], size B3; a hierarchical vision transformer pretrained on ImageNet [48].'],
      ['Vectorisation', 'Conversion of a pixel mask into geometry: wall centre lines, opening positions and room polygons.'],
      ['Skeletonisation', 'Thinning of a shape to a centre line one pixel wide that keeps its topology [23].'],
      ['Douglas–Peucker algorithm', 'A line simplification algorithm that replaces a pixel path with a few straight segments [22].'],
      ['detection-v1', 'The JavaScript Object Notation (JSON) contract returned by the AI service: walls, doors, windows and rooms in image pixels.'],
      ['home-v1', 'The stored JSON document of a project, in metres; the 2D plan and the 3D scene are both views of it.'],
      ['Command', 'A named, validated change to the home document (for example, adding a wall or moving an item).'],
      ['Physically based rendering (PBR)', 'Rendering in which materials are described by colour, roughness and metalness and lit consistently [32].'],
      ['Ambient occlusion (AO)', 'Darkening of creases and corners that receive less ambient light, computed in screen space [33].'],
      ['DXF', 'Autodesk’s text format for exchanging CAD drawings [37].'],
      ['glTF and GLB', 'The standard format for 3D models on the web (ISO/IEC 12113) and its binary form [36].'],
      ['Cloudflare Tunnel', 'An outbound connection that publishes a local service on the internet without opening a port [41].'],
    ],
    [0.3, 0.7],
  ),

  H3('1.1.2 Problem Statement'),
  P(
    'A homeowner who wants to see how a flat would look, or whether furniture would fit, usually has only an image or a Portable Document Format (PDF) file of the floor plan. Professional workflows rebuild such a plan by hand in CAD, model it in a 3D package and export it to a rendering or game engine. This process takes hours to days and requires several specialist tools.',
  ),
  P(
    'Automatic floor-plan recognition has been studied extensively [1], [12]–[15], but published systems typically stop at pixel labels or at a static model. They do not produce clean geometry that a user can edit, and they are not packaged as products for non-experts.',
  ),
  P(
    '**Problem:** to build a platform that converts a floor-plan image or DXF drawing into an accurate, editable home model, allows a non-expert to furnish it and to walk through it in a browser, and measures the accuracy of the conversion rather than assuming it.',
  ),

  H3('1.1.3 Goal'),
  P(
    'The goal is a deployed web platform on which a first-time user can go from a plan to a furnished 3D walkthrough within a few minutes. Import accuracy is to be reported on a held-out test set of 400 plans, and the engineering quality (tests, security and reproducibility) is to be sufficient for a public beta.',
  ),

  H3('1.1.4 Solution'),
  P(
    'XPLOR divides the problem into one probabilistic step and several deterministic steps. The probabilistic step is the segmentation network, which the team selected and tuned by experiment. All later steps are rule-based and tested: the vectoriser and its clean-up rules, the bridge that joins wall ends and fits openings, the home document and its command rules, the 3D scene builder, the walk physics and the furniture recommender. A JSON Schema contract defines each boundary, so a better model can replace the current one without changes downstream. Chapter 3 describes the solution and Chapter 4 its design.',
  ),

  H2('1.2 Need Analysis'),
  P(
    'Floor plans are the most common description of a home, yet many people find them hard to interpret. Wall thickness, door swings and scale are abstract on paper, so buyers, tenants and owners who plan a renovation may misjudge room sizes and furniture fit. Digital 3D visualisation addresses this problem, but the tools that produce it are designed for professionals.',
  ),
  P(
    'Floor-plan analysis has been studied for more than a decade. Research has moved from rule-based systems for clean scans [25], [26] to deep neural networks [1], [12]–[15]. Kalervo et al. showed that even a strong multi-task model required substantial post-processing before its output became usable geometry [12].',
  ),
  P(
    'Recent systems that convert plans into VR scenes show that an end-to-end pipeline is valuable but fragile. Fréville et al. generated Unreal Engine scenes from detected plans, but reported a mean average precision (mAP) of about 0.53 on real plans and depended on a game engine on the user’s machine [3], [4]. Park and Kim reported high wall accuracy, but only on clean orthogonal plans and with manual correction [2]. CAD-based approaches were exact but required structured drawings that homeowners rarely have [9]–[11].',
  ),
  P('XPLOR therefore addresses four needs:'),
  bullet('**Accessibility:** a browser-based tool that requires no installation, offers undo for every action and avoids CAD vocabulary.'),
  bullet('**Measured accuracy:** import quality reported with plan-level measures (wall count, closed rooms and opening fit) as well as pixel scores.'),
  bullet('**One pipeline:** image and CAD input, 2D editing, 3D viewing, furnishing and walkthrough in one product instead of four tools.'),
  bullet('**Low cost:** free, permissively licensed 3D content and a hosting design estimated at 0–25 US dollars (USD) per month, so that the platform can be offered free during a beta.'),

  H2('1.3 Research Gaps'),
  P('The literature survey in Chapter 2 identified six research gaps. Each gap shaped a design decision in XPLOR.'),
  ...numbered([
    '**Pixel labels are not editable geometry.** Most recognition studies report segmentation or detection scores [1], [12], [14], [16]. The conversion of masks into a clean wall graph, with consistent thickness and openings placed on walls, receives little attention [12], [13], [15]. XPLOR treats vectorisation as a separate, measured step.',
    '**Evaluation stops at the pixel.** Published work reports intersection over union (IoU), F1 score or mAP [1], [3], [7], [14], which indicate little about whether the resulting plan is usable. XPLOR adds plan-level measures: wall runs within 15% of the true count, closed rooms, wall-centre F1, thickness spread and openings that fit their wall.',
    '**Robustness to photographs is rarely tested.** Models are usually trained and scored on clean scans, and cross-dataset results drop sharply [1], [3]. XPLOR trains with a simulated phone-photo augmentation and reports clean and photo-like test results separately.',
    '**Raster and CAD inputs are handled separately.** CAD systems require structured drawings and use no learning [9]–[11], whereas learning systems ignore CAD [1], [2]. XPLOR accepts both input types and converts them into the same home document.',
    '**Generated models are static.** Plan-to-3D and plan-to-VR systems output a model or a game level [2]–[4], [6] without an editing loop that keeps the plan valid. XPLOR keeps one editable document and applies rules to every change.',
    '**Furniture layout research runs offline.** Layout optimisation [29], [30] and learned scene synthesis [31] operate on clean room shapes in research code, not on plans that a user has just imported. XPLOR places furniture in imported rooms with a deterministic, explainable recommender.',
  ]),

  H2('1.4 Problem Definition and Scope'),
  P(
    '**Definition.** Given a floor-plan image in Portable Network Graphics (PNG) or Joint Photographic Experts Group (JPEG) format, or an ASCII DXF drawing of one storey of a residential building, the system must produce a home-v1 document whose walls, doors, windows and rooms match the plan. It must present the document in synchronised 2D and 3D editors, allow the user to furnish and restyle it, and support a first-person walkthrough in a desktop web browser.',
  ),
  P('The following items are **in scope**:'),
  bullet('image import through the trained segmentation model and the vectoriser, and DXF import with layer selection and units;'),
  bullet('2D editing of walls, curved walls, doors, windows, labels and furniture, with measuring and scale calibration, and 3D editing of furniture, shapes, lights, imported models and materials;'),
  bullet('real-time realism (environment light, sun shadows, AO, PBR floors and walls, ceilings and glass), a walk mode with collision and a dollhouse view;'),
  bullet('a furniture catalogue with licence metadata, styles, a suggestion engine and one-step restyling; and'),
  bullet('accounts, security, background jobs, private file storage, automated tests, continuous integration (CI) and a low-cost deployment.'),
  P(
    'The following items are **out of scope** for this semester: multi-storey buildings, DWG (AutoCAD drawing) files, PDF and hand-drawn input, optical character recognition (OCR) of room names and dimensions, VR headsets, photorealistic offline rendering, touch controls and billing.',
  ),

  H2('1.5 Assumptions and Constraints'),
  P(tref('assume') + ' lists the assumptions on which the design rests, and ' + tref('constr') + ' lists the constraints under which the project was developed.'),
  ...table(
    'assume',
    'Assumptions',
    ['S. No.', 'Assumption'],
    [
      ['1', 'Users upload clean digital plan images (exports or scans) of one storey of a home. The training augmentation targets phone photographs, but real photographs have not been scored.'],
      ['2', 'Users work on a desktop or laptop computer with a keyboard, a mouse and a current browser that supports WebGL 2 (Chrome, Edge or Firefox).'],
      ['3', 'Plans resemble the residential drawings in CubiCasa5k (Finnish apartments and houses); plans from other drafting traditions may need calibration or fine-tuning.'],
      ['4', 'An image does not state its scale; the user sets it with the Calibrate tool when real sizes matter. DXF files state their units in the $INSUNITS header, or the user confirms them.'],
      ['5', 'The GPU workstation is switched on during demonstrations. When it is off, the rest of the application continues to work and image import reports that it is temporarily unavailable.'],
      ['6', 'Third-party services (Neon, Cloudflare and Resend) remain available within their free or low-cost tiers.'],
    ],
    [0.1, 0.9],
    { center: [0] },
  ),
  ...table(
    'constr',
    'Constraints',
    ['S. No.', 'Constraint'],
    [
      ['1', '**Hardware:** the only GPU is a Quadro P6000 (Pascal architecture, compute capability 6.1). PyTorch must use a Compute Unified Device Architecture (CUDA) 12.6 build, because newer builds no longer support Pascal. One training run takes about four hours.'],
      ['2', '**Budget:** hosting must remain within about USD 0–25 per month, and 3D content must be free and licensed under Creative Commons Zero (CC0) or Creative Commons Attribution (CC BY).'],
      ['3', '**Licence of the training data:** CubiCasa5k is distributed for non-commercial use (CC BY-NC 4.0), so the trained model is treated as non-commercial.'],
      ['4', '**Model format:** the model is served directly in PyTorch, without export to another runtime and without a fallback detector; if it cannot load, the AI service reports itself unavailable.'],
      ['5', '**Platform:** development takes place on Windows, and every service must remain runnable on Windows with npm and uv.'],
      ['6', '**Rendering budget:** the reference scene must stay within 300 draw calls and 500,000 triangles so that the 3D view runs on ordinary laptops.'],
      ['7', '**Data safety:** automated tests run only against a separate test database, and the main database receives schema migrations only through a reviewed deployment command.'],
    ],
    [0.1, 0.9],
    { center: [0] },
  ),

  H2('1.6 Standards'),
  P(tref('standards') + ' lists the standards and specifications that guided the design, documentation and testing of XPLOR.'),
  ...table(
    'standards',
    'Standards followed',
    ['Standard', 'Where it is applied'],
    [
      ['IEEE Std 830-1998 [43]', 'Structure of the Software Requirements Specification (SRS) in Section 2.3.'],
      ['ISO/IEC/IEEE 29119 [49] and IEEE Std 829', 'Test plan, test design and test case documentation in Section 5.4.'],
      ['ISO/IEC 25010:2011 [44]', 'Quality attributes for the non-functional requirements (performance efficiency, security, maintainability and usability).'],
      ['Open Worldwide Application Security Project (OWASP) Top 10, 2021 [42]', 'Security review: access control, injection-safe queries, session cookies, rate limits and security logging.'],
      ['Request for Comments (RFC) 6265', 'Session cookie attributes (httpOnly, Secure and SameSite).'],
      ['JSON Schema 2020-12', 'The four data contracts (home-v1, scene-v1, canvas-v2 and detection-v1) shared by the three services.'],
      ['glTF 2.0, ISO/IEC 12113:2022 [36]', 'Furniture models, GLB export and texture and mesh compression.'],
      ['DXF reference [37]', 'CAD import: entities, layers, blocks and units.'],
      ['Creative Commons CC0 and CC BY 4.0 [45]', 'Licensing and attribution of every catalogue item and texture.'],
      ['Web Content Accessibility Guidelines (WCAG) 2.1, as guidance', 'Labels, keyboard shortcuts and focus behaviour in the editors; not formally audited.'],
      ['IEEE citation style', 'References in Appendix A.'],
    ],
    [0.34, 0.66],
  ),

  H2('1.7 Objectives'),
  P('The mentor approved the following objectives at the proposal stage; Section 5.7 reports the extent to which each was met.'),
  ...numbered([
    'To develop an AI-based system that converts 2D floor plans into accurate, structured models suitable for 3D generation and editing.',
    'To design and implement an interactive editor in which users modify layouts, place objects and customise materials through an intuitive drag-and-drop interface.',
    'To enable immersive walkthroughs of the generated 3D environments, in which users navigate and explore the space.',
    'To integrate an end-to-end pipeline that connects 2D input, 3D generation, editing and walkthrough within one platform.',
  ]),

  H2('1.8 Methodology Used'),
  P(
    'The project followed an iterative, measurement-driven methodology. The team organised the work into workstreams: foundations F1–F9, followed by product workstreams P1 (import accuracy), P2 (realism), P3 (walkthrough) and P5 (catalogue and styles). Each workstream started from a written plan with a minimum scope and a stretch scope.',
  ),
  P(
    'Each workstream began by measuring the current state with an evaluation set, a performance probe or a screenshot baseline. The team then changed one element at a time and closed the workstream only when all automated checks passed and the results were recorded. Questions that belonged to the product owner were written down with a recommendation and answered before work continued.',
  ),
  P(
    'The AI component followed an experimental method. The team trained three segmentation architectures on the same data split and augmentation and compared them on a fixed test set. It then evaluated the chosen model end to end through the real import code against vector ground truth, and accepted or rejected each post-processing rule according to its effect on the validation set. Chapter 3 describes the methodology in full.',
  ),

  H2('1.9 Project Outcomes and Deliverables'),
  P(tref('deliv') + ' lists the deliverables of the project and their status at the time of writing.'),
  ...table(
    'deliv',
    'Deliverables',
    ['S. No.', 'Deliverable', 'Status'],
    [
      ['1', 'Trained MiT-B3 U-Net floor-plan segmenter with a model card and a standalone inference script', 'Delivered'],
      ['2', 'AI service with vectoriser, wall clean-up, thickness classes, authentication and an evaluation harness', 'Delivered'],
      ['3', 'Main API with accounts, projects, jobs, image and DXF import, suggestions and restyling', 'Delivered'],
      ['4', 'Web client with a dashboard, a 2D editor and a 3D editor with realism, walk and dollhouse modes', 'Delivered'],
      ['5', 'Shared home document package (@xplor/home) and four JSON Schema contracts', 'Delivered'],
      ['6', 'Furniture catalogue pipeline and 95 realistic CC0 and CC BY items with credits', 'Built; upload to cloud storage in progress'],
      ['7', 'Automated tests (unit, integration, end-to-end, visual and performance) and CI', 'Delivered'],
      ['8', 'Docker images, Cloudflare Tunnel hosting of the AI service and a deployment guide', 'Delivered; public deployment in progress'],
      ['9', 'Documentation: architecture, development guidelines, plans and this report', 'Delivered'],
    ],
    [0.1, 0.62, 0.28],
    { center: [0] },
  ),

  H2('1.10 Novelty of Work'),
  P('The work differs from the surveyed systems in five respects:'),
  bullet('**Plan-level evaluation through the real import code.** The evaluation harness passes the model output through the same server code that users receive and scores it against the vector labels of CubiCasa5k. An “oracle” run on the true mask separates model errors from vectoriser errors: on true masks the vectoriser placed 80.0% of plans within 15% of the true wall count, whereas the model reached 63.0%.'),
  bullet('**One document, several views, one set of rules.** Both editors, the importers, the recommender and the restyle planner change the home through the same validated commands. This design prevents any of these paths from storing an invalid home, and every action is one undo step.'),
  bullet('**Photo-robust training with separate reporting.** A camera simulation (perspective, lighting, shadows, blur, noise and compression artefacts) is applied to 90% of training images, and results are reported separately for clean and simulated-photo test images.'),
  bullet('**Deterministic, explainable furniture placement and restyling** in rooms detected from an image, with a rule check that rejects any suggestion or restyle that creates a new conflict.'),
  bullet('**Low-cost serving of a large model** from a GPU owned by the team through an authenticated tunnel, while the rest of the product continues to work when that machine is off.'),
]
