import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { fetchSuggestions, type RoomSuggestions } from '../../services/suggestions'
import { getApiErrorMessage } from '../../services/errors'
import type { HomeV1 } from '@xplor/home'

// Wait this long after the home stops changing before asking again.
const REFRESH_DELAY_MS = 700

// Furniture suggestions for the home as it is now (unsaved edits included),
// refreshed a moment after it stops changing. Only the newest request's answer
// is used.
export function useSuggestions({ projectId, home }: { projectId: string; home: HomeV1 }) {
  // null = not loaded yet.
  const [rooms, setRooms] = useState<RoomSuggestions[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [roomId, setRoomId] = useState<string | null>(null)
  const latest = useRef(0)
  const homeRef = useRef(home)
  useLayoutEffect(() => {
    homeRef.current = home
  })

  const refresh = useCallback(async () => {
    const ticket = ++latest.current
    setLoading(true)
    try {
      const result = await fetchSuggestions(projectId, homeRef.current)
      if (ticket !== latest.current) return // a newer request won
      setRooms(result)
      setError(null)
    } catch (e) {
      if (ticket !== latest.current) return
      setError(getApiErrorMessage(e, 'Could not load suggestions.'))
    } finally {
      if (ticket === latest.current) setLoading(false)
    }
  }, [projectId])

  useEffect(() => {
    const timer = window.setTimeout(() => void refresh(), REFRESH_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [home, refresh])

  return { rooms, error, loading, roomId, setRoomId, refresh }
}
