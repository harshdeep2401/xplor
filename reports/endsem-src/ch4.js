const { P, H1, H2, H3, bullet, table, figure, shot, fref, tref } = require('./lib')
const F = (f) => 'C:/xplor/reports/endsem-figures/' + f

module.exports = () => [
  H1('CHAPTER 4: DESIGN SPECIFICATIONS'),
  H2('4.1 System Architecture'),
  P(
    'The system comprises three deployable components and one shared library, as illustrated by the component diagram in ' + fref('arch') + '. The **client** executes entirely in the browser and contains a dashboard, a 2D editor and a 3D editor, all of which modify the home exclusively through the commands of the shared **@xplor/home** package. The **main API** manages user accounts, projects, background jobs, imports and the furniture services; it stores structured data in PostgreSQL and files in object storage. The **AI service** runs on the GPU workstation and is accessible only through an authenticated Cloudflare Tunnel.',
  ),
  ...figure('arch', F('fig_architecture.png'), 'Component diagram of the XPLOR architecture', 5.8),
  P('Five design principles govern the architecture, each of which eliminated a class of defects identified earlier in the project:'),
  bullet('**A single stored document per project.** Earlier versions stored a 2D canvas and a separate 3D scene, which became inconsistent over time. Since workstream F9, each project is represented by a single home-v1 document in metres, and the 2D plan and 3D scene are derived views.'),
  bullet('**Contracts at every boundary.** The three services share four JSON Schemas (home-v1, scene-v1, canvas-v2 and detection-v1). TypeScript types are generated from these schemas, and a CI step fails if the types diverge from them.'),
  bullet('**Centralised rules.** The function applyHomeCommand in @xplor/home is the only function permitted to modify a home. It requires that openings lie on a wall, that furniture remains within the plan, that a change introduces no new conflict and that wall edits leave no furniture stranded.'),
  bullet('**Replaceable probabilistic components.** The detector and the recommender are accessed through interfaces (detection-v1 and a Recommender type), so that an improved model can replace either without downstream changes.'),
  bullet('**Independence from the GPU workstation.** Only image import depends on the AI service, and the readiness check of the API never invokes it.'),

  H2('4.2 Design Level Diagrams'),
  H3('4.2.1 Data Model'),
  P(
    fref('er') + ' presents the principal database tables and their relationships. A **User** owns many **Projects**. Each project stores its home-v1 document as JSON, together with a document version used for optimistic concurrency control: a save that carries an outdated version is rejected with the error 409 DOCUMENT_CONFLICT.',
  ),
  P(
    'The remaining tables support background processing, the catalogue and security. **Jobs** record background tasks such as an image import, with a status, an attempt count and a lock expiry, so that a job held by a failed worker is reclaimed. **Assets** hold the furniture catalogue, with style, author, licence and source recorded in their metadata. **AuthToken** stores hashed single-use tokens for email confirmation and password reset, and **AuditLog** records security events.',
  ),
  ...figure('er', F('fig_er.png'), 'Entity\u2013relationship diagram of the main tables', 5.8),
  H3('4.2.2 Home Document and Command Layer'),
  P(
    'A home-v1 document contains levels, and each level contains walls, openings, items and labels, together with a project style. Walls have a start point, an end point, a thickness and an optional curvature and height. Openings (doors and windows) reference a wall and store their position along it, together with their width, height and sill height. Items (furniture, shapes, lights and imported models) store their position, rotation, dimensions and appearance.',
  ),
  P(
    'Rooms are not stored. They are identified as closed loops of walls and named from the labels they contain. ' + tref('layers') + ' summarises the layers of this design and the components that use each layer.',
  ),
  ...table(
    'layers',
    'Layers of the home document design',
    ['Layer', 'Contents', 'Consumers'],
    [
      ['Contract', 'home-v1.schema.json (JSON Schema 2020-12)', 'Client, server and migration scripts'],
      ['Commands', 'addWalls, updateWall, addOpenings, addItems, moveObjects, transformItem, removeObjects, rescalePlan, setStyle, batch and others, each validated', 'Both editors, the importers, the recommender and the restyle planner'],
      ['Rules', 'Openings on walls, items within the plan, no new conflicts and no stranded furniture', 'applyHomeCommand (single entry point)'],
      ['History', 'Undo and redo stacks of commands with their inverses', 'Both editors (one shared history)'],
      ['Derivations', 'Rooms, room names and types, conflicts, surfaces, scene-v1 and navigation obstacles', '2D rendering, 3D builder and navigation mode'],
    ],
    [0.18, 0.5, 0.32],
  ),
  H3('4.2.3 Behaviour of an Image Import'),
  P(
    fref('seq') + ' presents the sequence of messages exchanged during an image import. The browser uploads the image, and the API stores it privately, creates a pending job and responds immediately. A worker claims the job with a row lock (SKIP LOCKED), which ensures that no two workers process the same job. The worker transmits the image to the AI service together with the shared secret, validates the returned detection-v1 document, executes the bridge and stores the resulting home document. In the meantime, the browser polls the job status and opens the editor once the job has completed.',
  ),
  P(
    'Failures are handled without loss of the user\u2019s work. If the AI service is unreachable, the job is retried with increasing delays and ultimately fails with an informative message. The editor nevertheless opens with the image as a trace layer, enabling the user to trace the plan manually.',
  ),
  ...figure('seq', F('fig_sequence.png'), 'Sequence diagram of an image import', 5.8),

  H2('4.3 User Interface Diagrams'),
  P(
    'The user interface was designed in Figma and implemented with shared components (buttons, dialogs, form fields and notifications) based on a common set of design tokens. The principal screens are the dashboard (' + fref('ui_dash') + '), the 2D editor (' + fref('ui_2d') + ') and the 3D editor (' + fref('ui_3d') + '). The 2D and 3D editors are two views of a single editor page with a switch in the top bar, allowing the user to move between them without saving or converting data.',
  ),
  ...shot('ui_dash', 'Dashboard with project cards and the Import Floor Plan and New Project buttons', 'Dashboard'),
  ...shot('ui_2d', '2D editor with the toolbar, an imported plan with its trace layer and the properties panel', '2D editor with an imported plan'),
  ...shot('ui_3d', '3D editor in Edit mode with the furniture library and the Suggestions and Restyle panels', '3D editor'),
]
