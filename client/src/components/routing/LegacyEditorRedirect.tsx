import { Navigate, useLocation, useParams } from 'react-router-dom'

// The old per-view editor links (/editor/2d/:id, /editor/3d/:id) open the one
// editor page (F9), which shows the view the project was last left in.
export default function LegacyEditorRedirect() {
  const { projectId } = useParams()
  const location = useLocation()
  return <Navigate to={`/editor/${projectId}`} replace state={location.state} />
}
