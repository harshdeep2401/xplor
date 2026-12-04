import { useState, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { Box, ImageUp, PencilRuler } from 'lucide-react'
import Button from '../components/ui/Button'
import { buttonClass } from '../components/ui/buttonClass'
import Create2DModal from '../components/dashboard/Create2DModal'
import Create3DModal from '../components/dashboard/Create3DModal'
import ImportModal from '../components/dashboard/ImportModal'
import CadLayerModal from '../components/dashboard/CadLayerModal'
import ProjectGrid from '../components/dashboard/ProjectGrid'
import { getUser, clearSession } from '../services/session'
import { logoutRequest } from '../services/authService'
import type { SessionUser } from '../services/session'
import { useProjects } from './dashboard/useProjects'
import { useProjectActions } from './dashboard/useProjectActions'
import '../styles/dashboard.css'

function Dashboard() {
  const navigate = useNavigate()
  const [user, setUser] = useState<SessionUser | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [isModal3DOpen, setIsModal3DOpen] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const { projects, isLoading, loadError } = useProjects()
  const {
    isCreating,
    importError,
    importJob,
    cad,
    clearImportError,
    create2D,
    create3D,
    importFloorPlan,
    importCad,
    cancelCad,
  } = useProjectActions()

  useEffect(() => {
    // Auth is already guaranteed by ProtectedRoute; just hydrate the user.
    const currentUser = getUser()
    if (!currentUser) {
      navigate('/login')
      return
    }
    setUser(currentUser)
  }, [navigate])

  const handleLogout = async () => {
    // End the session on the server first: the cookie is httpOnly, so only the
    // server can clear it. If it can't be reached the user still leaves this browser.
    await logoutRequest().catch(() => undefined)
    clearSession()
    // Also end a Google (Firebase) sign-in. Firebase is loaded only now, so the
    // dashboard doesn't download it just for this.
    void import('../firebase').then(({ auth }) => auth?.signOut())
    navigate('/')
  }

  const closeImport = () => {
    setIsImportOpen(false)
    clearImportError()
  }
  // Leaving the CAD layer choice ends the whole import.
  const cancelCadImport = () => {
    cancelCad()
    setIsImportOpen(false)
  }

  if (!user) return null

  const initial = user.name ? user.name.charAt(0).toUpperCase() : 'X'
  const firstName = user.name ? user.name.split(' ')[0] : 'Explorer'

  return (
    <div className="dashboard-page">
      {/* Header */}
      <header className="dashboard-header">
        <Link to="/" className="dashboard-logo">
          XPLOR
        </Link>
        <div className="dashboard-user-info">
          {user.role === 'admin' && (
            <Link to="/status" className={buttonClass('ghost', 'sm')}>
              System status
            </Link>
          )}
          <Link to="/account" className={buttonClass('ghost', 'sm')}>
            Account
          </Link>
          <div className="dashboard-user-avatar">{initial}</div>
          <Button size="sm" onClick={() => void handleLogout()}>
            Log Out
          </Button>
        </div>
      </header>

      {/* Main Content */}
      <main className="dashboard-content">
        {/* Welcome Section */}
        <div className="dashboard-welcome">
          <h1>Welcome back, {firstName}!</h1>
          <p>Ready to build the future? Start a new project or continue your recent work.</p>
        </div>

        {/* Primary Actions */}
        <div className="dashboard-actions">
          <div className="action-card action-card-3d" onClick={() => setIsModal3DOpen(true)}>
            <div className="action-icon icon-3d">
              <Box aria-hidden="true" />
            </div>
            <h3>Create New 3D Project</h3>
            <p>Design immersive 3D environments and VR walkthroughs.</p>
          </div>

          <div className="action-card action-card-2d" onClick={() => setIsModalOpen(true)}>
            <div className="action-icon icon-2d">
              <PencilRuler aria-hidden="true" />
            </div>
            <h3>Create New 2D Project</h3>
            <p>Draft smart, precise 2D floor plans and architectural layouts.</p>
          </div>

          <div className="action-card action-card-import" onClick={() => setIsImportOpen(true)}>
            <div className="action-icon icon-import">
              <ImageUp aria-hidden="true" />
            </div>
            <h3>Import Floor Plan</h3>
            <p>Upload a floor-plan image and we'll detect the walls, or a CAD drawing (DXF).</p>
          </div>
        </div>

        {/* Recent Works */}
        <div className="dashboard-recent-works">
          <h2 className="recent-works-header">Recent Works</h2>
          <ProjectGrid
            projects={projects}
            isLoading={isLoading}
            loadError={loadError}
            onOpen={(project) => navigate(`/editor/${project.id}`)}
          />
        </div>
      </main>

      {/* Footer */}
      <footer className="dashboard-footer">
        <p>&copy; {new Date().getFullYear()} XPLOR AI Startup Platform. All rights reserved.</p>
      </footer>

      <Create2DModal
        open={isModalOpen}
        busy={isCreating}
        onClose={() => setIsModalOpen(false)}
        onCreate={create2D}
      />
      <ImportModal
        open={isImportOpen && !cad}
        busy={isCreating}
        error={importError}
        job={importJob}
        onClose={closeImport}
        onImport={importFloorPlan}
        onFileChange={clearImportError}
      />
      <CadLayerModal
        cad={cad}
        busy={isCreating}
        error={importError}
        onCancel={cancelCadImport}
        onImport={(mapping) => void importCad(mapping)}
      />
      <Create3DModal
        open={isModal3DOpen}
        busy={isCreating}
        onClose={() => setIsModal3DOpen(false)}
        onCreate={create3D}
      />
    </div>
  )
}

export default Dashboard
