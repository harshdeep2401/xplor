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
    'XPLOR set out to convert a floor plan into an explorable home without specialist tools, and the delivered platform performs this conversion end to end in a web browser. An image or DXF drawing becomes an editable plan within seconds and is shown and edited in synchronised 2D and 3D views. Rooms can be furnished from a licensed catalogue with suggestions and one-step restyling, and the home can be explored at eye height or as a dollhouse.',
  ),
  P(
    'The main technical result is an import pipeline whose accuracy was measured at the level of the plan as well as the pixel. The U-Net with a MiT-B3 encoder, trained on CubiCasa5k with a phone-photo augmentation, reached a mean F1 of 0.902 on clean test plans and 0.873 on photo-like versions of them. Through the vectoriser and the bridge, it achieved a wall F1 of 0.943, closed 86.5% of rooms and fitted every door and window to its wall.',
  ),
  P(
    'The measured clean-up rules raised the share of plans with a correct wall count from 48.2% to 63.0%, and the oracle comparison attributed the remaining gap mainly to the model. Three of the four objectives were achieved in full. The walkthrough objective was achieved in the browser but not on VR headsets.',
  ),
  P(
    'The project also produced an engineering base intended for a public beta. It comprises one validated home document with its rules in one place, contracts between the services, about 880 automated tests with high coverage, visual and performance regression checks, secure sessions, private storage and a deployment with low running costs.',
  ),
  H2('6.2 Environmental, Economic and Societal Benefits'),
  P('The platform may offer the following benefits; none of them has yet been measured with users.'),
  bullet('**Environmental:** digital walkthroughs may reduce the use of printed drawings and physical mock-ups and the number of trips made only to judge a space. The 3D view draws frames only when the scene changes, which is expected to lower energy use on users’ devices, and serving the model from existing hardware avoids additional cloud GPU capacity.'),
  bullet('**Economic:** homeowners may visualise a flat or plan a renovation without paying for a 3D modeller, and small agents and builders may obtain walkthroughs of plans without tooling costs. The platform itself is estimated to cost USD 0–25 per month to run.'),
  bullet('**Societal:** people who find plans difficult to read, including first-time buyers and older users, may understand room sizes and furniture fit better before committing money. The use of free, attributed CC0 and CC BY content also demonstrates a licence-aware way of building products.'),
  H2('6.3 Reflections'),
  P(
    'The main lesson for the team was the value of measuring before changing. The proposal planned a YOLOv5 detector, but early trials showed that bounding boxes describe long, thin walls poorly, and the move to segmentation proved more suitable. Later, a model with high pixel scores still produced plans with too many walls, and only a plan-level evaluation with an oracle revealed the cause.',
  ),
  P(
    'A second lesson concerned architecture. Storing a 2D canvas and a 3D scene separately caused repeated data loss and inconsistency, and replacing them with one document and one command layer removed this class of defects.',
  ),
  P(
    'A third lesson concerned decisions. Recording each decision that belonged to the product owner, together with a recommendation, allowed the work to continue without silent assumptions.',
  ),
  H2('6.4 Future Work'),
  P('The following work is planned:'),
  bullet('**VR headsets:** WebXR support will allow the existing walk mode to run on headsets such as the Meta Quest and will complete Objective 3.'),
  bullet('**Model improvement:** the model will be scored on real phone photographs, large plans will be processed in tiles to improve small doors and windows, and the network will be retrained on more varied data with a commercial licence.'),
  bullet('**OCR:** room names and dimension text will be read to type rooms correctly and set the scale automatically.'),
  bullet('**Input and devices:** multi-storey homes, DWG import and touch controls for tablets and phones will be added.'),
  bullet('**Suggestions:** furniture groups and layout scoring will be introduced, and a small local language model will accept requests such as “move the sofa to face the window” through the same validated commands.'),
  bullet('**Photorealistic images:** still images will be rendered with Blender Cycles on the GPU workstation.'),
  bullet('**Public beta:** per-user quotas, onboarding, share links and legal pages will be added, and every key will be rotated before launch.'),

  H1('CHAPTER 7: PROJECT METRICS'),
  H2('7.1 Challenges Faced'),
  P(tref('challenges') + ' lists the main challenges that the team faced and the resolution of each.'),
  ...table(
    'challenges',
    'Challenges faced and their resolution',
    ['Challenge', 'Resolution'],
    [
      ['Bounding-box detection (YOLOv5, as proposed) described thin walls poorly.', 'The team switched to five-class semantic segmentation and compared three architectures under one protocol.'],
      ['The GPU uses the Pascal architecture, which the newest CUDA builds of PyTorch do not support.', 'The CUDA 12.6 build was fixed for training, serving and the Docker images.'],
      ['Vectorisation produced too many walls (stubs, chamfers and split lines).', 'The error types were measured on 40 plans, one rule was added per type, and only rules that helped on the validation set were kept.'],
      ['Wall thickness was uneven, and some windows were larger than their wall.', 'One thickness per wall line and class was introduced, and openings were fitted onto the cleaned wall.'],
      ['The 2D canvas and the 3D scene drifted apart, and furniture was lost on re-conversion.', 'One home-v1 document per project was introduced, both editors used the same commands, and all 70 existing projects were migrated.'],
      ['A large model had to be served cheaply from a computer owned by the team.', 'A Cloudflare Tunnel with a shared secret, no open ports and a non-root container was used.'],
      ['Database migrations through a connection pooler carried session settings to other connections.', 'Migrations were run through the direct host, and tests used a separate database branch with a guard.'],
      ['Realism had to be balanced against browser performance.', 'A fixed scene, budgets in end-to-end tests, merged meshes, shared materials, on-demand frames and High and Low quality settings were introduced.'],
      ['Realistic furniture with clear licences was hard to find.', 'An asset pipeline accepting only CC0 and CC BY content was built, with author, licence and source stored per item and a credits page.'],
    ],
    [0.45, 0.55],
  ),
  H2('7.2 Relevant Subjects'),
  P(tref('subjects') + ' lists the course subjects whose knowledge the project applied.'),
  ...table(
    'subjects',
    'Course subjects applied in the project',
    ['Subject', 'Application in the project'],
    [
      ['Machine Learning and Deep Learning', 'Training and comparison of segmentation networks; loss functions for class imbalance; model selection.'],
      ['Image Processing and Computer Vision', 'Letterboxing, skeletonisation, distance transforms, contours and Douglas–Peucker simplification.'],
      ['Computer Graphics', '3D scene construction, PBR materials, lighting, shadows, AO and collision.'],
      ['Data Structures and Algorithms', 'Wall graphs, union–find, separating-axis tests, polygon operations and greedy pairing.'],
      ['Database Management Systems', 'Relational schema, JSON documents, migrations and row locks for the job queue.'],
      ['Software Engineering', 'Requirements, architecture, contracts, the test pyramid, CI and documentation.'],
      ['Computer Networks', 'HTTP APIs, cookies, cross-origin checks, tunnels and TLS.'],
      ['Operating Systems', 'Processes and containers, GPU memory, background workers and resource limits.'],
      ['Information Security', 'Password hashing, session management, CSRF protection, rate limiting and secret handling.'],
    ],
    [0.35, 0.65],
  ),
  P('[[Replace the subject names with the exact course names and codes from the curriculum.]]'),
  H2('7.3 Interdisciplinary Knowledge Sharing'),
  P(
    'The project required knowledge from several disciplines outside computer science. From **architecture and drafting**, the team learned how walls, doors and windows are drawn, the typical thickness of exterior and interior walls (about 0.25 m and 0.12 m), common ceiling heights (the default wall height is 2.7 m) and the organisation of CAD files into layers and blocks.',
  ),
  P(
    'From **interior design**, the team adopted clearances, circulation space and pairwise relations between pieces of furniture, such as a coffee table in front of a sofa or bedside tables at the head of a bed [29]. These relations became the roles and placement modes of the recommender.',
  ),
  P(
    'From **law and licensing**, the team learned the differences between CC0, CC BY and non-commercial licences and the requirements of attribution. From **human factors**, it learned to design for users without CAD experience: one obvious action per step, undo for every action and no specialist vocabulary. Members shared this knowledge through written plans, design notes and reviews of each workstream.',
  ),
  H2('7.4 Peer Assessment Matrix'),
  P(tref('peer') + ' records the rating that each member gave to the contribution of every member, from 1 (minimum) to 5 (maximum). S1 to S5 denote the members in the order of the cover page.'),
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
      ['Dhruv Garg (102315282)', '3D and VR developer', '3D editor, realism (lighting and materials), walk mode and dollhouse view, and rendering performance.'],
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
      ['1.1', 'Ability to identify and formulate problems related to the computational domain', 'Identified that plan-to-3D conversion requires specialists and that recognition research does not produce editable plans; formulated import as measurable plan-level accuracy.'],
      ['1.2', 'Apply engineering, science and mathematics to obtain analytical, numerical and statistical solutions', 'Applied loss design (Tversky loss and class weights), geometry (skeletons, distance transforms, separating-axis tests and collide-and-slide) and statistics (precision, recall, F1 and IoU) to build and evaluate the pipeline.'],
      ['2.1', 'Design computing systems that meet design and implementation specifications', 'Designed and built a three-service system with JSON Schema contracts, a shared domain package and a deployed web client that meets the SRS.'],
      ['2.2', 'Ability to analyse the economic trade-offs in computing systems', 'Chose an owned GPU behind a tunnel over cloud GPUs, together with free tiers and CC0 and CC BY content, for an estimated running cost of USD 0–25 per month.'],
      ['3.1', 'Prepare and present documents according to computing standards', 'Prepared an SRS following IEEE Std 830, test documentation following IEEE Std 829 and ISO/IEC/IEEE 29119, a model card, architecture and development guidelines, and this report.'],
      ['3.3', 'Communicate effectively with peers using adequate technical knowledge', 'Maintained written plans with decisions and handovers for each workstream, reviews before each commit and reviews with the mentor.'],
      ['4.1', 'Aware of ethical and professional responsibilities', 'Complied with the licences of data and 3D assets, kept personal data out of logs and reported unmet targets openly.'],
      ['4.3', 'Evaluate solutions in environmental, societal and economic contexts', 'Assessed potential reductions in printing and travel, accessibility for non-experts and low running cost (Section 6.2 and the Sustainable Development Goals (SDG) mapping).'],
      ['5.1', 'Participate in the development and selection of ideas to meet objectives', 'Selected segmentation over detection, one home document over two stores and rule-based over learned suggestions for explainability.'],
      ['5.2', 'Plan, share and execute task responsibilities in a team', 'Assigned roles as in ' + tref('roles') + ', planned workstreams with minimum and stretch scope and shared CI checks.'],
      ['6.1', 'Perform experiments and analyse the results obtained', 'Trained and compared three architectures, ran ablations of clean-up rules on the validation set and measured frame rates and draw calls.'],
      ['6.2', 'Analyse and interpret data, make judgements and draw conclusions', 'Used the oracle comparison to attribute the remaining wall-count gap to the model and agreed the 63.0% outcome with the product owner.'],
      ['7.1', 'Explore and use resources to enhance self-learning', 'Learned transformer segmentation, WebGL rendering, DXF, Cloudflare Tunnels and Creative Commons licensing from papers and documentation.'],
    ],
    [0.08, 0.4, 0.52],
    { center: [0] },
  ),
  H2('7.7 Brief Analytical Assessment'),
  P(
    'Measured against its proposal, XPLOR delivered greater depth and a slightly different breadth than planned. The import pipeline, the editors and the end-to-end integration were delivered and measured, using a segmentation model with a transformer encoder instead of the proposed YOLOv5 detector. The walkthrough was delivered in the browser rather than on VR headsets, a deliberate choice to serve homeowners on ordinary computers first. The recommendation system was delivered as an explainable rule-based engine behind an interface that allows a learned model to replace it later.',
  ),
  P(
    'The main weaknesses are measured and documented. The wall-count target is met only on true masks, doors are the weakest class, room types require OCR, real phone photographs have not been scored, the realistic catalogue is built but not yet loaded into the deployed database, and no frame rate has been measured on a laptop.',
  ),
  P(
    'The strengths are equally concrete. The results reported here are produced by reproducible scripts and tests, and the architecture allows each weakness to be addressed without rework elsewhere in the system.',
  ),
]
