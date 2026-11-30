import { useCallback, useState } from 'react'
import { DEFAULT_QUALITY, isRenderQuality, type RenderQuality } from '../../editor/scene/lighting'

// The 3D view's render quality, remembered per browser (a weak laptop keeps
// Low for every project), never stored in the project.
export const QUALITY_KEY = 'xplor.renderQuality'

function stored(): RenderQuality {
  try {
    const value = localStorage.getItem(QUALITY_KEY)
    return isRenderQuality(value) ? value : DEFAULT_QUALITY
  } catch {
    // Storage blocked (privacy settings): use the default, don't fail.
    return DEFAULT_QUALITY
  }
}

export function useRenderQuality(): [RenderQuality, (quality: RenderQuality) => void] {
  const [quality, setQuality] = useState<RenderQuality>(stored)
  const change = useCallback((next: RenderQuality) => {
    setQuality(next)
    try {
      localStorage.setItem(QUALITY_KEY, next)
    } catch {
      // Not remembered this time; the choice still applies now.
    }
  }, [])
  return [quality, change]
}
