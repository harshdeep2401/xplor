import { useEffect, useState } from 'react'
import apiClient from '../../services/apiClient'
import { getApiErrorMessage } from '../../services/errors'
import { toast } from '../../components/toast/toast'
import type { Project } from '../../types/api'

// The signed-in user's projects (apiClient attaches the token and handles 401).
export function useProjects() {
  const [projects, setProjects] = useState<Project[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [loadError, setLoadError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const { data } = await apiClient.get<{ projects: Project[] }>('/projects')
        if (!cancelled) setProjects(data.projects || [])
      } catch (error) {
        const message = getApiErrorMessage(error, 'Could not load your projects.')
        if (!cancelled) setLoadError(message)
        toast.error(message)
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  return { projects, isLoading, loadError }
}
