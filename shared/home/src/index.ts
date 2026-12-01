// @xplor/home: the one document a project is (2D and 3D are views of it).
// Design: docs/plans/f9-home-document-design.md. Pure TypeScript, shared by
// client and server: no I/O, no clocks, no randomness.
export const HOME_VERSION = 'home-v1'

export * from './types'
export * from './geometry'
export * from './rooms'
export * from './solids'
export * from './doors'
export * from './walk'
export * from './describe'
export * from './history'
export * from './commands/commands'
export * from './commands/apply'
export * from './legacy'
export * from './scene'
export * from './styles'
export * from './surfaces'
export * from './integrity'
export * from './canvas'
