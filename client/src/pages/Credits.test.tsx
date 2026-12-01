import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, test } from 'vitest'
import Credits from './Credits'
import type { CreditLine } from '../services/apiSchemas'
import { API, server } from '../test/server'

const kit: CreditLine = {
  title: 'Furniture Kit 2.0',
  author: 'Kenney',
  license: 'CC0-1.0',
  licenseName: 'CC0 1.0',
  licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/',
  url: 'https://kenney.nl/assets/furniture-kit',
  items: ['Bed', 'Sofa'],
}
const chair: CreditLine = {
  author: 'A. Maker',
  license: 'CC-BY-4.0',
  licenseName: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  url: 'https://example.com/models/arm-chair',
  items: ['Arm chair'],
}

function renderWith(response: Parameters<typeof HttpResponse.json>[0], status = 200) {
  server.use(http.get(`${API}/assets/credits`, () => HttpResponse.json(response, { status })))
  render(
    <MemoryRouter>
      <Credits />
    </MemoryRouter>,
  )
}

describe('Credits', () => {
  test('names each work, its author and licence, with links, and what it is used for', async () => {
    renderWith({ credits: [chair, kit] })
    const work = await screen.findByRole('link', { name: 'Furniture Kit 2.0' })
    expect(work).toHaveAttribute('href', kit.url)
    expect(work).toHaveAttribute('target', '_blank')
    expect(screen.getAllByRole('link', { name: 'CC0 1.0' })[0]).toHaveAttribute(
      'href',
      kit.licenseUrl,
    )
    expect(screen.getByText('Used for 2 items: Bed, Sofa')).toBeInTheDocument()
    // Untitled: the work is named after the item.
    expect(screen.getByRole('link', { name: 'Arm chair' })).toHaveAttribute('href', chair.url)
    expect(screen.getByRole('link', { name: 'CC BY 4.0' })).toBeInTheDocument()
    expect(screen.getByText('Used for: Arm chair')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ambientCG' })).toBeInTheDocument()
  })

  test('an empty catalog says so', async () => {
    renderWith({ credits: [] })
    expect(await screen.findByText('No furniture yet.')).toBeInTheDocument()
  })

  test('a failed request shows the error', async () => {
    renderWith({ message: 'Server error', code: 'INTERNAL' }, 500)
    expect(await screen.findByRole('alert')).toHaveTextContent('Server error')
  })

  test('an unexpected response shows a readable error', async () => {
    renderWith({ credits: [{ author: 'x' }] })
    expect(await screen.findByRole('alert')).toHaveTextContent('unexpected credits list')
  })
})
