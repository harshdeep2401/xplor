import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, test } from 'vitest'
import SystemStatus from './SystemStatus'
import type { SystemStatus as Status } from '../types/api'
import { API, server } from '../test/server'

// The API server stays "ready" while the GPU PC is off (GET /ready checks only
// the database); the AI service's reachability shows here instead.
const base: Status = {
  checkedAt: '2026-11-23T10:00:00.000Z',
  server: {
    ok: true,
    host: 'api-host',
    platform: 'Linux 6.1',
    node: 'v24.0.0',
    startedAt: '2026-11-23T09:00:00.000Z',
    uptimeS: 3600,
  },
  database: { ok: true, latencyMs: 12 },
  ai: {
    reachable: false,
    route: { via: 'cloudflare-tunnel', host: 'ai.example.test', cfRay: null, cfColo: null },
    roundTripMs: null,
    error: 'Could not reach the AI service',
    status: null,
  },
  recentCalls: [],
}

function renderWith(status: Status) {
  server.use(http.get(`${API}/system/status`, () => HttpResponse.json(status)))
  render(
    <MemoryRouter>
      <SystemStatus />
    </MemoryRouter>,
  )
}

describe('System Status', () => {
  test('AI service offline: the server is still up; the AI cards say why', async () => {
    renderWith(base)
    expect(await screen.findByText('Running, database connected.')).toBeInTheDocument()
    expect(screen.getByText('Could not reach the AI service')).toBeInTheDocument()
    expect(screen.getByText('No answer from the AI service.')).toBeInTheDocument()
  })

  test('AI service reachable through the tunnel, model loaded on the GPU', async () => {
    renderWith({
      ...base,
      ai: {
        reachable: true,
        route: {
          via: 'cloudflare-tunnel',
          host: 'ai.example.test',
          cfRay: 'abc-LHR',
          cfColo: 'LHR',
        },
        roundTripMs: 85,
        error: null,
        status: {
          ready: true,
          error: null,
          host: 'gpu-pc',
          runningIn: 'local',
          startedAt: '2026-11-23T08:00:00.000Z',
          uptimeS: 7200,
          detector: 'segformer',
          device: 'cuda:0',
          gpu: {
            name: 'Quadro P6000',
            memoryUsedMb: 2000,
            memoryTotalMb: 24000,
            modelMemoryMb: 800,
          },
          model: { method: 'mit-b3', file: 'best.pt', sizeMb: 180, sha256: 'f00' },
          detectionsServed: 4,
          lastDetectionMs: 900,
          lastDetectionAt: '2026-11-23T09:59:00.000Z',
        },
      },
    })
    expect(
      await screen.findByText(/Requests travel through a Cloudflare tunnel/),
    ).toBeInTheDocument()
    expect(screen.getByText('85 ms')).toBeInTheDocument()
    expect(screen.getByText('Loaded on the GPU of gpu-pc.')).toBeInTheDocument()
  })
})
