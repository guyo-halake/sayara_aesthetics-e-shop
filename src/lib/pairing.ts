import type { Product } from './database.types'

type Role =
  | 'cleanser' | 'serum' | 'mask' | 'eye' | 'moisture' | 'skincare'
  | 'lips' | 'bag' | 'gift' | 'drinkware' | 'medic' | 'tech' | 'other'

const rules: [Role, RegExp][] = [
  ['medic', /scrub|nurs|medic|uniform|stethoscope|clog/],
  ['tech', /tech|gadget|phone|audio|earbud|charger|electronic/],
  ['gift', /bouquet|gift/],
  ['drinkware', /drinkware|tumbler|bottle opener|mug/],
  ['bag', /handbag|purse|tote|\bbag/],
  ['lips', /\blip/],
  ['cleanser', /cleans|face wash|toner/],
  ['mask', /\bmask/],
  ['eye', /\beye/],
  ['serum', /serum|treatment|essence/],
  ['moisture', /moistur|\boil\b|cream|lotion|balm/],
  ['skincare', /skin/],
]

/** What is really used together, best match first. A role never pairs with itself, except scrubs and tech. */
const goesWith: Record<Role, Role[]> = {
  cleanser: ['serum', 'moisture', 'mask', 'eye'],
  serum: ['moisture', 'cleanser', 'mask', 'eye'],
  mask: ['cleanser', 'moisture', 'serum'],
  eye: ['serum', 'moisture', 'cleanser'],
  moisture: ['serum', 'cleanser', 'mask'],
  skincare: ['cleanser', 'serum', 'moisture'],
  lips: ['bag', 'eye', 'gift'],
  bag: ['lips', 'drinkware', 'gift'],
  drinkware: ['bag', 'lips', 'gift'],
  gift: ['lips', 'bag', 'drinkware'],
  medic: ['medic', 'tech', 'drinkware'],
  tech: ['tech', 'medic', 'drinkware'],
  other: [],
}

const getRole = (product: Pick<Product, 'name' | 'product_type'>): Role => {
  for (const text of [product.product_type.toLowerCase(), product.name.toLowerCase()]) {
    const match = rules.find(([role, pattern]) => role !== 'skincare' && pattern.test(text))
    if (match) return match[0]
  }
  return /skin/i.test(product.product_type) ? 'skincare' : 'other'
}

/**
 * Products from `candidates` that go with `anchors` (most important anchor first).
 * Takes the best match for each step before offering a second product of the same kind.
 */
export const pairProducts = (candidates: Product[], anchors: Product[]) => {
  const anchorIds = new Set(anchors.map((product) => product.id))
  const anchorRoles = new Set(anchors.map(getRole))
  const scored = anchors.flatMap((anchor, anchorIndex) => {
    const anchorRole = getRole(anchor)
    const roles = goesWith[anchorRole]
    const seen = new Map<Role, number>()
    return candidates.flatMap((product) => {
      const role = getRole(product)
      const step = roles.indexOf(role)
      if (step < 0 || anchorIds.has(product.id) || (anchorRoles.has(role) && role !== anchorRole)) return []
      const repeat = seen.get(role) ?? 0
      seen.set(role, repeat + 1)
      return [{ product, score: anchorIndex * 100 + repeat * 10 + step }]
    })
  })
  return [...new Set(scored.sort((a, b) => a.score - b.score).map(({ product }) => product))]
}
