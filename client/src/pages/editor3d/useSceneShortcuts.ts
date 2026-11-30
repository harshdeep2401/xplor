import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { HomeCommand, Level } from '@xplor/home'
import type { TransformMode } from '../../components/Editor/EditorCanvas'
import { duplicateCommand } from '../../editor/plan2d/plan2d'
import { pasteStep } from '../editor2d/useSelection'

// Arrow-key nudge in metres (Shift: bigger steps, and up/down move vertically).
const NUDGE_M = 0.05
const NUDGE_FAST_M = 0.2

const TRANSFORM_KEYS: Record<string, TransformMode> = { w: 'translate', e: 'rotate', r: 'scale' }

interface ShortcutDeps {
  // The level as committed.
  level: Level
  selectedId: string | null
  setSelectedId: (id: string | null) => void
  run: (command: HomeCommand) => boolean
  undo: () => void
  redo: () => void
  // Walk mode is view-only: only undo / redo answer (WASD and arrows walk).
  walking?: boolean
}

// The 3D view's keyboard, each edit one command: undo/redo, delete, copy and
// paste, arrow-key nudges, W/E/R for the handles' mode and Esc to deselect.
// Only furniture and lights are edited here: walls belong to the plan (2D).
// The listener is registered once and reads the latest state from a ref.
export function useSceneShortcuts(deps: ShortcutDeps) {
  // What the handles on the selected object do (W / E / R, like most 3D tools).
  const [transformMode, setTransformMode] = useState<TransformMode>('translate')
  const clipboardRef = useRef<{ level: Level; id: string; pastes: number } | null>(null)
  const latest = useRef(deps)
  useLayoutEffect(() => {
    latest.current = deps
  })

  // The selected item or light, if that's what is selected.
  const editable = () => {
    const { level, selectedId } = latest.current
    if (!selectedId) return null
    const item = level.items.find((i) => i.id === selectedId)
    if (item) return { kind: 'item' as const, item }
    const light = level.lights.find((g) => g.id === selectedId)
    return light ? { kind: 'light' as const, light } : null
  }

  const deleteSelected = () => {
    const { level, run, setSelectedId } = latest.current
    const target = editable()
    if (!target) return
    const id = target.kind === 'item' ? target.item.id : target.light.id
    if (run({ type: 'removeObjects', levelId: level.id, ids: [id] })) setSelectedId(null)
  }

  const copy = () => {
    const target = editable()
    if (!target) return
    const id = target.kind === 'item' ? target.item.id : target.light.id
    clipboardRef.current = { level: latest.current.level, id, pastes: 0 }
  }

  const paste = () => {
    const clip = clipboardRef.current
    if (!clip) return
    const step = pasteStep(clip.level, [clip.id])
    const copied = duplicateCommand(clip.level, [clip.id], step * (clip.pastes + 1))
    if (!copied) return
    // Pasted onto the level shown now.
    const { level, run, setSelectedId } = latest.current
    const command: HomeCommand =
      copied.command.type === 'batch'
        ? {
            ...copied.command,
            commands: copied.command.commands.map((c) => ({ ...c, levelId: level.id })),
          }
        : copied.command
    if (run(command)) {
      clip.pastes += 1
      setSelectedId(copied.ids[0])
    }
  }

  const nudge = (key: string, fast: boolean) => {
    const target = editable()
    if (!target) return
    const { level, run } = latest.current
    const step = fast ? NUDGE_FAST_M : NUDGE_M
    const vertical = fast && (key === 'ArrowUp' || key === 'ArrowDown')
    if (vertical) {
      const dz = key === 'ArrowUp' ? step : -step
      if (target.kind === 'item') {
        const p = target.item.position
        run({
          type: 'transformItem',
          levelId: level.id,
          id: target.item.id,
          position: { ...p, elevation: Math.max(0, p.elevation + dz) },
        })
      } else {
        const p = target.light.position
        run({
          type: 'updateLight',
          levelId: level.id,
          id: target.light.id,
          patch: { position: { ...p, elevation: Math.max(0, p.elevation + dz) } },
        })
      }
      return
    }
    const dx = key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0
    const dy = key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0
    const id = target.kind === 'item' ? target.item.id : target.light.id
    run({ type: 'moveObjects', levelId: level.id, ids: [id], dx, dy })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return
      if (el.isContentEditable) return
      const ctrl = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      const { undo, redo, setSelectedId, walking } = latest.current

      if (ctrl && key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redo()
        else undo()
      } else if (ctrl && key === 'y') {
        e.preventDefault()
        redo()
      } else if (walking) {
        return
      } else if (ctrl && key === 'c') {
        copy()
      } else if (ctrl && key === 'v') {
        e.preventDefault()
        paste()
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        deleteSelected()
      } else if (e.key === 'Escape') {
        setSelectedId(null)
      } else if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        nudge(e.key, e.shiftKey)
      } else if (!ctrl && !e.altKey && TRANSFORM_KEYS[key]) {
        setTransformMode(TRANSFORM_KEYS[key])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // Registered once: everything it reads comes from `latest`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return { transformMode, setTransformMode, deleteSelected }
}
