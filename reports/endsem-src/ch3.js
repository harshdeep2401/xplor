const { P, H1, H2, bullet, numbered, table, figure, fref, tref } = require('./lib')
const F = (f) => 'C:/xplor/reports/endsem-figures/' + f

module.exports = () => [
  H1('CHAPTER 3: METHODOLOGY ADOPTED'),
  H2('3.1 Investigative Techniques'),
  P('**Investigative technique involved: EXPERIMENTAL.**'),
  P(
    'XPLOR is a deep-learning project whose central research question was addressed through structured experiments with controls, independent variables and dependent variables. The question concerned the accuracy with which a floor-plan image can be converted into an editable home model. This structure corresponds to the definition of the experimental technique: a controlled investigation designed to test hypotheses.',
  ),
  P(
    'Two fixed reference detectors served as controls on the same 400 held-out test plans. An OpenCV heuristic represented the classical approach, and an \u201coracle\u201d that vectorised the ground-truth mask represented an ideal model. The independent variables were the network architecture (U-Net with ResNet-34, DeepLabV3+ with ResNet-50 and U-Net with MiT-B3), the input condition (clean scan or simulated smartphone photograph) and each post-processing parameter (spur length, chamfer length, axis-snap angle and thickness mode).',
  ),
  P(
    'The dependent variables were computed by an evaluation script. For segmentation, these were per-class F1 and IoU. For the import, they were plan-level measures: wall F1, the proportion of plans with a wall count within 15% of the ground truth, the number of plans with at least twice the true count, closed rooms, wall-centre F1, thickness spread and openings that fit their wall. The expected effect of each change was documented before the change was made and was then tested against these measures.',
  ),
  P(
    'The experiments followed a fixed protocol. The official CubiCasa5k split (4,200 training, 400 validation and 400 test plans) was retained throughout. All architectures were trained with identical augmentation, loss function, schedule and input size, and the final model was selected on the validation set according to its mean F1 on simulated photographs. Post-processing rules were tuned on the validation split and only subsequently reported on the test split; consequently, no design decision was informed by the test results.',
  ),
  P(
    'Each evaluation run recorded the hash of the plan list, the hash of the model weights, the device, the library versions and a hash of the output of each detector. Where a change was intended to preserve behaviour, an unchanged output hash confirmed that it did so.',
  ),
  P(
    'The same approach was applied beyond the model. For realism, a fixed three-room scene and a fixed camera path established a baseline of frame rate, draw calls and triangle count, against which each lighting or material change was measured; screenshot baselines with a tolerance detected unintended visual changes. For navigation and furniture placement, unit tests used constructed rooms with known correct outcomes, for example that a body of radius 0.25 m must pass through a door 0.7 m wide. Rules that did not improve the measured outcome were removed: a line-alignment rule, for instance, reduced wall F1 by 0.007 on the validation set without other benefit and was therefore discarded.',
  ),

  H2('3.2 Proposed Solution'),
  P('The solution is a pipeline of seven stages, each with a defined input and output contract. Section 5.3 describes the algorithms of each stage in detail.'),
  ...numbered([
    '**Segmentation.** The plan image is letterboxed to 512 \u00d7 512 pixels on a white canvas and passed through the U-Net MiT-B3 network, which outputs scores for five classes; the most probable class for each pixel is mapped back to the original resolution.',
    '**Vectorisation.** Wall, door and window pixels are combined into a single structure mask, which is skeletonised and traced into a graph; paths are simplified with the Douglas\u2013Peucker algorithm; doors and windows are converted into openings from their minimum-area rectangles; and room regions are converted into polygons.',
    '**Geometric post-processing.** Graph rules remove spurious branches and fragments, square or collapse corner chamfers, merge collinear segments and snap walls that are nearly horizontal or vertical to the principal axes. Thickness is then measured from the distance transform, classified as exterior or interior and made uniform along each wall line.',
    '**Bridge to the home document.** The API joins wall endpoints that nearly meet, splits walls at T-junctions, attaches each opening to its corresponding wall and fits its width, and converts pixel coordinates to metres to create the home-v1 document.',
    '**Editing.** The 2D and 3D editors apply validated commands from @xplor/home; rooms, conflicts and the 3D scene are derived from the document and are never stored.',
    '**3D realism and walkthrough.** The scene builder constructs walls with openings, floors, ceilings, door and window models and PBR materials; the navigation logic moves a body using a collide-and-slide method against walls, doors and furniture.',
    '**Furnishing.** The recommender determines which items each room lacks according to its type and places each item at the first collision-free candidate position; restyling replaces items with items of the same role in another style, as a single command.',
  ]),
  P('DXF files enter the pipeline at stage 4 through a server-side parser that pairs the two face lines of each wall into a centre line with a measured thickness. CAD and image inputs therefore share all subsequent stages.'),

  H2('3.3 Work Breakdown Structure'),
  P(
    fref('wbs') + ' presents the work breakdown structure, which divides the project into six work packages. ' + fref('gantt') + ' presents the schedule as executed from March to December 2026, and ' + tref('phases') + ' summarises the outcome of each phase. Work before August (requirements, dataset preparation and model experiments) followed the proposal plan; dates from August onward are drawn from the project\u2019s status reports and plans.',
  ),
  ...figure('wbs', F('fig_wbs.png'), 'Work breakdown structure', 5.8),
  ...figure('gantt', F('fig_gantt.png'), 'Project schedule, March to December 2026', 5.8),
  ...table(
    'phases',
    'Development phases and outcomes',
    ['Phase', 'Period', 'Outcome'],
    [
      ['Requirements and proposal', 'March\u2013April 2026', 'Proposal, literature survey and objectives approved by the mentor.'],
      ['Dataset and model', 'April\u2013September 2026', 'CubiCasa5k converted to five-class masks; three architectures trained and compared; MiT-B3 U-Net selected.'],
      ['Deterministic core (Phases 0\u20132)', 'August 2026', 'Portable configuration, Docker and CI, data contracts and a deterministic drawing-to-3D converter.'],
      ['Image import (Phases 3 and 3b)', 'September\u2013October 2026', 'Upload, detection and 2D editor with trace layer and calibration; trained model integrated and evaluated; tunnel hosting.'],
      ['Interface and editor features (Phases 4\u20135)', 'October 2026', 'Notifications, design tokens, metric units and measurement, multiple selection, copy and paste, and gizmo modes.'],
      ['Suggestion engine (Phase 6)', 'November 2026', 'Structured 3D saves, a 120-item catalogue and a rule-based recommender with collision-free placement.'],
      ['Foundations F1\u2013F9', 'November 2026', 'Validation, error handling and logging, tests, job queue, private storage, cookie-based sessions, runtime safety, AI service checks and a single home document.'],
      ['P1: accurate import', '29 November 2026', 'Plan-level evaluation, wall post-processing, thickness classes, opening fitting and DXF import.'],
      ['P2: realism; P3: walkthrough', '30 November 2026', 'Environment lighting, AO, PBR materials, ceilings, and door and window models; navigation and dollhouse modes.'],
      ['P5: catalogue and styles', '1\u20133 December 2026', 'Asset pipeline, 95 realistic items, styles, style-aware suggestions and restyling.'],
    ],
    [0.32, 0.22, 0.46],
  ),

  H2('3.4 Tools and Technologies Used'),
  P(tref('tools') + ' lists the tools and technologies used in each layer of the system.'),
  ...table(
    'tools',
    'Tools and technologies used',
    ['Layer', 'Technology (version)', 'Purpose'],
    [
      ['Model training', 'Python 3.12, PyTorch 2 (CUDA 12.6 build), segmentation-models-pytorch 0.5.0, timm', 'Training and inference of the segmentation network'],
      ['AI service', 'FastAPI, Uvicorn, OpenCV, scikit-image, NumPy, Pydantic, uv', 'Serving, vectorisation, validation and environment management'],
      ['Client', 'React 19, TypeScript (strict mode), Vite 8, Tailwind CSS', 'Single-page web application'],
      ['2D editor', 'Konva 10 and react-konva', 'Canvas drawing and hit-testing'],
      ['3D editor', 'three.js 0.184, React Three Fiber 9, drei, postprocessing (N8AO)', 'Rendering, controls and AO'],
      ['Shared domain', '@xplor/home (TypeScript)', 'Home document, commands, rooms and navigation logic'],
      ['Server', 'Node.js 22, Express 5, Zod, pino, tsx', 'API, validation and structured logging'],
      ['Data', 'PostgreSQL (Neon), Prisma 6', 'Persistence, migrations and test branch'],
      ['Storage', 'Local disk and Cloudflare R2 (S3 interface)', 'Private uploads and the furniture catalogue'],
      ['Assets', 'glTF-Transform, KTX2 (Khronos Texture 2.0) textures, Draco, meshopt', 'Model compression and validation pipeline'],
      ['Authentication and email', 'bcrypt, Firebase Authentication (Google), Resend', 'Password hashing, Google sign-in and account email'],
      ['Testing', 'Vitest, Supertest, React Testing Library, Mock Service Worker, Playwright, pytest, ruff, mypy', 'Unit, integration, end-to-end, visual and performance tests'],
      ['Development operations', 'Docker, Docker Compose, GitHub Actions, Cloudflare Tunnel (cloudflared)', 'Containerisation, CI and exposure of the AI service'],
      ['Design and documentation', 'Figma, Markdown, matplotlib', 'Interface design, documentation and report figures'],
    ],
    [0.17, 0.48, 0.35],
  ),
]
