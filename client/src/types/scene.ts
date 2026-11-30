import type * as THREE from 'three'

export type SceneObject = {
  id: string
  name: string
  object3d: THREE.Object3D

  animations?: THREE.AnimationClip[]
  // Part of the look, not something to select (ceilings, door and window
  // parts): clicks go through it; exports still include it.
  decor?: boolean
}

export type TransformField = 'position' | 'rotation' | 'scale'
export type TransformAxis = 'x' | 'y' | 'z'
