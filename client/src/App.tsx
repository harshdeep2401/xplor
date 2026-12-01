import { lazy, Suspense } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import ErrorBoundary from './components/ErrorBoundary'
import PageLoader from './components/PageLoader'
import Home from './pages/Home'
import { ProtectedRoute, RedirectIfAuthenticated } from './components/routing/guards'
import LegacyEditorRedirect from './components/routing/LegacyEditorRedirect'

// The landing page loads with the app; every other page is downloaded the
// first time it's opened, so visitors don't pay for the editors (three.js,
// Konva) or Firebase up front.
const Login = lazy(() => import('./pages/Login'))
const Signup = lazy(() => import('./pages/Signup'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const EditorPage = lazy(() => import('./pages/EditorPage'))
const SystemStatus = lazy(() => import('./pages/SystemStatus'))
const Account = lazy(() => import('./pages/Account'))
const ForgotPassword = lazy(() => import('./pages/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'))
const Credits = lazy(() => import('./pages/Credits'))

function App() {
  // A crash on one page shows the error screen; navigating clears it.
  const { pathname } = useLocation()
  return (
    <ErrorBoundary resetKey={pathname}>
      <Suspense fallback={<PageLoader />}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route
            path="/login"
            element={
              <RedirectIfAuthenticated>
                <Login />
              </RedirectIfAuthenticated>
            }
          />
          <Route
            path="/signup"
            element={
              <RedirectIfAuthenticated>
                <Signup />
              </RedirectIfAuthenticated>
            }
          />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/credits" element={<Credits />} />
          <Route
            path="/account"
            element={
              <ProtectedRoute>
                <Account />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/status"
            element={
              <ProtectedRoute>
                <SystemStatus />
              </ProtectedRoute>
            }
          />
          <Route
            path="/editor/:projectId"
            element={
              <ProtectedRoute>
                <EditorPage />
              </ProtectedRoute>
            }
          />
          {/* The old per-view links. */}
          <Route path="/editor/2d/:projectId" element={<LegacyEditorRedirect />} />
          <Route path="/editor/3d/:projectId" element={<LegacyEditorRedirect />} />
        </Routes>
      </Suspense>
    </ErrorBoundary>
  )
}

export default App
