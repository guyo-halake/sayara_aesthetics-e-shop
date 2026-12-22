import copy from '../config/chic.json'
import type { Product } from './database.types'

export type ChicCopy = typeof copy.en
export type ChicCategory = keyof ChicCopy['categories']

export const chicAssets = '/assets/images/chic'
export const chicCategoryIds = Object.keys(copy.en.categories) as ChicCategory[]
export const isChicCategory = (value: string): value is ChicCategory =>
  (chicCategoryIds as string[]).includes(value)
export const chicCategoryHref = (category: ChicCategory) => `/products?category=${category}`

const cutoutPattern = /^\/assets\/images\/(?:product-cutouts\/)?((?:product-\d+|featured-[\w-]+))\.(?:png|jpe?g|webp)$/

/** The background-free version of a bundled product photo; uploaded photos are returned unchanged. */
export const chicImage = (imageUrl: string) => {
  const match = cutoutPattern.exec(imageUrl)
  return match ? `${chicAssets}/${match[1]}.webp` : imageUrl
}
export const hasCutout = (imageUrl: string) => imageUrl.startsWith(chicAssets)

/** Skincare and charms share the beauty category, so it also catches anything unclassified. */
export const getChicCategory = (product: Pick<Product, 'name' | 'product_type'>): ChicCategory => {
  const type = product.product_type.toLowerCase()
  if (/scrub|nurs|medic|uniform|stethoscope/.test(type)) return 'nurse-medic'
  if (/tech|gadget|phone|audio|headphone|earbud|charger|electronic/.test(type)) return 'tech-gadgets'
  if (/gift|bouquet|kit|bundle|drinkware/.test(type)) return 'gifting'
  return 'beauty-charms'
}
