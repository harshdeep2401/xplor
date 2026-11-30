import { useMemo } from 'react'
import type { Item } from '@xplor/home'
import { toast } from '../../components/toast/toast'
import { HomeScene, primitiveShape, type ItemContent } from '../../editor/home3d/homeScene'
import { modelContent, primitiveContent } from '../../editor/scene/models'
import { loadTexture } from '../../editor/scene/appearance'
import { SurfaceLibrary } from '../../editor/scene/surfaceLibrary'

const loadItemContent = async (item: Item): Promise<ItemContent> =>
  item.kind === 'primitive'
    ? { content: primitiveContent(primitiveShape(item)) }
    : modelContent(item.source)

// The 3D view's objects (editor/home3d/homeScene), one for the view's
// lifetime. The canvas reconciles them from the document and frees them when
// it closes (EditorCanvas), so objects and the handles on them change in the
// same render.
export function useHomeScene() {
  const scene = useMemo(
    () =>
      new HomeScene({
        loadContent: loadItemContent,
        loadTexture,
        surfaces: new SurfaceLibrary(import.meta.env.BASE_URL),
        onLoadError: (name) =>
          toast.error(
            `Could not load ${name}. It shows as a red box: you can still move or delete it.`,
            { id: `load-${name}` },
          ),
      }),
    [],
  )
  return scene
}
