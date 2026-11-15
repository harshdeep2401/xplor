import * as THREE from 'three'

// Line geometry for the floor grid of the 3D editor: `step`-metre cells over a
// width × length rectangle centred on the origin, lying in the y = 0 plane.
// The last line always sits on the far edge, even when the size isn't a
// multiple of the step.
export function createRectGridGeometry(width: number, length: number, step = 1) {
  const safeStep = Math.max(0.1, step)
  const halfW = width / 2
  const halfL = length / 2

  const vertices: number[] = []

  // Lines parallel to X (vary Z)
  const zSteps = Math.floor(length / safeStep)
  for (let i = 0; i <= zSteps; i++) {
    const z = -halfL + i * safeStep
    vertices.push(-halfW, 0, z, halfW, 0, z)
  }
  const lastZ = -halfL + zSteps * safeStep
  if (Math.abs(lastZ - halfL) > 1e-6) {
    vertices.push(-halfW, 0, halfL, halfW, 0, halfL)
  }

  // Lines parallel to Z (vary X)
  const xSteps = Math.floor(width / safeStep)
  for (let i = 0; i <= xSteps; i++) {
    const x = -halfW + i * safeStep
    vertices.push(x, 0, -halfL, x, 0, halfL)
  }
  const lastX = -halfW + xSteps * safeStep
  if (Math.abs(lastX - halfW) > 1e-6) {
    vertices.push(halfW, 0, -halfL, halfW, 0, halfL)
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return geometry
}

// The two axes through the grid's centre (an X line and a Z line).
export function createRectGridCenterLinesGeometry(width: number, length: number) {
  const halfW = width / 2
  const halfL = length / 2
  const vertices = [-halfW, 0, 0, halfW, 0, 0, 0, 0, -halfL, 0, 0, halfL]

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  return geometry
}
