import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { expect, test } from 'vitest'
import LegacyEditorRedirect from './LegacyEditorRedirect'

function Where() {
  const location = useLocation()
  return <p data-testid="where">{`${location.pathname} ${JSON.stringify(location.state)}`}</p>
}

test.each(['2d', '3d'])('/editor/%s/:id opens the one editor page, keeping its state', (view) => {
  render(
    <MemoryRouter initialEntries={[{ pathname: `/editor/${view}/p7`, state: { from: 'x' } }]}>
      <Routes>
        <Route path="/editor/2d/:projectId" element={<LegacyEditorRedirect />} />
        <Route path="/editor/3d/:projectId" element={<LegacyEditorRedirect />} />
        <Route path="/editor/:projectId" element={<Where />} />
      </Routes>
    </MemoryRouter>,
  )
  expect(screen.getByTestId('where')).toHaveTextContent('/editor/p7 {"from":"x"}')
})
