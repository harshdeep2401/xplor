// The part of `draco3dgltf` (Google's Draco for glTF, no bundled types) that
// the asset pipeline (scripts/pipeline/model.ts) uses: the modules are handed
// to glTF-Transform as-is, so they are typed as unknown.
declare module 'draco3dgltf' {
  export function createEncoderModule(options?: object): Promise<unknown>
  export function createDecoderModule(options?: object): Promise<unknown>
}
