const { P, H1, H2, bullet, table, fref, tref } = require('./lib')

const peer = () => {
  const names = ['S1', 'S2', 'S3', 'S4', 'S5']
  return table(
    'peer',
    'Peer assessment matrix (1 = minimum contribution, 5 = maximum contribution)',
    ['Evaluation by ↓ / of →', ...names],
    names.map((n) => [n, ...names.map(() => '[[ ]]')]),
    [0.25, 0.15, 0.15, 0.15, 0.15, 0.15],
    { center: [0, 1, 2, 3, 4, 5] },
  )
}

module.exports = () => [
  H1('CHAPTER 6: CONCLUSIONS AND FUTURE DIRECTIONS'),
  H2('6.1 Conclusions'),
  P(
    'XPLOR was undertaken with the aim of converting a floor plan into an explorable home without recourse to specialised tools, and the delivered platform performs this conversion end to end within a web browser. An image or DXF drawing is converted into an editable plan within seconds and is presented and edited in synchronised 2D and 3D views. Rooms can be furnished from a licensed catalogue with automated suggestions and single-step restyling, and the home can be explored at eye level or in a dollhouse view.',
  ),
  P(
    'The principal technical contribution is an import pipeline whose accuracy was evaluated at the plan level as well as the pixel level. The U-Net with a MiT-B3 encoder, trained on CubiCasa5k with simulated smartphone-photograph augmentation, achieved a mean F1 score of 0.902 on clean test plans and 0.873 on photo-like versions of the same plans. Through the vectorisation stage and the bridge, it achieved a wall F1 score of 0.943, closed 86.5% of rooms and aligned all detected doors and windows with their corresponding walls.',
  ),
  P(
    'The geometric post-processing rules increased the proportion of plans with a correct wall count from 48.2% to 63.0%, and the oracle comparison attributed the remaining shortfall primarily to the model. Three of the four objectives were fully achieved. The walkthrough objective was achieved within the browser but not on VR headsets.',
  ),
  P(
    'The project additionally established an engineering foundation intended to support a public beta. This foundation comprises a single validated home document with centralised rules, contracts between the services, approximately 880 automated tests with high coverage, visual and performance regression checks, secure sessions, private storage and a deployment with low operating costs.',
  ),
  H2('6.2 Environmental, Economic and Societal Benefits'),
  P('The platform may offer the following benefits; none of them has yet been measured through studies with users.'),
  bullet('**Environmental:** digital walkthroughs may reduce reliance on printed drawings and physical mock-ups, as well as the number of journeys undertaken solely to assess a space. The 3D view renders frames only when the scene changes, which is expected to lower energy consumption on users’ devices, and serving the model from existing hardware avoids the need for additional cloud GPU capacity.'),
  bullet('**Economic:** homeowners may visualise a residence or plan a renovation without engaging a professional 3D modeller, and small agencies and builders may obtain walkthroughs of plans without tooling costs. The operating cost of the platform itself is estimated at USD 0–25 per month.'),
  bullet('**Societal:** individuals who find floor plans difficult to interpret, including first-time buyers and older users, may better understand room dimensions and furniture fit before committing financially. The use of free, attributed CC0 and CC BY content also demonstrates a licence-compliant approach to product development.'),
  H2('6.3 Reflections'),
  P(
    'The principal lesson of the project was the value of measurement before modification. The proposal envisaged a YOLOv5 detector, but early trials showed that bounding boxes represent long, thin walls poorly, and the transition to semantic segmentation proved more suitable. Subsequently, a model with high pixel-level scores nevertheless produced plans with an excessive number of walls, and only a plan-level evaluation with an oracle revealed the cause.',
  ),
  P(
    'A second lesson concerned software architecture. Storing a 2D canvas and a 3D scene separately led to repeated data loss and inconsistency; replacing them with a single document and a single command layer eliminated this class of defects.',
  ),
  P(
    'A third lesson concerned decision-making. Documenting each decision that fell to the product owner, together with a recommendation, allowed the work to proceed without implicit assumptions.',
  ),
  H2('6.4 Future Work'),
  P('The following work is planned:'),
  bullet('**VR headsets:** WebXR support will enable the existing navigation mode to run on headsets such as the Meta Quest and will complete Objective 3.'),
  bullet('**Model improvement:** the model will be evaluated on real smartphone photographs, large plans will be processed in tiles to improve the detection of small doors and windows, and the network will be retrained on more diverse, commercially licensed data.'),
  bullet('**OCR:** room names and dimension text will be recognised in order to classify rooms correctly and to set the scale automatically.'),
  bullet('**Input and devices:** support for multi-storey homes, DWG import and touch-based controls for tablets and smartphones will be added.'),
  bullet('**Suggestions:** furniture groupings and layout scoring will be introduced, and a small local language model will accept requests such as “move the sofa to face the window” through the same validated commands.'),
  bullet('**Photorealistic images:** still images will be rendered with Blender Cycles on the GPU workstation.'),
  bullet('**Public beta:** per-user quotas, onboarding, share links and legal pages will be added, and every key will be rotated before launch.'),

  H1('CHAPTER 7: PROJECT METRICS'),
  H2('7.1 Challenges Faced'),
  P(tref('challenges') + ' lists the principal challenges encountered during the project and the resolution of each.'),
  ...table(
    'challenges',
    'Challenges faced and their resolution',
    ['Challenge', 'Resolution'],
    [
      ['Bounding-box detection (YOLOv5, as proposed) represented thin walls poorly.', 'The approach was changed to five-class semantic segmentation, and three architectures were compared under a single protocol.'],
      ['The GPU uses the Pascal architecture, which the most recent CUDA builds of PyTorch do not support.', 'The CUDA 12.6 build was fixed for training, serving and the Docker images.'],
      ['Vectorisation produced an excessive number of walls (stubs, chamfers and fragmented lines).', 'The error types were measured on 40 plans, one rule was introduced per error type, and only rules that improved the validation results were retained.'],
      ['Wall thickness was inconsistent, and some windows were wider than their wall segment.', 'A single thickness per wall line and class was introduced, and openings were fitted onto the post-processed walls.'],
      ['The 2D canvas and the 3D scene became inconsistent, and furniture was lost on re-conversion.', 'A single home-v1 document per project was introduced, both editors were made to use the same commands, and all 70 existing projects were migrated.'],
      ['A large model had to be served economically from team-managed hardware.', 'A Cloudflare Tunnel with a shared secret, no open ports and a non-root container was adopted.'],
      ['Database migrations executed through a connection pooler propagated session settings to other connections.', 'Migrations were executed through the direct host, and tests used a separate database branch protected by a guard.'],
      ['Visual realism had to be balanced against browser performance.', 'A fixed reference scene, budgets in end-to-end tests, merged meshes, shared materials, on-demand rendering and High and Low quality settings were introduced.'],
      ['Realistic furniture models with clear licences were difficult to obtain.', 'An asset pipeline accepting only CC0 and CC BY content was developed, with author, licence and source recorded for each item and a credits page.'],
    ],
    [0.45, 0.55],
  ),
  H2('7.2 Relevant Subjects'),
  P(tref('subjects') + ' lists the course subjects whose knowledge was applied in the project.'),
  ...table(
    'subjects',
    'Course subjects applied in the project',
    ['Subject', 'Application in the project'],
    [
      ['Machine Learning and Deep Learning', 'Training and comparison of segmentation networks; loss functions for class imbalance; model selection.'],
      ['Image Processing and Computer Vision', 'Letterboxing, skeletonisation, distance transforms, contours and Douglas–Peucker simplification.'],
      ['Computer Graphics', '3D scene construction, PBR materials, lighting, shadows, AO and collision detection.'],
      ['Data Structures and Algorithms', 'Wall graphs, union–find, separating-axis tests, polygon operations and greedy pairing.'],
      ['Database Management Systems', 'Relational schema, JSON documents, migrations and row locks for the job queue.'],
      ['Software Engineering', 'Requirements, architecture, contracts, the test pyramid, CI and documentation.'],
      ['Computer Networks', 'HTTP APIs, cookies, cross-origin checks, tunnels and TLS.'],
      ['Operating Systems', 'Processes and containers, GPU memory, background workers and resource limits.'],
      ['Information Security', 'Password hashing, session management, CSRF protection, rate limiting and secret management.'],
    ],
    [0.35, 0.65],
  ),
  P('[[Replace the subject names with the exact course names and codes from the curriculum.]]'),
  H2('7.3 Interdisciplinary Knowledge Sharing'),
  P(
    'The project drew upon knowledge from several disciplines beyond computer science. From **architecture and drafting**, the team acquired an understanding of how walls, doors and windows are represented, the typical thickness of exterior and interior walls (approximately 0.25 m and 0.12 m), common ceiling heights (the default wall height is 2.7 m) and the organisation of CAD files into layers and blocks.',
  ),
  P(
    'From **interior design**, the team adopted principles of clearance, circulation space and pairwise relations between furniture items, such as a coffee table positioned in front of a sofa or bedside tables at the head of a bed [29]. These relations formed the basis of the roles and placement modes of the recommender.',
  ),
  P(
    'From **law and licensing**, the team examined the distinctions between CC0, CC BY and non-commercial licences and the associated attribution requirements. From **human factors**, it learned to design for users without CAD experience: a single evident action per step, undo for every action and the avoidance of specialised terminology. This knowledge was shared among members through written plans, design notes and reviews of each workstream.',
  ),
  H2('7.4 Peer Assessment Matrix'),
  P(tref('peer') + ' records the rating that each member assigned to the contribution of every member, on a scale from 1 (minimum) to 5 (maximum). S1 to S5 denote the members in the order listed on the cover page.'),
  ...peer(),
  P('[[Fill in the ratings agreed by the team. S1 = Rakshit Aggarwal, S2 = Archit Aggarwal, S3 = Amanya Ahuja, S4 = Dhruv Garg, S5 = Harshdeep Jakhar.]]'),
  H2('7.5 Role Playing and Work Schedule'),
  P(tref('roles') + ' lists the role and responsibilities of each member. The work schedule followed the phases in ' + tref('phases') + ' and the Gantt chart in ' + fref('gantt') + '.'),
  ...table(
    'roles',
    'Roles and responsibilities',
    ['Member', 'Role', 'Responsibilities'],
    [
      ['Rakshit Aggarwal (102303472)', 'Project lead; AI and machine learning engineer', 'Timeline and coordination; training and evaluation of the segmentation model; detection pipeline.'],
      ['Archit Aggarwal (102315253)', 'Backend developer', 'API architecture, authentication, jobs, file storage, DXF import and database.'],
      ['Amanya Ahuja (102315268)', 'Frontend developer', 'Interface design in Figma, dashboard and 2D editor, design system, and furniture and suggestion panels.'],
      ['Dhruv Garg (102315282)', '3D and VR developer', '3D editor, realism (lighting and materials), navigation and dollhouse modes, and rendering performance.'],
      ['Harshdeep Jakhar (102315269)', 'Data and testing engineer', 'Dataset preparation, evaluation harness, test strategy and automation, CI and documentation.'],
    ],
    [0.3, 0.22, 0.48],
  ),
  P('[[Adjust the responsibilities to match the work that each member actually carried out.]]'),
  H2('7.6 Student Outcomes Description and Performance Indicators (A–K Mapping)'),
  P(tref('so') + ' maps the student outcomes (SO) of the course to the outcomes achieved in this project.'),
  ...table(
    'so',
    "SO1–SO7 mapping for the course 'UCS794 – Capstone Project'",
    ['SO', 'SO description', 'Outcome'],
    [
      ['1.1', 'Ability to identify and formulate problems related to the computational domain', 'Identified that plan-to-3D conversion requires specialist expertise and that recognition research does not produce editable plans; formulated the import problem in terms of measurable plan-level accuracy.'],
      ['1.2', 'Apply engineering, science and mathematics to obtain analytical, numerical and statistical solutions', 'Applied loss function design (Tversky loss and class weights), computational geometry (skeletons, distance transforms, separating-axis tests and collide-and-slide) and statistics (precision, recall, F1 and IoU) to build and evaluate the pipeline.'],
      ['2.1', 'Design computing systems that meet design and implementation specifications', 'Designed and implemented a three-service system with JSON Schema contracts, a shared domain package and a deployed web client that satisfies the SRS.'],
      ['2.2', 'Ability to analyse the economic trade-offs in computing systems', 'Selected team-managed GPU hardware behind a tunnel in preference to cloud GPUs, together with free service tiers and CC0 and CC BY content, for an estimated operating cost of USD 0–25 per month.'],
      ['3.1', 'Prepare and present documents according to computing standards', 'Prepared an SRS following IEEE Std 830, test documentation following IEEE Std 829 and ISO/IEC/IEEE 29119, a model card, architecture documentation and development guidelines, and this report.'],
      ['3.3', 'Communicate effectively with peers using adequate technical knowledge', 'Maintained written plans with decisions and handovers for each workstream, reviews before each commit and reviews with the mentor.'],
      ['4.1', 'Aware of ethical and professional responsibilities', 'Complied with the licences of data and 3D assets, excluded personal data from logs and reported unmet targets transparently.'],
      ['4.3', 'Evaluate solutions in environmental, societal and economic contexts', 'Assessed potential reductions in printing and travel, accessibility for non-expert users and low operating cost (Section 6.2 and the Sustainable Development Goals (SDG) mapping).'],
      ['5.1', 'Participate in the development and selection of ideas to meet objectives', 'Selected segmentation over detection, a single home document over two separate stores and rule-based over learned suggestions for explainability.'],
      ['5.2', 'Plan, share and execute task responsibilities in a team', 'Assigned roles as in ' + tref('roles') + ', planned workstreams with minimum and stretch scope and shared CI checks.'],
      ['6.1', 'Perform experiments and analyse the results obtained', 'Trained and compared three architectures, conducted ablations of post-processing rules on the validation set and measured frame rates and draw calls.'],
      ['6.2', 'Analyse and interpret data, make judgements and draw conclusions', 'Used the oracle comparison to attribute the remaining wall-count shortfall to the model and agreed the 63.0% outcome with the product owner.'],
      ['7.1', 'Explore and use resources to enhance self-learning', 'Acquired knowledge of transformer-based segmentation, WebGL rendering, DXF, Cloudflare Tunnels and Creative Commons licensing from research papers and technical documentation.'],
    ],
    [0.08, 0.4, 0.52],
    { center: [0] },
  ),
  H2('7.7 Brief Analytical Assessment'),
  P(
    'Relative to its proposal, XPLOR delivered greater depth and a somewhat different breadth than originally planned. The import pipeline, the editors and the end-to-end integration were delivered and quantitatively evaluated, using a segmentation model with a transformer encoder in place of the proposed YOLOv5 detector. The walkthrough was delivered in the browser rather than on VR headsets, a deliberate decision to serve homeowners on standard computers first. The recommendation system was delivered as an explainable rule-based engine behind an interface that permits its later replacement by a learned model.',
  ),
  P(
    'The principal limitations have been measured and documented. The wall-count target is met only on ground-truth masks, doors remain the weakest class, room classification requires OCR, real smartphone photographs have not yet been evaluated, the realistic catalogue has been built but not yet loaded into the deployed database, and no frame rate has been measured on a laptop.',
  ),
  P(
    'The strengths of the work are equally concrete. The results reported here are produced by reproducible scripts and tests, and the architecture allows each limitation to be addressed without rework elsewhere in the system.',
  ),
]
