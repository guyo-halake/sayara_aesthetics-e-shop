import shop from './shop.json'

export type ThemeId = keyof typeof shop.theme.palettes

export const themePresets = {
  pink: {
    label: 'Dreamy',
    description: 'Warm cream with soft rose accents.',
  },
  beige: {
    label: 'Chic',
    description: 'Blush pink with black ink and fine gold lines. Fills phones, laptops and TVs.',
  },
  theme1: {
    label: 'Soft',
    description: 'Editorial blush with a rounded hero, refined product cards, and serif display type.',
  },
} satisfies Record<ThemeId, { label: string; description: string }>

export const themeIds = Object.keys(themePresets).filter(
  (id): id is ThemeId => Object.prototype.hasOwnProperty.call(shop.theme.palettes, id),
)

export const isThemeId = (value: unknown): value is ThemeId =>
  typeof value === 'string' && themeIds.some((id) => id === value)

export const defaultThemeId: ThemeId = isThemeId(shop.theme.defaultPalette)
  ? shop.theme.defaultPalette
  : themeIds[0] ?? 'beige'

export const themeColors = shop.theme.palettes
