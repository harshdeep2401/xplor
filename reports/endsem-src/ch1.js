const { P, H1, H2, H3, bullet, numbered, table, fref, tref } = require('./lib')

// Style: British spelling (-ise); present tense for facts and aims, past for
// methods and results, present perfect for research trends, future only for
// proposed work; third person; abbreviations defined at first use; formal
// academic register.
module.exports = () => [
  H1('CHAPTER 1: INTRODUCTION'),
  H2('1.1 Project Overview'),
  P(
    'XPLOR (eXtended Platform for Floor Plan Layout and Realization) is a web-based platform that converts a two-dimensional (2D) floor plan into an editable drawing and a furnished, navigable three-dimensional (3D) environment. The user uploads either an image of a floor plan or a computer-aided design (CAD) drawing in Drawing Exchange Format (DXF). Within seconds, the platform returns the walls, doors, windows and rooms as editable objects and presents them in a 2D editor and a 3D view. The user may subsequently furnish the rooms from a library of realistic furniture models and explore the result at eye level in the browser, without installing software or acquiring proficiency in a modelling tool.',
  ),
  P(
    'The project originated in March 2026 as a proposal for an artificial intelligence (AI) pipeline that converts 2D plans into 3D models and virtual reality (VR) environments for architects, developers and their clients [1]–[5]. During the course of the year, the primary target audience was narrowed to homeowners, the majority of whom have no prior experience with CAD software. The guiding design principle was revised accordingly to a deterministic, thoroughly tested core with AI components at its periphery. The trained model proposes walls and openings, and rule-based code subsequently verifies, refines and applies them, thereby ensuring that the document edited by the user remains valid at all times.',
  ),
  P('The delivered system comprises three services and one shared package:'),
  bullet(
    '**AI service:** a Python service built on FastAPI and PyTorch. A semantic segmentation network, consisting of a U-Net decoder [17] on a Mix Transformer (MiT-B3) encoder [16] trained on the CubiCasa5k dataset [12], assigns every pixel of a plan to one of five classes: background, wall, door, window or room. A vectorisation stage then converts the resulting label mask into wall centre lines, openings and room polygons.',
  ),
  bullet(
    '**Main application programming interface (API):** a Node.js service built on Express 5, Prisma and PostgreSQL. It is responsible for user accounts and sessions, projects, background jobs, the import bridge, DXF import, the furniture recommender and the restyle planner.',
  ),
  bullet(
    '**Client:** a React 19 and TypeScript web application comprising a dashboard, a 2D editor built on Konva and a 3D editor built on three.js through React Three Fiber. The 3D editor provides environment lighting, physically based materials, a first-person navigation mode and a dollhouse view.',
  ),
  bullet(
    '**@xplor/home:** a shared TypeScript package that defines the single home document (home-v1, expressed in metres) together with every command permitted to modify it. Both editors operate on the same document under the same rules and share a single undo history.',
  ),
  P(
    'The AI service is hosted on team-managed workstation hardware equipped with an NVIDIA Quadro P6000 graphics processing unit (GPU). The cloud-hosted API communicates with it through a Cloudflare Tunnel secured by a shared secret. This arrangement maintains a low operating cost while serving a model of 47.4 million parameters.',
  ),

  H3('1.1.1 Technical Terminology'),
  P(tref('terms') + ' defines the technical terms used throughout this report.'),
  ...table(
    'terms',
    'Technical terms used in this report',
    ['Term', 'Meaning in this project'],
    [
      ['Semantic segmentation', 'The assignment of a class (wall, door, window, room or background) to every pixel of an image.'],
      ['U-Net', 'An encoder–decoder network with skip connections that recovers fine spatial detail; originally proposed for biomedical image segmentation [17].'],
      ['MiT-B3', 'The Mix Transformer encoder of SegFormer [16], size B3; a hierarchical vision transformer pretrained on ImageNet [48].'],
      ['Vectorisation', 'The conversion of a pixel mask into geometric primitives: wall centre lines, opening positions and room polygons.'],
      ['Skeletonisation', 'The thinning of a shape to a centre line of one-pixel width that preserves its topology [23].'],
      ['Douglas–Peucker algorithm', 'A line simplification algorithm that approximates a pixel path by a small number of straight segments [22].'],
      ['detection-v1', 'The JavaScript Object Notation (JSON) contract returned by the AI service, describing walls, doors, windows and rooms in image pixel coordinates.'],
      ['home-v1', 'The stored JSON document of a project, expressed in metres; the 2D plan and the 3D scene are both derived views of it.'],
      ['Command', 'A named, validated modification of the home document (for example, the addition of a wall or the relocation of an item).'],
      ['Physically based rendering (PBR)', 'A rendering approach in which materials are described by colour, roughness and metalness and are lit in a physically consistent manner [32].'],
      ['Ambient occlusion (AO)', 'The darkening of creases and corners that receive less ambient light, computed in screen space [33].'],
      ['DXF', 'The text-based format developed by Autodesk for the exchange of CAD drawings [37].'],
      ['glTF and GLB', 'The standard format for 3D models on the web (ISO/IEC 12113) and its binary form [36].'],
      ['Cloudflare Tunnel', 'An outbound connection that exposes a local service to the internet without opening an inbound network port [41].'],
    ],
    [0.3, 0.7],
  ),

  H3('1.1.2 Problem Statement'),
  P(
    'A homeowner who wishes to visualise a residence, or to determine whether particular furniture would fit, typically possesses only an image or a Portable Document Format (PDF) file of the floor plan. Professional workflows reconstruct such a plan manually in CAD software, model it in a 3D modelling package and export it to a rendering or game engine. This process requires several hours to days and depends on multiple specialised tools.',
  ),
  P(
    'Automated floor-plan recognition has been studied extensively [1], [12]–[15]; however, published systems generally terminate at pixel-level labels or at a static model. They do not produce clean geometry that a user can edit, nor are they packaged as products suitable for non-expert users.',
  ),
  P(
    '**Problem:** to develop a platform that converts a floor-plan image or DXF drawing into an accurate, editable home model, enables a non-expert user to furnish and explore it within a web browser, and quantitatively measures the accuracy of the conversion rather than assuming it.',
  ),

  H3('1.1.3 Goal'),
  P(
    'The goal is a deployed web platform on which a first-time user can progress from a floor plan to a furnished 3D walkthrough within a few minutes. Import accuracy is to be reported on a held-out test set of 400 plans, and the engineering quality of the system, with respect to testing, security and reproducibility, is to be sufficient for a public beta release.',
  ),

  H3('1.1.4 Solution'),
  P(
    'XPLOR decomposes the problem into one probabilistic stage and several deterministic stages. The probabilistic stage is the segmentation network, which was selected and tuned experimentally. All subsequent stages are rule-based and tested: the vectorisation stage and its post-processing rules, the bridge that joins wall endpoints and fits openings, the home document and its command rules, the 3D scene builder, the navigation physics and the furniture recommender. Each interface between components is defined by a JSON Schema contract, so that an improved model can replace the current one without requiring downstream changes. Chapter 3 describes the solution, and Chapter 4 presents its design.',
  ),

  H2('1.2 Need Analysis'),
  P(
    'Floor plans constitute the most common representation of a home, yet many people find them difficult to interpret. Wall thickness, door swings and scale are abstract on paper, and consequently prospective buyers, tenants and owners planning a renovation may misjudge room dimensions and furniture fit. Digital 3D visualisation addresses this difficulty; however, the tools that produce such visualisations are designed for professional users.',
  ),
  P(
    'Floor-plan analysis has been an active research area for more than a decade. Research has progressed from rule-based systems for clean scans [25], [26] to deep neural networks [1], [12]–[15]. Kalervo et al. demonstrated that even a strong multi-task model required substantial post-processing before its output could be used as geometry [12].',
  ),
  P(
    'Recent systems that convert plans into VR scenes indicate that an end-to-end pipeline is valuable but fragile. Fréville et al. generated Unreal Engine scenes from detected plans, but reported a mean average precision (mAP) of approximately 0.53 on real plans and relied on a game engine installed on the user’s machine [3], [4]. Park and Kim reported high wall accuracy, but only on clean orthogonal plans and with manual correction [2]. CAD-based approaches were exact, but they required structured drawings that homeowners seldom possess [9]–[11].',
  ),
  P('XPLOR therefore addresses four needs:'),
  bullet('**Accessibility:** a browser-based tool that requires no installation, supports undo for every action and avoids CAD-specific terminology.'),
  bullet('**Measured accuracy:** import quality reported through plan-level measures (wall count, closed rooms and opening fit) in addition to pixel-level scores.'),
  bullet('**Integrated pipeline:** image and CAD input, 2D editing, 3D visualisation, furnishing and walkthrough within a single product rather than four separate tools.'),
  bullet('**Low cost:** free, permissively licensed 3D content and a hosting design with an estimated cost of 0–25 US dollars (USD) per month, enabling the platform to be offered free of charge during a beta phase.'),

  H2('1.3 Research Gaps'),
  P('The literature survey presented in Chapter 2 identified six research gaps, each of which informed a design decision in XPLOR.'),
  ...numbered([
    '**Pixel labels do not constitute editable geometry.** Most recognition studies report segmentation or detection scores [1], [12], [14], [16]. The conversion of masks into a clean wall graph, with consistent thickness and openings positioned on walls, has received comparatively little attention [12], [13], [15]. XPLOR treats vectorisation as a distinct, quantitatively evaluated stage.',
    '**Evaluation is confined to the pixel level.** Published work reports intersection over union (IoU), F1 score or mAP [1], [3], [7], [14], which provide limited insight into whether the resulting plan is usable. XPLOR introduces plan-level measures: wall runs within 15% of the true count, closed rooms, wall-centre F1, thickness spread and openings that fit their wall.',
    '**Robustness to photographs is rarely evaluated.** Models are typically trained and evaluated on clean scans, and cross-dataset performance declines substantially [1], [3]. XPLOR is trained with simulated smartphone-photograph augmentation and reports results on clean and photo-like test images separately.',
    '**Raster and CAD inputs are handled by separate systems.** CAD-based systems require structured drawings and employ no learning [9]–[11], whereas learning-based systems disregard CAD input [1], [2]. XPLOR accepts both input types and converts them into the same home document.',
    '**Generated models are static.** Plan-to-3D and plan-to-VR systems produce a model or a game level [2]–[4], [6] without an editing loop that preserves the validity of the plan. XPLOR maintains a single editable document and applies rules to every modification.',
    '**Furniture layout research is conducted offline.** Layout optimisation [29], [30] and learned scene synthesis [31] operate on clean room shapes in research code rather than on plans that a user has just imported. XPLOR places furniture in imported rooms using a deterministic and explainable recommender.',
  ]),

  H2('1.4 Problem Definition and Scope'),
  P(
    '**Definition.** Given a floor-plan image in Portable Network Graphics (PNG) or Joint Photographic Experts Group (JPEG) format, or an ASCII DXF drawing of a single storey of a residential building, the system shall produce a home-v1 document whose walls, doors, windows and rooms correspond to the plan. It shall present this document in synchronised 2D and 3D editors, enable the user to furnish and restyle it, and support a first-person walkthrough in a desktop web browser.',
  ),
  P('The following items are **in scope**:'),
  bullet('image import through the trained segmentation model and the vectorisation stage, and DXF import with layer selection and unit handling;'),
  bullet('2D editing of walls, curved walls, doors, windows, labels and furniture, with measurement and scale calibration, and 3D editing of furniture, shapes, lights, imported models and materials;'),
  bullet('real-time realism (environment lighting, sun shadows, AO, PBR floors and walls, ceilings and glass), a navigation mode with collision detection and a dollhouse view;'),
  bullet('a furniture catalogue with licence metadata, styles, a suggestion engine and single-step restyling; and'),
  bullet('user accounts, security, background jobs, private file storage, automated tests, continuous integration (CI) and a low-cost deployment.'),
  P(
    'The following items are **out of scope** for this semester: multi-storey buildings, DWG (AutoCAD drawing) files, PDF and hand-drawn input, optical character recognition (OCR) of room names and dimensions, VR headsets, photorealistic offline rendering, touch-based controls and billing.',
  ),

  H2('1.5 Assumptions and Constraints'),
  P(tref('assume') + ' lists the assumptions on which the design is based, and ' + tref('constr') + ' lists the constraints under which the project was developed.'),
  ...table(
    'assume',
    'Assumptions',
    ['S. No.', 'Assumption'],
    [
      ['1', 'Users upload clean digital floor-plan images (exports or scans) of a single storey of a home. The training augmentation targets smartphone photographs; however, real photographs have not yet been evaluated.'],
      ['2', 'Users operate a desktop or laptop computer with a keyboard, a mouse and a current browser that supports WebGL 2 (Chrome, Edge or Firefox).'],
      ['3', 'Input plans resemble the residential drawings in CubiCasa5k (Finnish apartments and houses); plans from other drafting traditions may require calibration or fine-tuning.'],
      ['4', 'An image does not specify its scale; the user sets it with the Calibrate tool when real dimensions are required. DXF files specify their units in the $INSUNITS header, or the user confirms them.'],
      ['5', 'The GPU workstation is operational during demonstrations. When it is unavailable, the remainder of the application continues to function, and image import reports that it is temporarily unavailable.'],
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
      ['1', '**Hardware:** the only available GPU is a Quadro P6000 (Pascal architecture, compute capability 6.1). PyTorch must therefore use a Compute Unified Device Architecture (CUDA) 12.6 build, as newer builds no longer support the Pascal architecture. A single training run requires approximately four hours.'],
      ['2', '**Budget:** hosting must remain within approximately USD 0–25 per month, and 3D content must be free and licensed under Creative Commons Zero (CC0) or Creative Commons Attribution (CC BY).'],
      ['3', '**Licence of the training data:** CubiCasa5k is distributed for non-commercial use (CC BY-NC 4.0); the trained model is therefore treated as non-commercial.'],
      ['4', '**Model format:** the model is served directly in PyTorch, without export to another runtime and without a fallback detector; if the model cannot be loaded, the AI service reports itself as unavailable.'],
      ['5', '**Platform:** development is conducted on Windows, and every service must remain executable on Windows with npm and uv.'],
      ['6', '**Rendering budget:** the reference scene must remain within 300 draw calls and 500,000 triangles so that the 3D view performs adequately on standard laptops.'],
      ['7', '**Data safety:** automated tests are executed only against a separate test database, and the main database receives schema migrations exclusively through a reviewed deployment command.'],
    ],
    [0.1, 0.9],
    { center: [0] },
  ),

  H2('1.6 Standards'),
  P(tref('standards') + ' lists the standards and specifications that guided the design, documentation and testing of XPLOR.'),
  ...table(
    'standards',
    'Standards followed',
    ['Standard', 'Application'],
    [
      ['IEEE Std 830-1998 [43]', 'Structure of the Software Requirements Specification (SRS) in Section 2.3.'],
      ['ISO/IEC/IEEE 29119 [49] and IEEE Std 829', 'Documentation of the test plan, test design and test cases in Section 5.4.'],
      ['ISO/IEC 25010:2011 [44]', 'Quality attributes for the non-functional requirements (performance efficiency, security, maintainability and usability).'],
      ['Open Worldwide Application Security Project (OWASP) Top 10, 2021 [42]', 'Security review: access control, injection-safe queries, session cookies, rate limiting and security logging.'],
      ['Request for Comments (RFC) 6265', 'Session cookie attributes (httpOnly, Secure and SameSite).'],
      ['JSON Schema 2020-12', 'The four data contracts (home-v1, scene-v1, canvas-v2 and detection-v1) shared by the three services.'],
      ['glTF 2.0, ISO/IEC 12113:2022 [36]', 'Furniture models, GLB export, and texture and mesh compression.'],
      ['DXF reference [37]', 'CAD import: entities, layers, blocks and units.'],
      ['Creative Commons CC0 and CC BY 4.0 [45]', 'Licensing and attribution of every catalogue item and texture.'],
      ['Web Content Accessibility Guidelines (WCAG) 2.1, as guidance', 'Labels, keyboard shortcuts and focus behaviour in the editors; not formally audited.'],
      ['IEEE citation style', 'References in Appendix A.'],
    ],
    [0.34, 0.66],
  ),

  H2('1.7 Objectives'),
  P('The following objectives were approved by the mentor at the proposal stage; Section 5.7 reports the extent to which each was achieved.'),
  ...numbered([
    'To develop an AI-based system that converts 2D floor plans into accurate, structured models suitable for 3D generation and editing.',
    'To design and implement an interactive editor in which users modify layouts, place objects and customise materials through an intuitive drag-and-drop interface.',
    'To enable immersive walkthroughs of the generated 3D environments, in which users navigate and explore the space.',
    'To integrate an end-to-end pipeline that connects 2D input, 3D generation, editing and walkthrough within a single platform.',
  ]),

  H2('1.8 Methodology Used'),
  P(
    'The project followed an iterative, measurement-driven methodology. The work was organised into workstreams: foundations F1–F9, followed by the product workstreams P1 (import accuracy), P2 (realism), P3 (walkthrough) and P5 (catalogue and styles). Each workstream commenced from a written plan that defined a minimum scope and a stretch scope.',
  ),
  P(
    'Each workstream began by establishing a quantitative baseline of the current state, using an evaluation set, a performance probe or a screenshot baseline. A single element was then modified at a time, and a workstream was concluded only when all automated checks had passed and the results had been recorded. Questions requiring a decision by the product owner were documented together with a recommendation and resolved before work proceeded.',
  ),
  P(
    'The AI component followed an experimental method. Three segmentation architectures were trained on the same data split with identical augmentation and compared on a fixed test set. The selected model was subsequently evaluated end to end through the actual import pipeline against vector ground truth, and each post-processing rule was accepted or rejected on the basis of its effect on the validation set. Chapter 3 describes the methodology in full.',
  ),

  H2('1.9 Project Outcomes and Deliverables'),
  P(tref('deliv') + ' lists the deliverables of the project and their status at the time of writing.'),
  ...table(
    'deliv',
    'Deliverables',
    ['S. No.', 'Deliverable', 'Status'],
    [
      ['1', 'Trained MiT-B3 U-Net floor-plan segmentation model with a model card and a standalone inference script', 'Delivered'],
      ['2', 'AI service with vectorisation, wall post-processing, thickness classification, authentication and an evaluation harness', 'Delivered'],
      ['3', 'Main API with user accounts, projects, jobs, image and DXF import, suggestions and restyling', 'Delivered'],
      ['4', 'Web client with a dashboard, a 2D editor and a 3D editor with realism, navigation and dollhouse modes', 'Delivered'],
      ['5', 'Shared home document package (@xplor/home) and four JSON Schema contracts', 'Delivered'],
      ['6', 'Furniture catalogue pipeline and 95 realistic CC0 and CC BY items with attribution', 'Delivered; published to cloud storage and loaded into the deployed database'],
      ['7', 'Automated tests (unit, integration, end-to-end, visual and performance) and CI', 'Delivered'],
      ['8', 'Docker images, Cloudflare Tunnel hosting of the AI service and a deployment guide', 'Delivered; public deployment in progress'],
      ['9', 'Documentation: architecture, development guidelines, plans and this report', 'Delivered'],
    ],
    [0.1, 0.62, 0.28],
    { center: [0] },
  ),

  H2('1.10 Novelty of Work'),
  P('The work differs from the surveyed systems in five respects:'),
  bullet('**Plan-level evaluation through the actual import pipeline.** The evaluation harness passes the model output through the same server code that serves users and scores it against the vector annotations of CubiCasa5k. An “oracle” run on the ground-truth mask separates model errors from vectorisation errors: on ground-truth masks, the vectorisation stage placed 80.0% of plans within 15% of the true wall count, whereas the model achieved 63.0%.'),
  bullet('**A single document, multiple views and one set of rules.** Both editors, the importers, the recommender and the restyle planner modify the home exclusively through the same validated commands. This design prevents any of these paths from storing an invalid home, and every action constitutes a single undo step.'),
  bullet('**Photo-robust training with separate reporting.** A camera simulation (perspective distortion, lighting variation, shadows, blur, noise and compression artefacts) is applied to 90% of training images, and results are reported separately for clean and simulated-photograph test images.'),
  bullet('**Deterministic and explainable furniture placement and restyling** in rooms detected from an image, with a rule check that rejects any suggestion or restyle that would introduce a new conflict.'),
  bullet('**Low-cost serving of a large model** on team-managed GPU hardware through an authenticated tunnel, while the remainder of the product continues to function when that machine is unavailable.'),
]
