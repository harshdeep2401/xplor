// The part of the `dxf` package (bjnortier/dxf, no bundled types) that
// services/dxf/read.ts uses. Its output is checked with Zod there, so it is
// typed as unknown here.
declare module 'dxf' {
  export class Helper {
    constructor(contents: string)
    readonly parsed: unknown
    readonly denormalised: unknown
  }
}
