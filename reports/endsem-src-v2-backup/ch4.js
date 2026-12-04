const { P, H1, H2, H3, bullet, table, figure, shot, fref, tref } = require('./lib')
const F = (f) => 'C:/xplor/reports/endsem-figures/' + f

module.exports = () => [
  H1('CHAPTER 4: DESIGN SPECIFICATIONS'),
  H2('4.1 System Architecture'),
  P(
    'The system has three deployable parts and one shared library, as the component diagram in ' + fref('arch') + ' shows. The **client** runs entirely in the browser and contains a dashboard, a 2D editor and a 3D editor, all of which change the home only through the commands of the shared **@xplor/home** package. The **main API** manages accounts, projects, background jobs, imports and the furniture services; it stores data in PostgreSQL and files in object storage. The **AI service** runs on the GPU workstation and is reachable only through an authenticated Cloudflare Tunnel.',
  ),
  ...figure('arch', F('fig_architecture.png'), 'Component diagram of the XPLOR architecture', 5.8),
  P('Five design rules govern the architecture. Each rule removed a class of defects found earlier in the project:'),
  bullet('**One stored document per project.** Earlier versions stored a 2D canvas and a separate 3D scene, which drifted apart. Since workstream F9, a project is one home-v1 document in metres, and the 2D plan and 3D scene are derived views.'),
  bullet('**Contracts at every boundary.** The three services share four JSON Schemas (home-v1, scene-v1, canvas-v2 and detection-v1). TypeScript types are generated from them, and a CI step fails if the types differ from the schemas.'),
  bullet('**Rules in one place.** The function applyHomeCommand in @xplor/home is the only function that changes a home. It requires that openings lie on a wall, that furniture stays inside the plan, that a change creates no new conflict and that wall edits leave no furniture stranded.'),
  bullet('**Replaceable probabilistic parts.** The detector and the recommender sit behind interfaces (detection-v1 and a Recommender type), so that a better model can replace either without downstream changes.'),
  bullet('**Independence from the GPU machine.** Only image import depends on the AI service, and the readiness check of the API never calls it.'),

  H2('4.2 Design Level Diagrams'),
  H3('4.2.1 Data Model'),
  P(
    fref('er') + ' shows the main database tables and their relationships. A **User** owns many **Projects**. Each project stores its home-v1 document as JSON, together with a document version used for optimistic concurrency control: a save that carries an older version is rejected with the error 409 DOCUMENT_CONFLICT.',
  ),
  P(
    'The remaining tables support background work, the catalogue and security. **Jobs** record background work such as an image import, with a status, an attempt count and a lock expiry, so that a job held by a failed worker is picked up again. **Assets** hold the furniture catalogue, with style, author, licence and source stored in their metadata. **AuthToken** stores hashed single-use tokens for email confirmation and password reset, and **AuditLog** records security events.',
  ),
  ...figure('er', F('fig_er.png'), 'Entity\u2013relationship diagram of the main tables', 5.8),
  H3('4.2.2 Home Document and Command Layer'),
  P(
    'A home-v1 document contains levels, and each level contains walls, openings, items and labels, together with a project style. Walls have a start, an end, a thickness and an optional curvature and height. Openings (doors and windows) refer to a wall and store their position along it, width, height and sill height. Items (furniture, shapes, lights and imported models) store their position, rotation, size and appearance.',
  ),
  P(
    'Rooms are not stored. They are found as closed loops of walls and named from the labels inside them. ' + tref('layers') + ' summarises the layers of this design and the components that use each layer.',
  ),
  ...table(
    'layers',
    'Layers of the home document design',
    ['Layer', 'Contents', 'Users'],
    [
      ['Contract', 'home-v1.schema.json (JSON Schema 2020-12)', 'Client, server and migration scripts'],
      ['Commands', 'addWalls, updateWall, addOpenings, addItems, moveObjects, transformItem, removeObjects, rescalePlan, setStyle, batch and others, each validated', 'Both editors, the importers, the recommender and the restyle planner'],
      ['Rules', 'Openings on walls, items inside the plan, no new conflicts and no stranded furniture', 'applyHomeCommand (single entry point)'],
      ['History', 'Undo and redo stacks of commands with their inverses', 'Both editors (one shared history)'],
      ['Derivations', 'Rooms, room names and types, conflicts, surfaces, scene-v1 and walk obstacles', '2D drawing, 3D builder and walk mode'],
    ],
    [0.18, 0.5, 0.32],
  ),
  H3('4.2.3 Behaviour of an Image Import'),
  P(
    fref('seq') + ' shows the sequence of messages in an image import. The browser uploads the image, and the API stores it privately, creates a pending job and responds at once. A worker claims the job with a row lock (SKIP LOCKED), so that two workers never take the same job. The worker sends the image to the AI service with the shared secret, validates the returned detection-v1 document, runs the bridge and stores the new home document. Meanwhile, the browser polls the job and opens the editor when the job completes.',
  ),
  P(
    'Failures are handled without losing the user\u2019s work. If the AI service is unreachable, the job is retried with increasing delays and finally fails with a clear message. The editor still opens with the image as a trace layer, so that the user can draw over it by hand.',
  ),
  ...figure('seq', F('fig_sequence.png'), 'Sequence diagram of an image import', 5.8),

  H2('4.3 User Interface Diagrams'),
  P(
    'The user interface was designed in Figma and implemented with shared components (buttons, dialogs, form fields and notifications) on one set of design tokens. The main screens are the dashboard (' + fref('ui_dash') + '), the 2D editor (' + fref('ui_2d') + ') and the 3D editor (' + fref('ui_3d') + '). The 2D and 3D editors are two views of one editor page with a switch in the top bar, so a user moves between them without saving or converting.',
  ),
  ...shot('ui_dash', 'Dashboard with project cards and the Import Floor Plan and New Project buttons', 'Dashboard'),
  ...shot('ui_2d', '2D editor with the toolbar, an imported plan with its trace layer and the properties panel', '2D editor with an imported plan'),
  ...shot('ui_3d', '3D editor in Edit mode with the furniture library and the Suggestions and Restyle panels', '3D editor'),
]
