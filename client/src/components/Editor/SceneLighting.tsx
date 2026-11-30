// The 3D view's light (P2.2), inside the Canvas: an environment light for
// soft ambient light and reflections (three's procedural RoomEnvironment: no
// files), the sun with a soft shadow fitted to the home, and at High quality
// ambient occlusion (N8AO) followed by ACES tone mapping. The values come from
// editor/scene/lighting (pure, tested); this file only applies them.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { SUN, type EditingArea } from '@xplor/home'
import {
  QUALITY,
  environmentIntensity,
  sunRig,
  type RenderQuality,
} from '../../editor/scene/lighting'

// Sun strength (three's physical units) and its shadow's softness in texels.
const SUN_INTENSITY = 1.6
const SUN_SHADOW_RADIUS = 4
// Ambient occlusion in metres: how far a surface looks for nearby surfaces.
const AO_RADIUS_M = 0.9
const AO_INTENSITY = 5

const sunFrom = SUN.position ?? { x: 5, y: 10, z: 5 }
const sunTowards = SUN.target ?? { x: 0, y: 0, z: 0 }

export default function SceneLighting({
  area,
  ambientIntensity,
  quality,
}: {
  area: EditingArea
  ambientIntensity: number
  quality: RenderQuality
}) {
  const { gl, scene } = useThree()
  const settings = QUALITY[quality]

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const environment = pmrem.fromScene(room, 0.04).texture
    scene.environment = environment
    return () => {
      scene.environment = null
      environment.dispose()
      room.dispose()
      pmrem.dispose()
    }
  }, [gl, scene])

  useEffect(() => {
    scene.environmentIntensity = environmentIntensity(ambientIntensity)
  }, [scene, ambientIntensity])

  const rig = useMemo(() => sunRig(area, sunFrom, sunTowards), [area])
  const sun = useRef<THREE.DirectionalLight>(null)
  useLayoutEffect(() => {
    const light = sun.current
    if (!light) return
    light.target.position.set(...rig.target)
    light.target.updateMatrixWorld()
    Object.assign(light.shadow.camera, rig.shadow)
    light.shadow.camera.updateProjectionMatrix()
  }, [rig, settings.sunShadowMap])

  return (
    <>
      <directionalLight
        // A new shadow map size needs a new light (three keeps the old map).
        key={settings.sunShadowMap}
        ref={sun}
        position={rig.position}
        intensity={SUN_INTENSITY}
        castShadow
        shadow-mapSize={[settings.sunShadowMap, settings.sunShadowMap]}
        shadow-radius={SUN_SHADOW_RADIUS}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
      />
      {settings.ao && (
        <EffectComposer multisampling={4}>
          <N8AO
            aoRadius={AO_RADIUS_M}
            intensity={AO_INTENSITY}
            distanceFalloff={1}
            quality="medium"
            halfRes
          />
          <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        </EffectComposer>
      )}
    </>
  )
}
