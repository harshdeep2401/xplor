// Furniture styles (P5): a home may have one (home-v1 `style`, P5.4). Furniture
// suggestions prefer it, the furniture library starts filtered to it and the
// 3D floors and wall paint follow it (surfaces.ts). The catalog tags each item
// with the styles it belongs to; the Kenney kit is 'simple'.
import type { HomeV1 } from './types'

export type Style = NonNullable<HomeV1['style']>

// In the order the editors list them.
export const STYLES = ['simple', 'modern', 'scandinavian', 'classic'] as const satisfies Style[]
// Fails to compile if the contract gains a style that STYLES doesn't list.
const everyStyle: Exclude<Style, (typeof STYLES)[number]> extends never ? true : never = true
void everyStyle

export const STYLE_NAMES: Record<Style, string> = {
  simple: 'Simple',
  modern: 'Modern',
  scandinavian: 'Scandinavian',
  classic: 'Classic',
}

export const isStyle = (value: unknown): value is Style =>
  typeof value === 'string' && (STYLES as readonly string[]).includes(value)

// The default style (P5.6, the user's choice): a new project starts in it
// (stored, so the picker shows it and it can be changed or undone), and a home
// without a style gets furniture suggestions as if it had it (its document is
// left as it is).
export const DEFAULT_STYLE: Style = 'modern'

// A newly made home in the default style (an existing style is kept).
export const withDefaultStyle = (home: HomeV1): HomeV1 =>
  home.style ? home : { ...home, style: DEFAULT_STYLE }
