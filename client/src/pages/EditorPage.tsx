// The project editor: ONE page with two views of one home document (F9,
// docs/plans/f9-home-document-design.md §7). Both views edit the same loaded
// document through the same undo history, so a change in either shows in the
// other at once, and Ctrl+Z undoes it from either. The project opens in the
// view it was last left in.
//   document & history  pages/home/useHomeDocument (commands from @xplor/home)
//   project & autosave  pages/home/useProjectHome
//   the views           pages/Editor2D (Konva plan), pages/Editor3D (three.js)
import { Suspense, lazy } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom'
import type { ImportResult } from '../types/api'
import PageLoader from '../components/PageLoader'
import ViewToggle from '../components/Editor/ViewToggle'
import { useHomeDocument } from './home/useHomeDocument'
import { useProjectHome } from './home/useProjectHome'
import { useAssistant } from './home/useAssistant'
import '../styles/editor.css'

// Each view loads the first time it's shown (Konva and three.js are big).
const Editor2D = lazy(() => import('./Editor2D'))
const Editor3D = lazy(() => import('./Editor3D'))

export default function EditorPage() {
  const { projectId } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const importResult =
    (location.state as { importResult?: ImportResult } | null)?.importResult ?? null

  const editor = useHomeDocument()
  const home = useProjectHome(projectId, editor)
  // The AI editor's chat (P8.3): here, so it survives the 2D / 3D switch.
  const assistant = useAssistant({ projectId: projectId ?? '', editor })

  if (!projectId) return <Navigate to="/dashboard" replace />
  if (home.loadError) {
    return (
      <div className="editor-loading">
        <p>{home.loadError}</p>
        <button className="topbar-btn" onClick={() => navigate('/dashboard')}>
          Back to Dashboard
        </button>
      </div>
    )
  }
  if (!home.project || !editor.loaded) {
    return <div className="editor-loading">Loading Project...</div>
  }

  const props = {
    projectId,
    project: home.project,
    editor,
    assistant,
    saveStatus: home.saveStatus,
    saveNow: home.saveNow,
    onBack: () => navigate('/dashboard'),
    viewToggle: <ViewToggle view={home.view} onChange={home.setView} />,
  }
  return (
    <Suspense fallback={<PageLoader />}>
      {home.view === '2d' ? (
        <Editor2D {...props} importResult={importResult} />
      ) : (
        <Editor3D {...props} onEditIn2D={() => home.setView('2d')} />
      )}
    </Suspense>
  )
}

// What both views get from the page.
export type EditorViewProps = {
  projectId: string
  project: NonNullable<ReturnType<typeof useProjectHome>['project']>
  editor: ReturnType<typeof useHomeDocument>
  assistant: ReturnType<typeof useAssistant>
  saveStatus: string
  saveNow: () => Promise<boolean>
  onBack: () => void
  // The 2D / 3D switch, placed in the view's top bar.
  viewToggle: React.ReactNode
}
