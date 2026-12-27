import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type InputHTMLAttributes, type MouseEvent as ReactMouseEvent } from 'react'
import type { EditorialSlug } from './components/EditorialPage'
import type { PolicyType } from './components/PolicyPage'
import {
  PiBuildingsLight,
  PiClockLight,
  PiGlobeHemisphereEastLight,
  PiCheckBold,
  PiCreditCardLight,
  PiDeviceMobileLight,
  PiEnvelopeSimpleLight,
  PiFlowerTulipLight,
  PiGiftLight,
  PiHandCoinsLight,
  PiHouseLineLight,
  PiMapPinLight,
  PiMapTrifoldLight,
  PiNotePencilLight,
  PiPhoneLight,
  PiStorefrontLight,
  PiTruckLight,
  PiUserLight,
  PiWalletLight,
} from 'react-icons/pi'
import type { IconType } from 'react-icons'
import { FaFacebookF, FaInstagram, FaPinterestP, FaTiktok, FaWhatsapp } from 'react-icons/fa'
import {
  FiAward,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiCheck,
  FiChevronDown,
  FiChevronUp,
  FiGrid,
  FiHeart,
  FiImage,
  FiMapPin,
  FiMenu,
  FiMinus,
  FiPackage,
  FiPlus,
  FiRefreshCw,
  FiSearch,
  FiShoppingBag,
  FiStar,
  FiTrash2,
  FiTruck,
  FiUser,
  FiX,
} from 'react-icons/fi'
import {
  ChicEmpty,
  ChicFooter,
  ChicHeader,
  ChicHome,
  ChicLoader,
  ChicPairing,
  ChicProductCard,
} from './components/ChicStorefront'
import accountCopyByLocale from './config/account.json'
import chicCopyByLocale from './config/chic.json'
import shop from './config/shop.json'
import kenyaPlaces from './config/kenya-places.json'
import { SearchSelect } from './components/SearchSelect'
import type {
  Json,
  Product,
  ProductImage,
  ProductReview,
  ProductRitualStep,
  Store,
} from './lib/database.types'
import { defaultThemeId, isThemeId, themePresets, type ThemeId } from './config/theme-presets'
import { chicCategoryIds, chicImage, getChicCategory, isChicCategory } from './lib/chic'
import { pairProducts } from './lib/pairing'
import { saveMyLists, useAccount } from './lib/account'
import { forgetLastOrder, normalizeKenyanPhone, placeStoreOrder, saveLastOrder } from './lib/orders'
import { requestAutoPay } from './lib/payments'
import { supabase, supabaseConfigurationError } from './lib/supabase'
import './App.css'
import './theme1.css'
import './chic.css'
import './admin-theme.css'

const AdminPage = lazy(async () => {
  const module = await import('./components/AdminPage')
  return { default: module.AdminPage }
})
const EditorialPage = lazy(async () => {
  const module = await import('./components/EditorialPage')
  return { default: module.EditorialPage }
})
const loadAccountPages = () => import('./components/AccountPage')
const LoginPage = lazy(() => loadAccountPages().then((module) => ({ default: module.LoginPage })))
const ProfilePage = lazy(() => loadAccountPages().then((module) => ({ default: module.ProfilePage })))
const ResetPasswordPage = lazy(() => loadAccountPages().then((module) => ({ default: module.ResetPasswordPage })))
const OrderPage = lazy(async () => {
  const module = await import('./components/OrderPage')
  return { default: module.OrderPage }
})
const PolicyPage = lazy(async () => {
  const module = await import('./components/PolicyPage')
  return { default: module.PolicyPage }
})

type Locale = keyof typeof shop.content
type StorefrontRoute =
  | { page: 'home' }
  | { page: 'catalog' }
  | { page: 'favorites' }
  | { page: 'product'; productId: string }
  | { page: 'cart' }
  | { page: 'checkout' }
  | { page: 'payment' }
  | { page: 'order'; justPlaced: boolean }
  | { page: 'policy'; policyType: PolicyType }
  | { page: 'editorial'; slug: EditorialSlug }
  | { page: 'login' }
  | { page: 'profile' }
  | { page: 'reset-password' }
  | { page: 'admin' }

type DeliveryMethod = 'delivery' | 'pickup'
type RecipientType = 'self' | 'gift'
type PaymentMethod = 'mpesa' | 'card' | 'cash_on_delivery'
type DeliveryQuote = { key: string; fee: number; status: 'free' | 'set' | 'to_confirm' }
type ProductReviewSummary = { average: number; count: number }

const themeSwitcherOptions: { id: ThemeId; label: string }[] = [
  { id: 'theme1', label: '🌸 Soft' },
  { id: 'beige', label: '🖤 Chic' },
  { id: 'pink', label: '🍑 Dreamy' },
]

const getFeaturedPageSize = (isThemeOne: boolean) => {
  if (typeof window === 'undefined') return 2
  if (window.matchMedia('(max-width: 600px)').matches) return 1
  if (isThemeOne && window.matchMedia('(max-width: 860px)').matches) return 2
  return isThemeOne ? 4 : 2
}

const optimizedProductImagePaths = new Set([
  '/assets/images/featured-coach-cherry-bag.png',
  '/assets/images/featured-gift-bags-roses.png',
  '/assets/images/featured-rhode-lip-tint-set.png',
  '/assets/images/featured-tote-stanley-set.png',
])

const productCutoutImagePaths: Record<string, string> = {
  '/assets/images/product-01.jpg': '/assets/images/product-cutouts/product-01.webp',
  '/assets/images/product-02.jpg': '/assets/images/product-cutouts/product-02.webp',
  '/assets/images/product-03.jpg': '/assets/images/product-cutouts/product-03.webp',
  '/assets/images/product-04.jpg': '/assets/images/product-cutouts/product-04.webp',
  '/assets/images/product-05.jpg': '/assets/images/product-cutouts/product-05.webp',
  '/assets/images/product-06.jpg': '/assets/images/product-cutouts/product-06.webp',
  '/assets/images/product-07.jpg': '/assets/images/product-cutouts/product-07.webp',
  '/assets/images/product-08.jpg': '/assets/images/product-cutouts/product-08.webp',
  '/assets/images/product-09.jpg': '/assets/images/product-cutouts/product-09.webp',
  '/assets/images/product-10.jpg': '/assets/images/product-cutouts/product-10.webp',
  '/assets/images/product-11.jpg': '/assets/images/product-cutouts/product-11.webp',
  '/assets/images/product-15.jpg': '/assets/images/product-cutouts/product-15.webp',
}

const optimizeStorefrontImageUrl = (imageUrl: string) => {
  const localAssetPrefix = `${window.location.origin}/assets/images/`
  const path = imageUrl.startsWith(localAssetPrefix)
    ? imageUrl.slice(window.location.origin.length).split(/[?#]/, 1)[0]
    : imageUrl.startsWith('/assets/images/')
      ? imageUrl.split(/[?#]/, 1)[0]
      : ''
  const cutoutPath = productCutoutImagePaths[path]
  if (cutoutPath) return imageUrl.replace(path, cutoutPath)
  if (!optimizedProductImagePaths.has(path)) return imageUrl

  return imageUrl.replace(/\.png(?=[?#]|$)/i, '.webp')
}

const publishedStoreRequests = new Map<string, Promise<Store>>()

const loadPublishedStore = (storeSlug: string, reloadTick: number) => {
  const requestKey = `${storeSlug}:${reloadTick}`
  const cachedRequest = publishedStoreRequests.get(requestKey)
  if (cachedRequest) return cachedRequest

  const client = supabase
  if (!client) return Promise.reject(new Error(supabaseConfigurationError))

  const request = (async () => {
    const { data, error } = await client
      .from('stores')
      .select('*')
      .eq('slug', storeSlug)
      .eq('is_published', true)
      .maybeSingle()

    if (error) throw error
    if (!data) throw new Error(`Published store "${storeSlug}" was not found.`)
    return data
  })()

  publishedStoreRequests.set(requestKey, request)
  const clearRequest = () => {
    if (publishedStoreRequests.get(requestKey) === request) {
      publishedStoreRequests.delete(requestKey)
    }
  }
  void request.then(clearRequest, clearRequest)
  return request
}

type CheckoutDetails = {
  fullName: string
  email: string
  phone: string
  recipientType: RecipientType
  recipientName: string
  recipientEmail: string
  recipientPhone: string
  recipientNote: string
  deliveryMethod: DeliveryMethod
  pickupProvider: string
  country: string
  county: string
  town: string
  address: string
  deliveryWindow: string
  deliveryContact: string
  instructions: string
}

type PickupService = { name: string; needsStage: boolean }

// Shown so people see where Sayara is heading; only Kenya can be chosen for now.
const deliveryCountries = ['Kenya', 'Ethiopia', 'Uganda', 'Tanzania']
const townsByCounty: Record<string, string[]> = kenyaPlaces.counties
// "Nairobi", "nairobi county" and "Nairobi City" all mean the same county.
const countyKey = (name: string) => name.trim().toLowerCase().replace(/\s+(city|county)$/, '')
const findCounty = (name = '') => kenyaCounties.find((county) => countyKey(county) === countyKey(name)) ?? ''
const isTownIn = (county: string, town: string) =>
  (townsByCounty[county] ?? []).some((name) => name.toLowerCase() === town.trim().toLowerCase())

const kenyaCounties = [
  'Baringo', 'Bomet', 'Bungoma', 'Busia', 'Elgeyo-Marakwet', 'Embu', 'Garissa',
  'Homa Bay', 'Isiolo', 'Kajiado', 'Kakamega', 'Kericho', 'Kiambu', 'Kilifi',
  'Kirinyaga', 'Kisii', 'Kisumu', 'Kitui', 'Kwale', 'Laikipia', 'Lamu',
  'Machakos', 'Makueni', 'Mandera', 'Marsabit', 'Meru', 'Migori', 'Mombasa',
  "Murang'a", 'Nairobi City', 'Nakuru', 'Nandi', 'Narok', 'Nyamira',
  'Nyandarua', 'Nyeri', 'Samburu', 'Siaya', 'Taita-Taveta', 'Tana River',
  'Tharaka-Nithi', 'Trans Nzoia', 'Turkana', 'Uasin Gishu', 'Vihiga', 'Wajir',
  'West Pokot',
]

const readStorefrontRoute = (): StorefrontRoute => {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/products') return { page: 'catalog' }
  if (pathname === '/favorites') return { page: 'favorites' }
  if (pathname === '/cart') return { page: 'cart' }
  if (pathname === '/checkout') return { page: 'checkout' }
  if (pathname === '/payment') return { page: 'payment' }
  if (pathname === '/order-received') return { page: 'order', justPlaced: true }
  if (pathname === '/track') return { page: 'order', justPlaced: false }
  if (pathname === '/privacy') return { page: 'policy', policyType: 'privacy' }
  if (pathname === '/policies/privacy') return { page: 'policy', policyType: 'privacy' }
  if (pathname === '/policies/delivery') return { page: 'policy', policyType: 'delivery' }
  if (pathname === '/policies/returns') return { page: 'policy', policyType: 'returns' }
  if (pathname === '/policies/terms') return { page: 'policy', policyType: 'terms' }
  if (pathname === '/story') return { page: 'editorial', slug: 'story' }
  if (pathname === '/notes') return { page: 'editorial', slug: 'notes' }
  if (pathname === '/login') return { page: 'login' }
  if (pathname === '/profile') return { page: 'profile' }
  if (pathname === '/reset-password') return { page: 'reset-password' }
  if (pathname === '/admin') return { page: 'admin' }
  if (pathname.startsWith('/products/')) {
    return { page: 'product', productId: pathname.slice('/products/'.length) }
  }
  return { page: 'home' }
}

const readStoredFavorites = (storageKey: string): string[] => {
  try {
    const savedFavorites = window.localStorage.getItem(storageKey)
    if (!savedFavorites) return []
    const parsed: unknown = JSON.parse(savedFavorites)
    if (!Array.isArray(parsed)) throw new Error('Stored wishlist has an invalid shape.')
    return [...new Set(parsed.filter((productId): productId is string => typeof productId === 'string'))]
  } catch (error) {
    console.warn('Could not restore the saved wishlist.', error)
    return []
  }
}

/** Browser, system and device of this visitor, read from the browser itself. Nothing is sent to other services. */
const describeVisitor = () => {
  const agent = navigator.userAgent
  const browser = /Edg\//.test(agent) ? 'Edge'
    : /OPR\/|Opera/.test(agent) ? 'Opera'
      : /SamsungBrowser/.test(agent) ? 'Samsung Internet'
        : /CriOS|Chrome\//.test(agent) ? 'Chrome'
          : /FxiOS|Firefox\//.test(agent) ? 'Firefox'
            : /Safari\//.test(agent) ? 'Safari'
              : 'Other browser'
  const os = /Windows/.test(agent) ? 'Windows'
    : /Android/.test(agent) ? 'Android'
      : /iPhone|iPad|iPod/.test(agent) ? 'iOS'
        : /Mac OS X/.test(agent) ? 'macOS'
          : /CrOS/.test(agent) ? 'ChromeOS'
            : /Linux/.test(agent) ? 'Linux'
              : 'Other system'
  const device = /iPad|Tablet/.test(agent) || (/Android/.test(agent) && !/Mobile/.test(agent)) ? 'Tablet'
    : /Mobi|iPhone|Android/.test(agent) ? 'Phone'
      : 'Computer'
  let referrer = ''
  try {
    referrer = document.referrer ? new URL(document.referrer).hostname : ''
  } catch {
    referrer = ''
  }
  return {
    browser,
    os,
    device,
    language: navigator.language,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    referrer: referrer && referrer !== window.location.hostname ? referrer : 'Direct',
    screen: `${window.screen.width}×${window.screen.height}`,
  }
}

const readStoredTheme = (storageKey: string): ThemeId | null => {
  try {
    const savedTheme = window.localStorage.getItem(storageKey)
    if (!savedTheme) return null
    if (!isThemeId(savedTheme)) throw new Error('Stored storefront theme is invalid.')
    return savedTheme
  } catch (error) {
    console.warn('Could not restore the storefront theme preview.', error)
    return null
  }
}

const getProductVariants = (product: Product) =>
  product.volume_label.split(/[/|,]+/).map((option) => option.trim()).filter(Boolean)

const getFreeDeliveryThreshold = (settings: Json | undefined) => {
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return 0
  const value = settings.free_delivery_threshold
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0
}

const locales = Object.keys(shop.content) as Locale[]
const defaultLocale =
  locales.find((locale) => locale === shop.settings.defaultLanguage) ??
  (() => {
    throw new Error(`Unknown default language: ${shop.settings.defaultLanguage}`)
  })()

const parseLocale = (value: string): Locale => {
  const locale = locales.find((candidate) => candidate === value)
  if (!locale) throw new Error(`Unknown language selected: ${value}`)
  return locale
}

const getFeatureIcon = (name: string) => {
  if (name === 'quality') return FiAward
  if (name === 'delivery') return FiTruck
  if (name === 'categories') return FiGrid
  if (name === 'whatsapp') return FaWhatsapp
  throw new Error(`Unknown feature icon: ${name}`)
}

const getErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof error.message === 'string'
  ) {
    return error.message
  }
  return String(error)
}

const isMissingOptionalExperienceTable = (error: unknown) =>
  typeof error === 'object' &&
  error !== null &&
  'code' in error &&
  (error.code === 'PGRST205' || error.code === '42P01')

function BrandLockup({
  brandName,
  logoImage,
  logoText,
  logoSubtext,
  logoMainFont,
  logoSubtextFont,
}: {
  brandName: string
  logoImage: string
  logoText: string
  logoSubtext: string
  logoMainFont: 'Sora' | 'Inter'
  logoSubtextFont: 'Sora' | 'Inter'
}) {
  if (logoImage) {
    return <img src={logoImage} alt={brandName} />
  }

  return (
    <span className="logo-lockup">
      <span className="logo-wordmark" style={{ fontFamily: logoMainFont }}>{logoText}</span>
      <span className="logo-subword" style={{ fontFamily: logoSubtextFont }}>{logoSubtext}</span>
    </span>
  )
}

const emptyCheckoutDetails: CheckoutDetails = {
  fullName: '',
  email: '',
  phone: '+254 ',
  recipientType: 'self',
  recipientName: '',
  recipientEmail: '',
  recipientPhone: '+254 ',
  recipientNote: '',
  deliveryMethod: 'delivery',
  pickupProvider: '',
  country: 'Kenya',
  county: '',
  town: '',
  address: '',
  deliveryWindow: '',
  deliveryContact: '',
  instructions: '',
}

const catalogChangedKey = 'sayara-catalog-changed'

function App() {
  const storeSlug =
    import.meta.env.VITE_STORE_SLUG || (import.meta.env.DEV ? 'sayara-local-test' : '')
  const themePreviewStorageKey = `sayara-theme-preview:${storeSlug || 'unconfigured'}`
  const favoritesStorageKey = `sayara-favorites:${storeSlug || 'unconfigured'}`
  const cartTokenStorageKey = `sayara-cart-token:${storeSlug || 'unconfigured'}`
  const cartSavedMarkerKey = `sayara-cart-saved:${storeSlug || 'unconfigured'}`
  const [cartToken] = useState(() => {
    try {
      const existing = window.localStorage.getItem(cartTokenStorageKey)
      if (existing && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(existing)) {
        return existing
      }
      const token = window.crypto.randomUUID()
      window.localStorage.setItem(cartTokenStorageKey, token)
      return token
    } catch {
      return ''
    }
  })
  const [locale, setLocale] = useState<Locale>(defaultLocale)
  const [themeOverride, setThemeOverride] = useState<ThemeId | null>(() => {
    // The admin's Appearance page shows the shop in a frame with ?preview-theme=<id>.
    const previewTheme = new URLSearchParams(window.location.search).get('preview-theme')
    return isThemeId(previewTheme) ? previewTheme : readStoredTheme(themePreviewStorageKey)
  })
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarSetting, setSidebarSetting] = useState<'currency' | null>(null)
  const [cartOpen, setCartOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [route, setRoute] = useState(readStorefrontRoute)
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<Record<string, number>>({})
  const [cartLoadedFor, setCartLoadedFor] = useState('')
  const [recentlyAddedId, setRecentlyAddedId] = useState('')
  const [cartFlight, setCartFlight] = useState<{
    id: number
    left: number
    top: number
    x: number
    y: number
    imageUrl: string
  } | null>(null)
  const [favorites, setFavorites] = useState<string[]>(() => readStoredFavorites(favoritesStorageKey))
  const [productCardImageIndexes, setProductCardImageIndexes] = useState<Record<string, number>>({})
  const [featuredReviewSummaries, setFeaturedReviewSummaries] =
    useState<Record<string, ProductReviewSummary>>({})
  const [activeFeatured, setActiveFeatured] = useState({ productIdsKey: '', index: 0 })
  const featuredIndexFrameRef = useRef<number | null>(null)
  const [notice, setNotice] = useState('')
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [store, setStore] = useState<Store | null>(null)
  const [loadedProducts, setProducts] = useState<Product[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [productError, setProductError] = useState('')
  const [catalogReloadTick, setCatalogReloadTick] = useState(0)
  useEffect(() => {
    // An admin save in another tab of this browser reloads the shop here too.
    const reloadOnAdminChange = (event: StorageEvent) => {
      if (event.key === catalogChangedKey) setCatalogReloadTick((tick) => tick + 1)
    }
    window.addEventListener('storage', reloadOnAdminChange)
    return () => window.removeEventListener('storage', reloadOnAdminChange)
  }, [])
  // Which reload the shown prices come from, so checkout waits for fresh prices after a change.
  const [catalogLoadedTick, setCatalogLoadedTick] = useState(-1)
  const [selectedCategory, setSelectedCategory] = useState(
    () => new URLSearchParams(window.location.search).get('category') ?? '',
  )
  const [selectedGalleryImage, setSelectedGalleryImage] = useState('')
  const [failedProductGalleryImages, setFailedProductGalleryImages] = useState<Record<string, string[]>>({})
  const [productImages, setProductImages] = useState<ProductImage[]>([])
  const [catalogImages, setCatalogImages] = useState<ProductImage[]>([])
  const [ritualSteps, setRitualSteps] = useState<ProductRitualStep[]>([])
  const [recommendedProductIds, setRecommendedProductIds] = useState<string[]>([])
  const [productReviews, setProductReviews] = useState<ProductReview[]>([])
  const [experienceLoading, setExperienceLoading] = useState(false)
  const [experienceError, setExperienceError] = useState('')
  const [selectedVariant, setSelectedVariant] = useState('')
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [newsletterMessage, setNewsletterMessage] = useState('')
  const [newsletterBusy, setNewsletterBusy] = useState(false)
  const [cartRecommendationResult, setCartRecommendationResult] = useState<{
    cartKey: string
    ids: string[]
    error: string
  }>({ cartKey: '', ids: [], error: '' })
  const [checkoutDetails, setCheckoutDetails] = useState(emptyCheckoutDetails)
  const [checkoutError, setCheckoutError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mpesa')
  const [placingOrder, setPlacingOrder] = useState(false)
  const [deliveryQuote, setDeliveryQuote] = useState<DeliveryQuote | null>(null)
  const [pickupServices, setPickupServices] = useState<PickupService[]>([])
  const [mpesaPhone, setMpesaPhone] = useState('')
  const checkoutAttempt = useRef({ key: '', token: '' })
  const cartVariantsStorageKey = `sayara-cart-variants:${storeSlug || 'unconfigured'}`
  const [cartVariants, setCartVariants] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(window.localStorage.getItem(cartVariantsStorageKey) ?? '{}') ?? {}
    } catch {
      return {}
    }
  })
  useEffect(() => {
    try {
      window.localStorage.setItem(cartVariantsStorageKey, JSON.stringify(cartVariants))
    } catch (error) {
      console.warn('Could not save the chosen option on this device.', error)
    }
  }, [cartVariants, cartVariantsStorageKey])
  const cartFlightId = useRef(0)
  const theme1FeaturedTrackRef = useRef<HTMLUListElement>(null)

  const content = shop.content[locale]
  const accountCopy = accountCopyByLocale[locale]
  const account = useAccount(store?.id ?? null)
  const profile = account.data?.profile ?? null
  /** The account whose bag and wishlist are on screen; changes are saved to it. */
  const [listsUserId, setListsUserId] = useState('')
  const storeSettings =
    typeof store?.settings === 'object' && store.settings !== null && !Array.isArray(store.settings)
      ? store.settings
      : {}
  const savedPaletteName = isThemeId(storeSettings.theme_palette)
    ? storeSettings.theme_palette
    : defaultThemeId
  const paletteName = themeOverride ?? savedPaletteName
  const activePalette = shop.theme.palettes[paletteName]
  const activeFontFamily =
    paletteName === 'theme1'
      ? shop.theme.palettes.theme1['--font-ui']
      : paletteName === 'beige' ? "'Inter', sans-serif" : shop.theme.fontFamily
  const activeHeadingFontFamily =
    paletteName === 'theme1'
      ? shop.theme.palettes.theme1['--font-display']
      : paletteName === 'beige' ? "'Sora', sans-serif" : shop.theme.headingFontFamily
  const themeOneActive = paletteName === 'theme1'
  const sayaraOriginalActive = paletteName === 'beige'
  const chicCopy = chicCopyByLocale[locale]
  const products = useMemo(
    () => sayaraOriginalActive
      ? loadedProducts.map((product) => ({ ...product, image_url: chicImage(product.image_url) }))
      : loadedProducts,
    [loadedProducts, sayaraOriginalActive],
  )
  const featuredCarouselActive = themeOneActive
  const [featuredPageSize, setFeaturedPageSize] = useState(() =>
    getFeaturedPageSize(themeOneActive),
  )
  const navigationItems = themeOneActive ? content.theme1.navigation : content.navigation
  const changeThemePreview = (value: string) => {
    if (value === 'store') {
      try {
        window.localStorage.removeItem(themePreviewStorageKey)
        setThemeOverride(null)
        setFeaturedPageSize(getFeaturedPageSize(savedPaletteName === 'theme1'))
        setNotice(`Using the saved store theme: ${themePresets[savedPaletteName].label}.`)
      } catch (error) {
        console.warn('Could not reset the storefront theme preview.', error)
        setNotice('The saved store theme could not be restored on this browser.')
      }
      return
    }

    if (!isThemeId(value)) {
      setNotice('That storefront theme is not available.')
      return
    }

    try {
      window.localStorage.setItem(themePreviewStorageKey, value)
      setThemeOverride(value)
      setFeaturedPageSize(getFeaturedPageSize(value === 'theme1'))
      setNotice(`Previewing ${themePresets[value].label} on this browser.`)
    } catch (error) {
      console.warn('Could not save the storefront theme preview.', error)
      setNotice('Theme preview could not be saved on this browser.')
    }
  }
  const renderThemeSwitcher = (className: string) => (
    <div
      className={`storefront-theme-switcher ${className}`}
      role="group"
      aria-label={content.settings.themeTitle}
    >
      {themeSwitcherOptions.map(({ id, label }) => (
        <button
          className={`theme-switcher-option${paletteName === id ? ' is-active' : ''}`}
          type="button"
          key={id}
          aria-pressed={paletteName === id}
          title={themePresets[id].label}
          onClick={() => changeThemePreview(id)}
        >
          {label}
        </button>
      ))}
      <button
        className="theme-switcher-reset"
        type="button"
        aria-label={content.settings.useStoreTheme}
        title={content.settings.useStoreTheme}
        disabled={!themeOverride}
        onClick={() => changeThemePreview('store')}
      >
        <FiRefreshCw aria-hidden="true" />
      </button>
    </div>
  )
  const brandName = store?.name || shop.brand.name
  const logoText = store?.logo_text || shop.brand.logoText
  const logoSubtext = store?.logo_subtext || shop.brand.logoSubtext
  const logoImage = sayaraOriginalActive
    ? '/assets/images/sayara-original-logo.png'
    : store?.logo_url || shop.brand.logoImage
  const logoMainFont = storeSettings.logo_main_font === 'Inter' ? 'Inter' : 'Sora'
  const logoSubtextFont = storeSettings.logo_subtext_font === 'Sora' ? 'Sora' : 'Inter'
  const phone = store?.phone || shop.brand.phone
  const contactEmail = store?.contact_email || shop.brand.email
  const whatsappPhone = store?.whatsapp_phone || shop.brand.whatsappPhone
  const socialLinks = {
    instagram: store?.instagram_url || shop.social.instagram,
    tiktok: store?.tiktok_url || shop.social.tiktok,
    facebook: store?.facebook_url || shop.social.facebook,
    pinterest: store?.pinterest_url || shop.social.pinterest,
  }
  const cartStorageKey = `sayara-cart:${storeSlug || 'unconfigured'}`
  const freeDeliveryThreshold = getFreeDeliveryThreshold(store?.settings)
  const selectedProduct =
    route.page === 'product'
      ? products.find((product) => product.id === route.productId)
      : undefined
  const productRouteId = route.page === 'product' ? route.productId : ''
  const selectedProductName = selectedProduct?.name ?? ''
  const productFound = selectedProduct !== undefined
  const selectedProductDescription =
    selectedProduct?.description && !/^test fixture\b/i.test(selectedProduct.description.trim())
      ? selectedProduct.description
      : ''
  const hasProductDetails = Boolean(
    selectedProduct?.skin_type ||
    selectedProduct?.ingredients ||
    selectedProduct?.how_to_use ||
    selectedProduct?.warnings,
  )
  const cartProductIdsKey = Object.entries(cart)
    .filter(([, quantity]) => quantity > 0)
    .map(([productId]) => productId)
    .sort()
    .join(',')

  const navigate = useCallback((path: string, { replace = false } = {}) => {
    window.history[replace ? 'replaceState' : 'pushState'](null, '', path)
    setRoute(readStorefrontRoute())
    setSelectedCategory(new URLSearchParams(window.location.search).get('category') ?? '')
    setCartOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }, [])

  const handleNavigation = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    const href = event.currentTarget.getAttribute('href') ?? ''
    if (href.startsWith('/')) {
      event.preventDefault()
      navigate(href)
      setMenuOpen(false)
      return
    }

    if (href.startsWith('#') && route.page !== 'home') {
      event.preventDefault()
      window.history.pushState(null, '', `/${href}`)
      setRoute({ page: 'home' })
      setMenuOpen(false)
      window.setTimeout(() => {
        document.getElementById(href.slice(1))?.scrollIntoView()
      }, 0)
    }
  }


  useEffect(() => {
    let cancelled = false

    const loadProducts = async () => {
      if (!supabase) {
        setProductError(supabaseConfigurationError)
        setProductsLoading(false)
        return
      }

      try {
        if (!storeSlug) {
          throw new Error('Set VITE_STORE_SLUG to the published store slug.')
        }

        const storeData = await loadPublishedStore(storeSlug, catalogReloadTick)
        if (cancelled) return
        setStore(storeData)

        const client = supabase
        if (!client) throw new Error(supabaseConfigurationError)
        const imagesRequest = client
          .from('product_images')
          .select('*')
          .eq('store_id', storeData.id)
          .eq('image_type', 'gallery')
          .order('sort_order', { ascending: true })

        void Promise.resolve(imagesRequest).then(({ data, error }) => {
          if (cancelled) return
          if (error) {
            if (error.code === 'PGRST205') {
              console.warn(
                'Product gallery is unavailable until the product_images migration is applied.',
                error,
              )
              setCatalogImages([])
              return
            }
            throw error
          }
          setCatalogImages(
            (data ?? []).map((image) => ({
              ...image,
              image_url: optimizeStorefrontImageUrl(image.image_url),
            })),
          )
        }).catch((error: unknown) => {
          if (cancelled) return
          console.error('Could not load catalog product images.', error)
          setNotice(`Product gallery previews could not be loaded: ${getErrorMessage(error)}`)
        })

        const productsResult = await client
          .from('products')
          .select('*')
          .eq('store_id', storeData.id)
          .eq('is_active', true)
          .eq('is_test_data', storeData.is_test_store)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true })

        if (cancelled) return
        if (productsResult.error) throw productsResult.error

        setProducts(productsResult.data.map((product) => ({
          ...product,
          image_url: optimizeStorefrontImageUrl(product.image_url),
        })))
      } catch (error) {
        if (cancelled) return
        setProductError(getErrorMessage(error))
        setStore(null)
        setProducts([])
        setCatalogImages([])
      } finally {
        if (!cancelled) {
          setProductsLoading(false)
          setCatalogLoadedTick(catalogReloadTick)
        }
      }
    }

    void loadProducts()
    return () => {
      cancelled = true
    }
  }, [storeSlug, catalogReloadTick])

  useEffect(() => {
    const handlePopState = () => {
      setRoute(readStorefrontRoute())
      setSelectedCategory(new URLSearchParams(window.location.search).get('category') ?? '')
      setCartOpen(false)
      window.scrollTo({ top: 0 })
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [])


  useEffect(() => {
    try {
      window.localStorage.setItem(favoritesStorageKey, JSON.stringify(favorites))
    } catch (error) {
      console.warn('Could not save the wishlist on this device.', error)
      setNotice(content.messages.favoritesSaveError)
    }
  }, [content.messages.favoritesSaveError, favorites, favoritesStorageKey])


  useEffect(() => {
    let restoredCart: Record<string, number> = {}
    try {
      const savedCart = window.localStorage.getItem(cartStorageKey)
      if (savedCart) {
        const parsed: unknown = JSON.parse(savedCart)
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Stored cart has an invalid shape.')
        }
        for (const [productId, quantity] of Object.entries(parsed)) {
          if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity <= 0) {
            throw new Error('Stored cart has an invalid quantity.')
          }
          restoredCart[productId] = quantity
        }
      }
    } catch {
      setNotice(content.cart.restoreError)
    }
    setCart(restoredCart)
    setCartLoadedFor(cartStorageKey)
  }, [cartStorageKey, content.cart.restoreError])


  useEffect(() => {
    if (cartLoadedFor !== cartStorageKey) return
    try {
      window.localStorage.setItem(cartStorageKey, JSON.stringify(cart))
      if (Object.keys(cart).length > 0) {
        window.localStorage.setItem(cartSavedMarkerKey, 'true')
      }
    } catch {
      setNotice(content.cart.saveError)
    }
  }, [cart, cartLoadedFor, cartSavedMarkerKey, cartStorageKey, content.cart.saveError])

  // First sign-in on this device joins what was in the bag and wishlist with the account.
  // After that the account decides, so something removed on one device stays removed.
  useEffect(() => {
    if (!profile || listsUserId === account.userId || cartLoadedFor !== cartStorageKey) return
    const syncedKey = `sayara-synced-account:${storeSlug}`
    let joined = false
    try {
      joined = window.localStorage.getItem(syncedKey) === account.userId
      window.localStorage.setItem(syncedKey, account.userId)
    } catch (error) {
      console.warn('Could not remember the synced account on this device.', error)
    }
    setFavorites((current) => joined ? profile.wishlist : [...new Set([...profile.wishlist, ...current])])
    setCart((current) => {
      if (joined) return profile.bag
      const bag = { ...current }
      for (const [id, quantity] of Object.entries(profile.bag)) bag[id] = Math.max(quantity, bag[id] ?? 0)
      return bag
    })
    setCartVariants((current) => ({ ...profile.bag_variants, ...(joined ? {} : current) }))
    setListsUserId(account.userId)
    const [town, county] = profile.location.split(',').map((part) => part.trim())
    setCheckoutDetails((details) => ({
      ...details,
      fullName: details.fullName || profile.full_name,
      email: details.email || account.email,
      phone: details.phone.replace(/\D/g, '').length > 3 ? details.phone : profile.phone ?? details.phone,
      town: details.town || town || '',
      county: details.county || findCounty(county),
    }))
  }, [account.email, account.userId, cartLoadedFor, cartStorageKey, listsUserId, profile, storeSlug])

  const storeId = store?.id ?? ''
  useEffect(() => {
    if (!listsUserId || listsUserId !== account.userId || !storeId) return
    const timer = window.setTimeout(() => {
      saveMyLists(storeId, { wishlist: favorites, bag: cart, variants: cartVariants }).catch((error: unknown) => {
        console.error('Could not save the bag and wishlist to the account.', error)
      })
    }, 500)
    return () => window.clearTimeout(timer)
  }, [account.userId, cart, cartVariants, favorites, listsUserId, storeId])

  useEffect(() => {
    if (cartLoadedFor !== cartStorageKey || !store || !supabase || !cartToken) return
    const database = supabase
    const items = Object.entries(cart)
      .filter(([, quantity]) => quantity > 0)
      .map(([productId, quantity]) => ({ product_id: productId, quantity }))
    let hasSavedCart: boolean
    try {
      hasSavedCart = window.localStorage.getItem(cartSavedMarkerKey) === 'true'
    } catch (error) {
      console.error('Could not read the saved-cart sync marker.', error)
      setNotice(content.cart.saveError)
      return
    }
    if (items.length === 0 && !hasSavedCart) return

    const timer = window.setTimeout(() => {
      const digits = checkoutDetails.phone.replace(/\D/g, '')
      const cartDetails = {
        p_cart_token: cartToken,
        p_store_id: store.id,
        p_items: items,
        p_customer_name: checkoutDetails.fullName.trim() || null,
        p_customer_email: checkoutDetails.email.trim() || null,
        p_customer_phone: digits.length >= 9 ? checkoutDetails.phone.trim() : null,
      }
      // Tells the shop owner which browser and device a saved cart came from.
      // A database without the newer cart function gets the older call instead.
      void database.rpc('save_store_cart', { ...cartDetails, p_visitor: describeVisitor() })
        .then((result) => result.error?.code === 'PGRST202'
          ? database.rpc('save_store_cart', cartDetails)
          : result)
        .then(({ error }) => {
        if (error) {
          console.error('Could not sync this cart to the store.', error)
          setNotice('Your bag is saved on this device, but could not sync to the store.')
          return
        }
        try {
          if (items.length === 0) {
            window.localStorage.removeItem(cartSavedMarkerKey)
          } else {
            window.localStorage.setItem(cartSavedMarkerKey, 'true')
          }
        } catch (storageError) {
          console.error('Could not update the saved-cart sync marker.', storageError)
          setNotice(content.cart.saveError)
        }
      })
    }, 700)

    return () => window.clearTimeout(timer)
  }, [
    cart,
    cartLoadedFor,
    cartSavedMarkerKey,
    cartStorageKey,
    cartToken,
    checkoutDetails.email,
    checkoutDetails.fullName,
    checkoutDetails.phone,
    content.cart.saveError,
    store,
  ])


  useEffect(() => {
    if (productsLoading || productError) return
    setCart((current) => {
      const availableCart = Object.fromEntries(
        Object.entries(current)
          .map(([productId, quantity]) => {
            const product = products.find((item) => item.id === productId)
            return product
              ? [productId, Math.min(quantity, product.stock_count)] as const
              : null
          })
          .filter((entry): entry is readonly [string, number] => entry !== null && entry[1] > 0),
      )
      return Object.keys(availableCart).length === Object.keys(current).length &&
        Object.entries(availableCart).every(([id, quantity]) => current[id] === quantity)
        ? current
        : availableCart
    })
  }, [productError, products, productsLoading, listsUserId])


  useEffect(() => {
    const client = supabase
    if (route.page !== 'product' || !selectedProduct || !store || !client) {
      setProductImages([])
      setRitualSteps([])
      setRecommendedProductIds([])
      setProductReviews([])
      setSelectedGalleryImage('')
      setExperienceError('')
      setExperienceLoading(false)
      return
    }

    let cancelled = false
    const loadProductExperience = async () => {
      setExperienceLoading(true)
      setExperienceError('')
      setSelectedGalleryImage('')
      try {
        const [imagesResult, ritualsResult, recommendationsResult, reviewsResult] =
          await Promise.all([
            client
              .from('product_images')
              .select('*')
              .eq('store_id', store.id)
              .eq('product_id', selectedProduct.id)
              .order('sort_order', { ascending: true }),
            client
              .from('product_ritual_steps')
              .select('*')
              .eq('store_id', store.id)
              .eq('product_id', selectedProduct.id)
              .order('step_number', { ascending: true }),
            client
              .from('product_recommendations')
              .select('recommended_product_id')
              .eq('store_id', store.id)
              .eq('product_id', selectedProduct.id)
              .order('sort_order', { ascending: true }),
            client
              .from('product_reviews')
              .select('*')
              .eq('store_id', store.id)
              .eq('product_id', selectedProduct.id)
              .eq('is_approved', true)
              .order('created_at', { ascending: false }),
          ])

        const experienceResults = [
          ['product_images', imagesResult],
          ['product_ritual_steps', ritualsResult],
          ['product_recommendations', recommendationsResult],
          ['product_reviews', reviewsResult],
        ] as const
        const queryError = experienceResults
          .map(([, result]) => result.error)
          .find((error) => error !== null && !isMissingOptionalExperienceTable(error))
        if (queryError) throw queryError
        if (cancelled) return

        const unavailableTables = experienceResults
          .filter(([, result]) => isMissingOptionalExperienceTable(result.error))
          .map(([table]) => table)
        if (unavailableTables.length > 0) {
          console.warn(
            `Product detail tables unavailable; apply migration 20261206144000_add_product_detail_experience.sql: ${unavailableTables.join(', ')}`,
          )
        }

        setProductImages(
          (imagesResult.error ? [] : imagesResult.data ?? []).map((image) => ({
            ...image,
            image_url: optimizeStorefrontImageUrl(image.image_url),
          })),
        )
        setRitualSteps(ritualsResult.error ? [] : ritualsResult.data ?? [])
        setRecommendedProductIds(
          recommendationsResult.error
            ? []
            : (recommendationsResult.data ?? []).map((item) => item.recommended_product_id),
        )
        setProductReviews(reviewsResult.error ? [] : reviewsResult.data ?? [])
      } catch (error) {
        if (cancelled) return
        setExperienceError(getErrorMessage(error))
      } finally {
        if (!cancelled) setExperienceLoading(false)
      }
    }

    void loadProductExperience()
    return () => {
      cancelled = true
    }
  }, [route.page, selectedProduct, store])


  useEffect(() => {
    const client = supabase
    if (!store || !client || !cartProductIdsKey) return

    let cancelled = false
    const loadCartRecommendations = async () => {
      try {
        const { data, error } = await client
          .from('product_recommendations')
          .select('recommended_product_id')
          .eq('store_id', store.id)
          .in('product_id', cartProductIdsKey.split(','))
          .order('sort_order', { ascending: true })
        if (isMissingOptionalExperienceTable(error)) {
          console.warn(
            'Product suggestions are unavailable until migration 20261206144000_add_product_detail_experience.sql is applied.',
          )
          if (!cancelled) {
            setCartRecommendationResult({
              cartKey: cartProductIdsKey,
              ids: [],
              error: '',
            })
          }
          return
        }
        if (error) throw error
        if (cancelled) return
        setCartRecommendationResult({
          cartKey: cartProductIdsKey,
          ids: Array.from(new Set((data ?? []).map((item) => item.recommended_product_id))),
          error: '',
        })
      } catch (error) {
        if (cancelled) return
        setCartRecommendationResult({
          cartKey: cartProductIdsKey,
          ids: [],
          error: getErrorMessage(error),
        })
      }
    }

    void loadCartRecommendations()
    return () => {
      cancelled = true
    }
  }, [cartProductIdsKey, store])
  const formatPrice = useMemo(
    () =>
      new Intl.NumberFormat(store?.currency_locale || shop.currency.locale[locale], {
        style: 'currency',
        currency: store?.currency_code || shop.currency.code,
        maximumFractionDigits: 0,
      }),
    [locale, store?.currency_code, store?.currency_locale],
  )


  useEffect(() => {
    document.title = `${brandName} | ${content.metadata.title}`
    document.documentElement.lang = shop.settings.languageTags[locale]

    const description = document.querySelector('meta[name="description"]')
    description?.setAttribute('content', content.metadata.description)

    const root = document.getElementById('top')
    Object.entries(activePalette).forEach(([name, value]) => {
      document.documentElement.style.removeProperty(name)
      if (route.page === 'admin') {
        root?.style.removeProperty(name)
      } else {
        root?.style.setProperty(name, value)
      }
    })
    if (route.page === 'admin') {
      document.documentElement.style.removeProperty('--ff-urbanist')
      document.documentElement.style.removeProperty('--ff-sora')
      root?.style.removeProperty('--ff-urbanist')
      root?.style.removeProperty('--ff-sora')
    } else {
      root?.style.setProperty('--ff-urbanist', activeFontFamily)
      root?.style.setProperty('--ff-sora', activeHeadingFontFamily)
    }

    let favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!favicon) {
      favicon = document.createElement('link')
      favicon.rel = 'icon'
      document.head.appendChild(favicon)
    }
    const faviconInitial =
      store?.favicon_initial.replace(/[^a-z0-9]/gi, '').slice(0, 1) || shop.brand.faviconInitial
    const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14" fill="${activePalette['--hoockers-green']}"/><text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="${activePalette['--white']}" font-family="sans-serif" font-size="38" font-weight="700">${faviconInitial}</text></svg>`
    favicon.href = `data:image/svg+xml,${encodeURIComponent(faviconSvg)}`
  }, [activeFontFamily, activeHeadingFontFamily, activePalette, brandName, content.metadata.description, content.metadata.title, locale, route.page, store?.favicon_initial])


  const policyRouteType = route.page === 'policy' ? route.policyType : null
  const editorialSlug = route.page === 'editorial' ? route.slug : null

  useEffect(() => {
    if (route.page === 'product') {
      document.title = productFound
        ? `${selectedProductName} | ${brandName}`
        : `${content.product.notFound} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'catalog') {
      document.title = `${content.catalog.title} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'favorites') {
      document.title = `${content.product.wishlistTitle} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'cart') {
      document.title = `${content.cart.cartPageTitle} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'checkout') {
      document.title = `${content.checkout.title} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'payment') {
      document.title = `${content.checkout.paymentTitle} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'order') {
      document.title = `${content.order.trackTitle} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (['login', 'profile', 'reset-password'].includes(route.page)) {
      document.title = `${route.page === 'login' ? accountCopy.login : route.page === 'profile' ? accountCopy.myProfile : accountCopy.resetTitle} | ${brandName}`
    } else if (policyRouteType) {
      const policyTitleMap: Record<PolicyType, string> = {
        privacy: 'Privacy Policy',
        delivery: 'Delivery Policy',
        returns: 'Returns & Exchanges',
        terms: 'Terms of Service',
      }
      document.title = `${policyTitleMap[policyRouteType]} | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (editorialSlug) {
      document.title =
        editorialSlug === 'story' ? `Our Story | ${brandName}` : `Self-Care Notes | ${brandName}`
      window.scrollTo({ top: 0 })
    } else if (route.page === 'admin') {
      document.title = `Admin | ${brandName}`
      // Installing from the admin page creates an app that opens the dashboard.
      document.querySelector('link[rel="manifest"]')?.setAttribute('href', '/admin-manifest.json')
      window.scrollTo({ top: 0 })
    } else if (window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
    }
  }, [
    accountCopy,
    brandName,
    content.cart.cartPageTitle,
    content.catalog.title,
    content.checkout.paymentTitle,
    content.checkout.title,
    content.order.trackTitle,
    content.product.notFound,
    content.product.wishlistTitle,
    productFound,
    productRouteId,
    policyRouteType,
    editorialSlug,
    route.page,
    selectedProductName,
  ])


  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-header]')
    let lastScrollPosition = window.scrollY
    let frameId = 0
    let backToTopVisible = false

    const updateScrollVisuals = () => {
      frameId = 0
      const currentScrollPosition = window.scrollY

      if (header) {
        header.classList.toggle('active', currentScrollPosition > 150)
        header.classList.toggle('header-hide', currentScrollPosition > lastScrollPosition)
      }

      const shouldShowBackToTop = currentScrollPosition > 300
      if (backToTopVisible !== shouldShowBackToTop) {
        backToTopVisible = shouldShowBackToTop
        setShowBackToTop(shouldShowBackToTop)
      }

      lastScrollPosition = currentScrollPosition
    }

    const scheduleScrollUpdate = () => {
      if (frameId === 0) frameId = window.requestAnimationFrame(updateScrollVisuals)
    }

    scheduleScrollUpdate()
    window.addEventListener('scroll', scheduleScrollUpdate, { passive: true })
    return () => {
      window.removeEventListener('scroll', scheduleScrollUpdate)
      if (frameId !== 0) window.cancelAnimationFrame(frameId)
    }
  }, [sayaraOriginalActive])

  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>('[data-section]')
    if (typeof IntersectionObserver === 'undefined') {
      sections.forEach((section) => section.classList.add('active'))
      return
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting || entry.boundingClientRect.top < window.innerHeight / 2) {
          entry.target.classList.add('active')
          observer.unobserve(entry.target)
        }
      })
    }, { rootMargin: '0px 0px -50% 0px' })

    sections.forEach((section) => observer.observe(section))
    return () => observer.disconnect()
  }, [route.page, sayaraOriginalActive])


  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 2600)
    return () => window.clearTimeout(timeout)
  }, [notice])

  const itemCount = Object.values(cart).reduce((sum, quantity) => sum + quantity, 0)
  const cartItems = products.filter((product) => (cart[product.id] ?? 0) > 0)
  const favoriteProducts = products.filter((product) => favorites.includes(product.id))
  const cartProductIds = new Set(cartItems.map((product) => product.id))
  const subtotal = cartItems.reduce(
    (sum, product) => sum + product.final_price * cart[product.id],
    0,
  )
  const selectedCounty = kenyaCounties.find(
    (county) => county.toLowerCase() === checkoutDetails.county.trim().toLowerCase(),
  ) ?? ''
  const deliveryQuoteKey = [storeId, selectedCounty, subtotal, catalogReloadTick].join('|')

  useEffect(() => {
    const client = supabase
    if (!client || !storeId || !selectedCounty || subtotal <= 0) return
    let cancelled = false
    void client.rpc('quote_delivery_fee', {
      p_store_id: storeId,
      p_county: selectedCounty,
      p_subtotal: subtotal,
    }).then(({ data, error }) => {
      if (cancelled) return
      if (error || !data?.[0]) {
        console.error('Could not load the delivery fee.', error)
        setCheckoutError(content.checkout.orderErrors.other)
        return
      }
      setDeliveryQuote({ key: deliveryQuoteKey, fee: Number(data[0].delivery_fee), status: data[0].fee_status })
    })
    return () => { cancelled = true }
  }, [content.checkout.orderErrors.other, deliveryQuoteKey, selectedCounty, storeId, subtotal])

  useEffect(() => {
    const client = supabase
    if (!client || !storeId) return
    let cancelled = false
    void client
      .from('delivery_methods')
      .select('*')
      .eq('store_id', storeId)
      .eq('is_active', true)
      .order('sort_order', { ascending: true })
      .then(({ data, error }) => {
        if (error) console.error('Could not load pickup services.', error)
        if (!cancelled) {
          setPickupServices((data ?? []).map((method) => ({
            name: method.name,
            // Riders (Uber, Bolt) come to the door; parcel services drop at a stage.
            needsStage: method.needs_stage ?? !/uber|bolt/i.test(method.name),
          })))
        }
      })
    return () => { cancelled = true }
  }, [storeId])

  const normalizedSearch = search.trim().toLocaleLowerCase(locale)
  const matchesSearch = (product: Product) =>
    !normalizedSearch ||
    `${product.name} ${product.description} ${product.product_type}`
      .toLocaleLowerCase(locale)
      .includes(normalizedSearch)
  const allFeaturedProducts = products.filter((product) => product.is_featured)
  const featuredProducts = sayaraOriginalActive
    ? [...allFeaturedProducts, ...products.filter((product) => !product.is_featured)]
        .sort((first, second) => Number(second.final_price > 0) - Number(first.final_price > 0))
        .slice(0, 16)
    : allFeaturedProducts.filter(matchesSearch).slice(0, 8)
  const featuredProductIdsKey = featuredProducts.map((product) => product.id).join(',')
  const reviewCardProducts =
    route.page === 'home'
      ? featuredProducts
      : route.page === 'catalog'
        ? products
        : route.page === 'favorites'
          ? favoriteProducts
          : []
  const reviewCardProductIdsKey = [...new Set(reviewCardProducts.map((product) => product.id))].join(',')
  const featuredPageCount = Math.ceil(featuredProducts.length / featuredPageSize)
  const activeFeaturedIndex =
    activeFeatured.productIdsKey === featuredProductIdsKey
      ? Math.min(activeFeatured.index, Math.max(featuredPageCount - 1, 0))
      : 0
  const catalogImageUrlsByProductId = useMemo(() => {
    const imagesByProduct = new Map<string, string[]>()
    catalogImages.forEach((image) => {
      const images = imagesByProduct.get(image.product_id) ?? []
      images.push(image.image_url)
      imagesByProduct.set(image.product_id, images)
    })
    return imagesByProduct
  }, [catalogImages])

  useEffect(() => {
    const mobileViewport = window.matchMedia('(max-width: 600px)')
    const tabletViewport = window.matchMedia('(max-width: 860px)')
    const updatePageSize = () => setFeaturedPageSize(getFeaturedPageSize(themeOneActive))
    mobileViewport.addEventListener('change', updatePageSize)
    tabletViewport.addEventListener('change', updatePageSize)
    return () => {
      mobileViewport.removeEventListener('change', updatePageSize)
      tabletViewport.removeEventListener('change', updatePageSize)
    }
  }, [themeOneActive])

  const scrollFeaturedProducts = (direction: -1 | 1) => {
    const track = theme1FeaturedTrackRef.current
    if (!(track instanceof HTMLElement)) return

    track.scrollBy({
      left: direction * track.clientWidth,
      behavior: 'smooth',
    })
  }

  const updateFeaturedIndex = () => {
    if (featuredIndexFrameRef.current !== null) return
    featuredIndexFrameRef.current = window.requestAnimationFrame(() => {
      featuredIndexFrameRef.current = null
      const track = theme1FeaturedTrackRef.current
      if (!(track instanceof HTMLElement) || track.clientWidth === 0) return

      const index = Math.round(track.scrollLeft / track.clientWidth)
      const nextIndex = Math.min(index, Math.max(featuredPageCount - 1, 0))
      setActiveFeatured((current) =>
        current.productIdsKey === featuredProductIdsKey && current.index === nextIndex
          ? current
          : { productIdsKey: featuredProductIdsKey, index: nextIndex },
      )
    })
  }

  useEffect(() => () => {
    if (featuredIndexFrameRef.current !== null) {
      window.cancelAnimationFrame(featuredIndexFrameRef.current)
    }
  }, [featuredProductIdsKey, route.page])

  const showFeaturedProduct = (index: number) => {
    const track = theme1FeaturedTrackRef.current
    if (!(track instanceof HTMLElement)) return

    track.scrollTo({ left: index * track.clientWidth, behavior: 'smooth' })
  }

  useEffect(() => {
    const client = supabase
    const cardReviewRoute =
      route.page === 'home' || route.page === 'catalog' || route.page === 'favorites'
    if (
      (!themeOneActive && !sayaraOriginalActive) ||
      !cardReviewRoute ||
      !store ||
      !client ||
      !reviewCardProductIdsKey
    ) return

    let cancelled = false
    const loadProductCardRatings = async () => {
      try {
        const { data, error } = await client
          .from('product_reviews')
          .select('product_id,rating')
          .eq('store_id', store.id)
          .eq('is_approved', true)
          .in('product_id', reviewCardProductIdsKey.split(','))

        if (error) {
          if (isMissingOptionalExperienceTable(error)) {
            console.warn('Apply migration 20261206144000_add_product_detail_experience.sql to enable product ratings.')
            return
          }
          throw error
        }
        if (cancelled) return

        const totals: Record<string, { total: number; count: number }> = {}
        data.forEach(({ product_id, rating }) => {
          const current = totals[product_id] ?? { total: 0, count: 0 }
          totals[product_id] = { total: current.total + rating, count: current.count + 1 }
        })
        const summaries: Record<string, ProductReviewSummary> = {}
        Object.entries(totals).forEach(([productId, { total, count }]) => {
          summaries[productId] = { average: total / count, count }
        })
        setFeaturedReviewSummaries(summaries)
      } catch (error) {
        if (cancelled) return
        console.warn('Could not load product card ratings.', error)
        setNotice('Product ratings could not be loaded.')
      }
    }

    void loadProductCardRatings()
    return () => {
      cancelled = true
    }
  }, [reviewCardProductIdsKey, route.page, store, themeOneActive, sayaraOriginalActive])

  const productTypes = Array.from(new Set(products.map((product) => product.product_type).filter(Boolean)))
  const matchesCategory = (product: Product) => {
    if (isChicCategory(selectedCategory)) return getChicCategory(product) === selectedCategory
    const type = product.product_type.toLocaleLowerCase(locale)
    if (themeOneActive && selectedCategory === 'handbags-totes') {
      return /handbag|tote|mini bag|designer bag/.test(`${product.name} ${type}`.toLocaleLowerCase(locale))
    }
    if (themeOneActive && selectedCategory === 'phone-cases-charms') {
      return /phone|case|charm|accessor/.test(`${product.name} ${type}`.toLocaleLowerCase(locale))
    }
    if (themeOneActive && selectedCategory === 'curated-girly-sets') {
      return /gift|set|bundle|curated/.test(`${product.name} ${type}`.toLocaleLowerCase(locale))
    }
    if (selectedCategory === 'skincare-beauty') {
      return /skin|beaut|cosmetic|makeup/.test(type)
    }
    if (selectedCategory === 'scrubs-nurse') {
      return /scrub|nurs|medical|uniform/.test(type)
    }
    return !selectedCategory || product.product_type === selectedCategory
  }
  const catalogProducts = products.filter(
    (product) => matchesSearch(product) && matchesCategory(product),
  )
  const relatedProducts = recommendedProductIds
    .map((productId) => products.find((product) => product.id === productId))
    .filter((product): product is Product => product !== undefined)
  const canBuy = (product: Product) =>
    product.stock_count > 0 && product.final_price > 0 && !cartProductIds.has(product.id)
  const detailQuantity = selectedProduct ? cart[selectedProduct.id] ?? 0 : 0
  // The owner's own picks come first; otherwise products that are really used together.
  const detailDiscoveryProducts = selectedProduct
    ? [...new Set([
        ...relatedProducts.filter((product) => product.stock_count > 0 && product.final_price > 0),
        ...pairProducts(products.filter((product) => product.stock_count > 0 && product.final_price > 0), [selectedProduct]),
      ])].slice(0, 3)
    : []
  const currentCartRecommendationIds =
    cartRecommendationResult.cartKey === cartProductIdsKey ? cartRecommendationResult.ids : []
  const cartRecommendationError =
    cartRecommendationResult.cartKey === cartProductIdsKey ? cartRecommendationResult.error : ''
  const configuredCartRecommendations = currentCartRecommendationIds
    .map((productId) => products.find((product) => product.id === productId))
    .filter((product): product is Product => product !== undefined)
    .filter(canBuy)
  const bagProducts = [...cartProductIds]
    .reverse()
    .map((productId) => products.find((product) => product.id === productId))
    .filter((product): product is Product => product !== undefined)
  const cartRecommendations = [...new Set([
    ...configuredCartRecommendations,
    ...pairProducts(products.filter(canBuy), bagProducts),
  ])].slice(0, 4)
  const averageRating =
    productReviews.length > 0
      ? productReviews.reduce((sum, review) => sum + review.rating, 0) / productReviews.length
      : 0
  const freeDeliveryProgress =
    freeDeliveryThreshold > 0 ? Math.min(subtotal / freeDeliveryThreshold, 1) * 100 : 0
  const amountToFreeDelivery = Math.max(freeDeliveryThreshold - subtotal, 0)
  const selectedProductImages = selectedProduct
    ? productImages
        .filter((image) => image.product_id === selectedProduct.id)
        .map((image) => sayaraOriginalActive ? { ...image, image_url: chicImage(image.image_url) } : image)
    : []
  const productGalleryCandidates = selectedProduct
    ? [selectedProduct.image_url, ...selectedProductImages.map((image) => image.image_url)]
        .filter((imageUrl, index, imageUrls) => imageUrl && imageUrls.indexOf(imageUrl) === index)
    : []
  const failedImagesForProduct = selectedProduct
    ? failedProductGalleryImages[selectedProduct.id] ?? []
    : []
  const detailGalleryUrls = productGalleryCandidates.filter(
    (imageUrl) => !failedImagesForProduct.includes(imageUrl),
  )
  const activeImageUrl =
    detailGalleryUrls.find((imageUrl) => imageUrl === selectedGalleryImage) ??
    detailGalleryUrls[0] ??
    ''
  const activeProductImage = selectedProductImages.find((image) => image.image_url === activeImageUrl)
  const activeImageAlt =
    activeProductImage?.alt_text || selectedProduct?.name || ''
  const activeImageType = activeProductImage?.image_type ?? 'product'
  const markProductGalleryImageFailed = (productId: string, imageUrl: string) => {
    setFailedProductGalleryImages((current) => {
      const failedImages = current[productId] ?? []
      return failedImages.includes(imageUrl)
        ? current
        : { ...current, [productId]: [...failedImages, imageUrl] }
    })
  }
  const whatsappUrl =
    shop.integrations.whatsappBaseUrl + whatsappPhone.replace(/\D/g, '')

  const productInquiryUrl = (product: Product) => {
    if (!whatsappPhone) return ''

    const imageUrl = new URL(product.image_url, window.location.origin).toString()
    const message = content.messages.whatsappInquiry
      .replace('{store}', brandName)
      .replace('{product}', product.name)
      .replace('{price}', formatPrice.format(product.final_price))
    const isLocalImage = ['localhost', '127.0.0.1'].includes(new URL(imageUrl).hostname)
    const imageLine = isLocalImage
      ? ''
      : `\n${content.messages.whatsappProductImage.replace('{image}', imageUrl)}`
    return `${whatsappUrl}?text=${encodeURIComponent(`${message}${imageLine}`)}`
  }

  const changeQuantity = (product: Product, change: number) => {
    setCart((current) => {
      const quantity = (current[product.id] ?? 0) + change
      if (quantity <= 0) {
        const next = { ...current }
        delete next[product.id]
        return next
      }
      return { ...current, [product.id]: Math.min(quantity, product.stock_count) }
    })
  }

  const getAvailableQuantity = (product: Product) =>
    product.final_price > 0 ? Math.max(product.stock_count - (cart[product.id] ?? 0), 0) : 0

  const getAddToCartLabel = (product: Product) => {
    if (product.stock_count <= 0 || product.final_price <= 0) return content.product.outOfStock
    if (getAvailableQuantity(product) <= 0) return content.cart.inBag
    return content.labels.addToCart
  }

  const buyAgain = (items: { productId: string; quantity: number; variant: string }[]) => {
    const available = items.filter(({ productId }) => {
      const product = products.find((item) => item.id === productId)
      return product && product.stock_count > 0 && product.final_price > 0
    })
    setCart((current) => {
      const next = { ...current }
      for (const { productId, quantity } of available) {
        const stock = products.find((item) => item.id === productId)?.stock_count ?? 0
        next[productId] = Math.min(Math.max(quantity, next[productId] ?? 0), stock)
      }
      return next
    })
    setCartVariants((current) => ({
      ...current,
      ...Object.fromEntries(available.filter((item) => item.variant).map((item) => [item.productId, item.variant])),
    }))
    setCartOpen(true)
  }

  /** The bag and wishlist stay with the account; this device is left empty for the next person. */
  const signOutCustomer = async () => {
    if (!supabase) return
    if (listsUserId && store) {
      await saveMyLists(store.id, { wishlist: favorites, bag: cart, variants: cartVariants }).catch((error: unknown) => {
        console.error('Could not save the bag and wishlist to the account.', error)
      })
    }
    const { error } = await supabase.auth.signOut({ scope: 'local' })
    if (error) console.error('Could not end the session on the server.', error)
    setListsUserId('')
    setFavorites([])
    setCart({})
    setCartVariants({})
    setCheckoutDetails(emptyCheckoutDetails)
    forgetLastOrder(storeSlug)
    try {
      window.localStorage.removeItem(`sayara-synced-account:${storeSlug}`)
    } catch (storageError) {
      console.warn('Could not forget the synced account on this device.', storageError)
    }
    navigate('/', { replace: true })
  }

  const toggleFavorite = (product: Product) => {
    const isFavorite = favorites.includes(product.id)
    setFavorites((current) =>
      isFavorite
        ? current.filter((id) => id !== product.id)
        : [...current, product.id],
    )
    setNotice(isFavorite ? content.messages.removedFavorite : content.messages.addedFavorite)
  }

  const addToCart = (product: Product, quantity = 1, origin?: HTMLElement) => {
    const availableQuantity = getAvailableQuantity(product)
    if (availableQuantity <= 0 || quantity > availableQuantity) {
      setNotice(content.labels.stockLimitReached)
      return
    }
    const cartButton = document.querySelector<HTMLElement>('.cart-trigger')
    if (origin && cartButton) {
      const source = origin.getBoundingClientRect()
      const destination = cartButton.getBoundingClientRect()
      const flightSize = 72
      const left = source.left + source.width / 2 - flightSize / 2
      const top = source.top + source.height / 2 - flightSize / 2
      setCartFlight({
        id: ++cartFlightId.current,
        left,
        top,
        x: destination.left + destination.width / 2 - flightSize / 2 - left,
        y: destination.top + destination.height / 2 - flightSize / 2 - top,
        imageUrl: product.image_url,
      })
    }
    changeQuantity(product, quantity)
    const options = getProductVariants(product)
    if (options.length > 1) {
      setCartVariants({
        ...cartVariants,
        [product.id]: options.includes(selectedVariant) ? selectedVariant : options[0],
      })
    }
    setRecentlyAddedId(product.id)
    setNotice('')
  }

  const subscribeToNewsletter = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const client = supabase
    const normalizedEmail = newsletterEmail.trim().toLowerCase()

    if (!client || !store || !normalizedEmail) {
      setNewsletterMessage(content.footer.newsletter.unavailable)
      return
    }

    setNewsletterBusy(true)
    setNewsletterMessage('')
    try {
      const { error } = await client
        .from('newsletter_subscribers')
        .insert({ store_id: store.id, email: normalizedEmail })

      if (error?.code === '23505') {
        setNewsletterMessage(content.footer.newsletter.alreadySubscribed)
      } else if (error) {
        throw error
      } else {
        setNewsletterEmail('')
        setNewsletterMessage(content.footer.newsletter.success)
      }
    } catch (error) {
      const details = ` ${getErrorMessage(error)}`
      setNewsletterMessage(`${content.footer.newsletter.failure}${details}`)
    } finally {
      setNewsletterBusy(false)
    }
  }

  const saveForLater = (product: Product) => {
    setFavorites((current) =>
      current.includes(product.id) ? current : [...current, product.id],
    )
    changeQuantity(product, -(cart[product.id] ?? 0))
    setNotice(content.messages.addedFavorite)
  }

  const closeCart = () => {
    setCartOpen(false)
    setRecentlyAddedId('')
  }

  const recentlyAddedProduct = products.find((product) => product.id === recentlyAddedId)
  const drawerPairing = cartRecommendations[0]

  const pairing = (product: Product) => (
    <ChicPairing
      product={product}
      format={formatPrice}
      quantity={cart[product.id] ?? 0}
      addLabel={content.labels.addToCart}
      onNavigate={(event) => {
        closeCart()
        handleNavigation(event)
      }}
      onAdd={(origin) => addToCart(product, 1, origin)}
    />
  )

  const productCard = (product: Product, inGrid = false) => {
    const failedImages = failedProductGalleryImages[product.id] ?? []
    if (sayaraOriginalActive) {
      return (
        <ChicProductCard
          key={product.id}
          product={product}
          imageUrl={[product.image_url, ...(catalogImageUrlsByProductId.get(product.id) ?? [])]
            .find((imageUrl) => imageUrl && !failedImages.includes(imageUrl))}
          quantity={cart[product.id] ?? 0}
          favorite={favorites.includes(product.id)}
          copy={chicCopy}
          format={formatPrice}
          labels={{
            favorite: content.accessibility.toggleFavorite,
            imageUnavailable: content.product.imageUnavailable,
          }}
          inquiryUrl={productInquiryUrl(product)}
          onNavigate={handleNavigation}
          onAdd={(origin) => addToCart(product, 1, origin)}
          onChange={(change) => changeQuantity(product, change)}
          onToggleFavorite={() => toggleFavorite(product)}
          onImageError={(imageUrl) => markProductGalleryImageFailed(product.id, imageUrl)}
        />
      )
    }
    const productImageUrls = [
      product.image_url,
      ...(catalogImageUrlsByProductId.get(product.id) ?? []),
    ].filter(
      (imageUrl, index, imageUrls) =>
        imageUrl && imageUrls.indexOf(imageUrl) === index && !failedImages.includes(imageUrl),
    )
    const selectedImageIndex = themeOneActive
      ? Math.min(productCardImageIndexes[product.id] ?? 0, Math.max(productImageUrls.length - 1, 0))
      : 0
    const primaryImageUrl = productImageUrls[selectedImageIndex]
    const secondaryImageUrl = themeOneActive
      ? undefined
      : productImageUrls.find((imageUrl, index) => index > 0 && imageUrl !== primaryImageUrl)
    const reviewSummary = featuredReviewSummaries[product.id]
    const displayCardDescription =
      /^test fixture|^preview listing/i.test(product.description.trim())
        ? product.product_type
        : product.description

    return (
    <li className={`scrollbar-item${inGrid ? ' product-grid-item' : ''}`} key={product.id}>
      <article
        className={`shop-card${themeOneActive ? ' theme1-product-card' : ''}`}
      >
        <div className={`card-banner img-holder product-image-holder${secondaryImageUrl ? ' has-secondary-image' : ''}`}>
          {themeOneActive && (
            <span className="theme1-product-badge">
              {product.is_featured ? content.theme1.featuredBadge : content.theme1.curatedBadge}
            </span>
          )}
          {product.is_featured && product.sort_order % 3 !== 1 && (
            <svg
              className={`product-bow bow-position-${product.sort_order % 3}`}
              viewBox="0 0 64 58"
              aria-hidden="true"
            >
              <path className="bow-tail" d="M29 27c-7 3-13 3-18 7L7 51l17-8 9-11z" />
              <path className="bow-tail" d="M35 27c7 3 13 3 18 7l4 17-17-8-9-11z" />
              <path className="bow-loop" d="M29 25C21 13 9 12 7 19c-2 7 9 12 24 12z" />
              <path className="bow-loop" d="M35 25c8-12 20-13 22-6 2 7-9 12-24 12z" />
              <path className="bow-fold" d="M11 35c5 0 10-2 15-6m27 6c-5 0-10-2-15-6" />
              <ellipse className="bow-knot" cx="32" cy="28" rx="4.5" ry="5" />
            </svg>
          )}
          <a href={`/products/${product.id}`} onClick={handleNavigation} aria-label={`${content.product.viewDetails}: ${product.name}`}>
            {primaryImageUrl ? (
              <img
                src={primaryImageUrl}
                loading="lazy"
                decoding="async"
                alt={product.name}
                className="img-cover product-image-primary"
                onError={() => markProductGalleryImageFailed(product.id, primaryImageUrl)}
              />
            ) : (
              <span className="product-card-image-unavailable" role="img" aria-label={content.product.imageUnavailable}>
                <FiImage aria-hidden="true" />
              </span>
            )}
            {secondaryImageUrl && (
              <img
                src={secondaryImageUrl}
                loading="lazy"
                decoding="async"
                alt=""
                className="img-cover product-image-secondary"
                aria-hidden="true"
                onError={() => markProductGalleryImageFailed(product.id, secondaryImageUrl)}
              />
            )}
          </a>
          {cart[product.id] > 0 && (
            <span className="product-in-bag-ribbon" role="status">
              <FiCheck aria-hidden="true" />
              {content.cart.inBagCount.replace('{count}', String(cart[product.id]))}
            </span>
          )}
          <div className="card-actions">
            <button
              className={`action-btn${favorites.includes(product.id) ? ' is-selected' : ''}`}
              type="button"
              aria-label={`${content.accessibility.toggleFavorite}: ${product.name}`}
              aria-pressed={favorites.includes(product.id)}
              onClick={() => toggleFavorite(product)}
            >
              <FiHeart aria-hidden="true" />
            </button>
          </div>
        </div>
        {themeOneActive && (
          <div className="theme1-image-pagination" role="group" aria-label={`Images of ${product.name}`}>
            {productImageUrls.map((_, index) => (
              <button
                className={index === selectedImageIndex ? 'is-active' : ''}
                type="button"
                key={`${product.id}-image-${index}`}
                aria-label={content.theme1.imageNumberLabel
                  .replace('{current}', String(index + 1))
                  .replace('{total}', String(productImageUrls.length))}
                aria-pressed={index === selectedImageIndex}
                onClick={() => setProductCardImageIndexes((current) => ({ ...current, [product.id]: index }))}
              />
            ))}
          </div>
        )}
        {themeOneActive ? (
          <div className="card-content theme1-product-content">
            <h3 className="theme1-product-title">
              <a href={`/products/${product.id}`} onClick={handleNavigation}>{product.name}</a>
            </h3>
            <p className="theme1-product-description">{displayCardDescription}</p>
            {reviewSummary ? (
              <div
                className="theme1-product-rating"
                aria-label={`${reviewSummary.average.toFixed(1)} out of 5, ${reviewSummary.count} reviews`}
              >
                <span aria-hidden="true">★</span>
                <strong>{reviewSummary.average.toFixed(1)}</strong>
                <small>({reviewSummary.count})</small>
              </div>
            ) : (
              <p className="theme1-product-rating theme1-no-ratings">{content.theme1.noRatings}</p>
            )}
            <div className="price">
              {product.base_price > product.final_price && (
                <del className="del">{formatPrice.format(product.base_price)}</del>
              )}
              <span className="span">{formatPrice.format(product.final_price)}</span>
            </div>
            <div className="product-card-actions">
              <button
                className="product-text-action"
                type="button"
                disabled={getAvailableQuantity(product) <= 0}
                aria-label={`${getAddToCartLabel(product)}: ${product.name}`}
                onClick={(event) => addToCart(product, 1, event.currentTarget)}
              >
                {getAddToCartLabel(product)}
              </button>
              {productInquiryUrl(product) && (
                <a
                  className="product-whatsapp-action"
                  href={productInquiryUrl(product)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ask about ${product.name} on WhatsApp`}
                >
                  <FaWhatsapp aria-hidden="true" />
                </a>
              )}
            </div>
          </div>
        ) : (
          <div className="card-content">
            <div className="price">
              {product.base_price > product.final_price && (
                <del className="del">{formatPrice.format(product.base_price)}</del>
              )}
              <span className="span">{formatPrice.format(product.final_price)}</span>
            </div>
            <div className="product-card-actions">
              <button
                className="product-text-action"
                type="button"
                disabled={getAvailableQuantity(product) <= 0}
                aria-label={`${getAddToCartLabel(product)}: ${product.name}`}
                onClick={(event) => addToCart(product, 1, event.currentTarget)}
              >
                {getAddToCartLabel(product)}
              </button>
              {productInquiryUrl(product) && (
                <a
                  className="product-whatsapp-action"
                  href={productInquiryUrl(product)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Ask about ${product.name} on WhatsApp`}
                >
                  <FaWhatsapp aria-hidden="true" />
                </a>
              )}
            </div>
            <h3>
              <a href={`/products/${product.id}`} onClick={handleNavigation} className="card-title">{product.name}</a>
            </h3>
          </div>
        )}
      </article>
    </li>
    )
  }

  const freeDeliveryProgressView = freeDeliveryThreshold > 0 && (
    <div className="free-delivery-progress">
      <p>
        {amountToFreeDelivery > 0
          ? content.cart.freeDeliveryRemaining.replace('{amount}', formatPrice.format(amountToFreeDelivery))
          : content.cart.freeDeliveryReached}
      </p>
      <div
        className="free-delivery-track"
        role="progressbar"
        aria-label={content.cart.freeDeliveryReached}
        aria-valuemin={0}
        aria-valuemax={freeDeliveryThreshold}
        aria-valuenow={Math.min(subtotal, freeDeliveryThreshold)}
      >
        <span style={{ width: `${freeDeliveryProgress}%` }} />
      </div>
    </div>
  )

  const catalogPage = (
    <section className="section catalog-page" id="products">
      <div className="container">
        <a className="catalog-back-link" href="/#home" onClick={handleNavigation}>
          <FiArrowLeft aria-hidden="true" />
          {content.catalog.backHome}
        </a>
        <div className="catalog-heading">
          <div>
            <p className="section-kicker">{content.catalog.eyebrow}</p>
            <h1 className="h1">{sayaraOriginalActive && isChicCategory(selectedCategory) ? chicCopy.categories[selectedCategory] : content.catalog.title}</h1>
            <p className="catalog-description">{content.catalog.description}</p>
          </div>
          {!productsLoading && !productError && (!sayaraOriginalActive || catalogProducts.length > 0) && (
            <span className="catalog-count">{sayaraOriginalActive ? catalogProducts.length : products.length} {content.catalog.productsCount}</span>
          )}
        </div>
        <form className="catalog-search" onSubmit={(event) => event.preventDefault()}>
          <FiSearch aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={content.catalog.searchPlaceholder}
            aria-label={content.catalog.searchPlaceholder}
          />
        </form>
        {!productsLoading && !productError && productTypes.length > 0 && (
          <div className="catalog-filters" aria-label={content.catalog.categories}>
            <button
              className={`category-chip${selectedCategory ? '' : ' is-active'}`}
              type="button"
              aria-pressed={!selectedCategory}
              onClick={() => setSelectedCategory('')}
            >
              {content.catalog.allCategories}
            </button>
            {sayaraOriginalActive ? chicCategoryIds.map((category) => (
              <button
                className={`category-chip${selectedCategory === category ? ' is-active' : ''}`}
                type="button"
                aria-pressed={selectedCategory === category}
                key={category}
                onClick={() => setSelectedCategory(category)}
              >
                {chicCopy.categories[category]}
              </button>
            )) : productTypes.map((productType) => (
              <button
                className={`category-chip${selectedCategory === productType ? ' is-active' : ''}`}
                type="button"
                aria-pressed={selectedCategory === productType}
                key={productType}
                onClick={() => setSelectedCategory(productType)}
              >
                {productType}
              </button>
            ))}
          </div>
        )}
        {productsLoading && sayaraOriginalActive ? (
          <ChicLoader label={content.shop.loadingProducts} />
        ) : productsLoading ? (
          <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
        ) : productError ? (
          <p className="empty-results" role="alert">
            {content.shop.productLoadError}: {productError}
          </p>
        ) : catalogProducts.length > 0 ? (
          <ul className={sayaraOriginalActive ? 'chic-grid' : 'product-grid'}>
            {catalogProducts.map((product) => productCard(product, true))}
          </ul>
        ) : sayaraOriginalActive && !normalizedSearch ? (
          <ChicEmpty copy={chicCopy} whatsappUrl={whatsappPhone ? whatsappUrl : ''} />
        ) : (
          <p className="empty-results">{content.catalog.noResults}</p>
        )}
      </div>
    </section>
  )

  const favoritesPage = (
    <section className="section favorites-page">
      <div className="container">
        <div className="catalog-heading">
          <div>
            <p className="section-kicker">{content.accessibility.favorites}</p>
            <h1 className="h1">{content.product.wishlistTitle}</h1>
            <p className="catalog-description">{content.product.wishlistDescription}</p>
          </div>
          <span className="catalog-count">
            {content.messages.favoritesCount.replace('{count}', String(favoriteProducts.length))}
          </span>
        </div>
        {productsLoading ? (
          <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
        ) : productError ? (
          <p className="empty-results" role="alert">
            {content.shop.productLoadError}: {productError}
          </p>
        ) : favoriteProducts.length > 0 ? (
          <ul className="product-grid">
            {favoriteProducts.map((product) => productCard(product, true))}
          </ul>
        ) : (
          <div className="favorites-empty">
            <FiHeart aria-hidden="true" />
            <h2>{content.product.wishlistEmptyTitle}</h2>
            <p>{content.product.wishlistEmptyDescription}</p>
            <a className="btn btn-primary" href="/products" onClick={handleNavigation}>
              {content.catalog.title}
              <FiArrowRight aria-hidden="true" />
            </a>
          </div>
        )}
      </div>
    </section>
  )

  const detailInquiryUrl = selectedProduct ? productInquiryUrl(selectedProduct) : ''
  const productDetailPage = (
    <section className="section product-detail-page">
      <div className="container">
        {selectedProduct ? (
          <nav className="product-breadcrumb" aria-label={content.product.breadcrumbLabel}>
            <a href="/" onClick={handleNavigation}>{content.sections.home}</a>
            <FiChevronUp aria-hidden="true" className="breadcrumb-separator" />
            <a href="/products" onClick={handleNavigation}>{content.product.backToAll}</a>
            <FiChevronUp aria-hidden="true" className="breadcrumb-separator" />
            <span>{selectedProduct.product_type}</span>
            <FiChevronUp aria-hidden="true" className="breadcrumb-separator" />
            <span aria-current="page">{selectedProduct.name}</span>
          </nav>
        ) : (
          <a className="catalog-back-link" href="/products" onClick={handleNavigation}>
            <FiArrowLeft aria-hidden="true" />
            {content.product.backToAll}
          </a>
        )}
        {productsLoading ? (
          <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
        ) : productError ? (
          <p className="empty-results" role="alert">
            {content.shop.productLoadError}: {productError}
          </p>
        ) : selectedProduct ? (
          <>
            <article className="product-detail">
              <div className="product-gallery">
                <figure className="product-detail-image">
                  {activeImageUrl ? (
                    <img
                      className="product-detail-main-image"
                      key={activeImageUrl}
                      src={activeImageUrl}
                      alt={activeImageAlt}
                      decoding="async"
                      onError={() => markProductGalleryImageFailed(selectedProduct.id, activeImageUrl)}
                    />
                  ) : (
                    <div className="product-image-unavailable" role="status">
                      <FiImage aria-hidden="true" />
                      <span>{content.product.imageUnavailable}</span>
                    </div>
                  )}
                  {selectedProduct.base_price > selectedProduct.final_price && (
                    <span className="product-detail-badge">{content.product.specialPrice}</span>
                  )}
                  <figcaption className="product-image-caption">
                    {content.product.imageTypes[activeImageType]}
                  </figcaption>
                </figure>
                {detailGalleryUrls.length > 1 && (
                  <div className="product-gallery-thumbnails" aria-label={content.product.gallery}>
                    {detailGalleryUrls.map((imageUrl) => {
                      const galleryImage = selectedProductImages.find((image) => image.image_url === imageUrl)
                      const imageLabel = galleryImage?.alt_text || selectedProduct.name
                      const imageType = galleryImage?.image_type ?? 'product'
                      return (
                        <button
                          className={`product-gallery-thumbnail${activeImageUrl === imageUrl ? ' is-active' : ''}`}
                          type="button"
                          aria-label={`${content.product.imageTypes[imageType]}: ${imageLabel}`}
                          aria-pressed={activeImageUrl === imageUrl}
                          key={imageUrl}
                          onClick={() => setSelectedGalleryImage(imageUrl)}
                        >
                          <span className="product-gallery-thumbnail-image">
                            <img
                              src={imageUrl}
                              alt=""
                              loading="lazy"
                              onError={() => markProductGalleryImageFailed(selectedProduct.id, imageUrl)}
                            />
                          </span>
                          <span className="product-gallery-thumbnail-caption">
                            {content.product.imageTypes[imageType]}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
              <div className="product-detail-content">
                <div className="product-detail-badges">
                  <span className="product-category-badge">{selectedProduct.product_type}</span>
                </div>
                <h1 className="h1">{selectedProduct.name}</h1>
                {productReviews.length > 0 && (
                  <p className="product-rating-summary">
                    <span aria-label={`${averageRating.toFixed(1)} ${content.labels.outOfFive}`}>
                      {Array.from({ length: 5 }, (_, index) => (
                        <FiStar
                          key={index}
                          className={index < Math.round(averageRating) ? 'rating-star is-filled' : 'rating-star'}
                          aria-hidden="true"
                        />
                      ))}
                    </span>
                    <span>
                      {averageRating.toFixed(1)} · {productReviews.length} {content.labels.reviews}
                    </span>
                  </p>
                )}
                {sayaraOriginalActive && !experienceLoading && !experienceError && productReviews.length === 0 && (
                  <p className="product-rating-summary is-empty">
                    <span aria-hidden="true">
                      {Array.from({ length: 5 }, (_, index) => <FiStar className="rating-star" key={index} />)}
                    </span>
                    <span>{content.product.noReviews}</span>
                  </p>
                )}
                <div className="product-detail-price">
                  {selectedProduct.base_price > selectedProduct.final_price && (
                    <del>{formatPrice.format(selectedProduct.base_price)}</del>
                  )}
                  <strong>{sayaraOriginalActive && selectedProduct.final_price <= 0 ? chicCopy.soldOut : formatPrice.format(selectedProduct.final_price)}</strong>
                </div>
                {selectedProductDescription && (
                  <p className="product-detail-description">{selectedProductDescription}</p>
                )}
                {selectedProduct.is_test_data && (
                  <p className="product-preview-note">{content.product.previewNotice}</p>
                )}
                {selectedProduct.volume_label && (() => {
                  const variants = getProductVariants(selectedProduct)
                  if (variants.length > 1) {
                    const activeVariant = variants.includes(selectedVariant)
                      ? selectedVariant
                      : variants[0]
                    return (
                      <div className="product-variants" role="group" aria-label="Options">
                        {variants.map((variant) => (
                          <button
                            key={variant}
                            type="button"
                            className={`product-variant-chip${activeVariant === variant ? ' is-active' : ''}`}
                            onClick={() => setSelectedVariant(variant)}
                          >
                            {variant}
                          </button>
                        ))}
                      </div>
                    )
                  }
                  return <p className="product-volume">{selectedProduct.volume_label}</p>
                })()}
                {selectedProduct.key_benefit && (
                  <p className="product-key-benefit">{selectedProduct.key_benefit}</p>
                )}
                {selectedProduct.stock_count > 0 && selectedProduct.final_price > 0 ? (
                  <p className="product-stock"><span aria-hidden="true" />{content.product.inStock}</p>
                ) : (
                  <p className="product-stock is-unavailable">{content.product.outOfStock}</p>
                )}
                <div className="product-detail-actions">
                  <div className="quantity-stepper" role="group" aria-label={content.cart.quantity}>
                    <button
                      type="button"
                      aria-label={content.accessibility.decreaseQuantity}
                      disabled={detailQuantity <= 0}
                      onClick={() => changeQuantity(selectedProduct, -1)}
                    >
                      <FiMinus aria-hidden="true" />
                    </button>
                    <span aria-live="polite" key={detailQuantity}>{detailQuantity}</span>
                    <button
                      type="button"
                      aria-label={content.accessibility.increaseQuantity}
                      disabled={getAvailableQuantity(selectedProduct) <= 0}
                      onClick={(event) => addToCart(selectedProduct, 1, event.currentTarget)}
                    >
                      <FiPlus aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    className="btn btn-primary product-add-button"
                    type="button"
                    disabled={detailQuantity === 0 && getAvailableQuantity(selectedProduct) <= 0}
                    onClick={(event) => detailQuantity > 0
                      ? setCartOpen(true)
                      : addToCart(selectedProduct, 1, event.currentTarget)}
                  >
                    <FiShoppingBag aria-hidden="true" />
                    {detailQuantity > 0 ? content.cart.viewBag : getAddToCartLabel(selectedProduct)}
                  </button>
                </div>
                <div className="product-detail-secondary-actions">
                  <button
                    className={`product-detail-favorite${favorites.includes(selectedProduct.id) ? ' is-selected' : ''}`}
                    type="button"
                    aria-label={`${favorites.includes(selectedProduct.id) ? content.product.removeFromWishlist : content.product.addToWishlist}: ${selectedProduct.name}`}
                    aria-pressed={favorites.includes(selectedProduct.id)}
                    onClick={() => toggleFavorite(selectedProduct)}
                  >
                    <FiHeart aria-hidden="true" />
                    <span>
                      {favorites.includes(selectedProduct.id)
                        ? content.product.removeFromWishlist
                        : content.product.addToWishlist}
                    </span>
                  </button>
                  {detailInquiryUrl && (
                  <a
                    className="product-detail-whatsapp"
                    href={detailInquiryUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <FaWhatsapp aria-hidden="true" />
                    {content.product.askOnWhatsApp}
                    <FiArrowUpRight aria-hidden="true" />
                  </a>
                  )}
                </div>
                <p className="product-delivery-note">{content.checkout.deliveryAcrossKenya}</p>
              </div>
            </article>
            {selectedProduct.stock_count > 0 && selectedProduct.final_price > 0 && (
              <div className="mobile-product-buy-bar">
                <strong>{sayaraOriginalActive && selectedProduct.final_price <= 0 ? chicCopy.soldOut : formatPrice.format(selectedProduct.final_price)}</strong>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={detailQuantity === 0 && getAvailableQuantity(selectedProduct) <= 0}
                  onClick={(event) => detailQuantity > 0
                    ? setCartOpen(true)
                    : addToCart(selectedProduct, 1, event.currentTarget)}
                >
                  <FiShoppingBag aria-hidden="true" />
                  {detailQuantity > 0 ? content.cart.viewBag : getAddToCartLabel(selectedProduct)}
                </button>
              </div>
            )}
            {experienceLoading && !sayaraOriginalActive && <p className="empty-results" role="status">{content.product.loadingDetails}</p>}
            {experienceError && (
              <p className="empty-results" role="alert">
                {content.product.detailsLoadError}: {experienceError}
              </p>
            )}
            {hasProductDetails && (
              <section className="product-information">
                <p className="section-kicker">{content.product.details}</p>
                <h2 className="h2">
                  {content.product.aboutProduct.replace('{product}', selectedProduct.name)}
                </h2>
                {selectedProduct.skin_type && (
                  <details>
                    <summary>{content.product.skinType}<FiChevronDown aria-hidden="true" /></summary>
                    <p>{selectedProduct.skin_type}</p>
                  </details>
                )}
                {selectedProduct.ingredients && (
                  <details>
                    <summary>{content.product.ingredients}<FiChevronDown aria-hidden="true" /></summary>
                    <p>{selectedProduct.ingredients}</p>
                  </details>
                )}
                {selectedProduct.how_to_use && (
                  <details>
                    <summary>{content.product.howToUse}<FiChevronDown aria-hidden="true" /></summary>
                    <p>{selectedProduct.how_to_use}</p>
                  </details>
                )}
                {selectedProduct.warnings && (
                  <details>
                    <summary>{content.product.warnings}<FiChevronDown aria-hidden="true" /></summary>
                    <p>{selectedProduct.warnings}</p>
                  </details>
                )}
              </section>
            )}
            {ritualSteps.length > 0 && (
              <section className="product-ritual">
                <p className="section-kicker">{content.product.ritual}</p>
                <h2 className="h2">{content.product.ritualTitle}</h2>
                <p>{content.product.ritualDescription}</p>
                <ol className="ritual-steps">
                  {ritualSteps.map((step) => (
                    <li key={step.id}>
                      <span>{step.step_number.toString().padStart(2, '0')}</span>
                      <div><h3>{step.title}</h3><p>{step.instruction}</p></div>
                    </li>
                  ))}
                </ol>
              </section>
            )}
            {detailDiscoveryProducts.length > 0 && (
              <section className="related-products">
                {sayaraOriginalActive ? (
                  <h2 className="chic-pairs-title">{content.product.pairsWith}</h2>
                ) : (
                <div className="title-wrapper">
                  <div>
                    <h2 className="h2 section-title">{content.product.pairsWith}</h2>
                    <p className="product-pairing-description">{content.product.pairingDescription}</p>
                  </div>
                  <a href="/products" onClick={handleNavigation} className="btn-link">
                    <span>{content.labels.shopAll}</span>
                    <FiArrowRight aria-hidden="true" />
                  </a>
                </div>
                )}
                {sayaraOriginalActive ? (
                  <ul className="chic-pairs">
                    {detailDiscoveryProducts.map((product) => (
                      <li key={product.id}>{pairing(product)}</li>
                    ))}
                  </ul>
                ) : (
                <ul className="product-pairing-grid">
                  {detailDiscoveryProducts.map((product) => {
                    const imageUnavailable =
                      !product.image_url ||
                      (failedProductGalleryImages[product.id] ?? []).includes(product.image_url)

                    return (
                      <li key={product.id}>
                        <article className="product-pairing-card">
                          <a
                            className="product-pairing-image"
                            href={`/products/${product.id}`}
                            onClick={handleNavigation}
                            aria-label={`${content.product.viewDetails}: ${product.name}`}
                          >
                            {imageUnavailable ? (
                              <span className="product-pairing-placeholder" role="img" aria-label={content.product.imageUnavailable}>
                                <FiImage aria-hidden="true" />
                              </span>
                            ) : (
                              <img
                                src={product.image_url}
                                alt={product.name}
                                loading="lazy"
                                onError={() => markProductGalleryImageFailed(product.id, product.image_url)}
                              />
                            )}
                          </a>
                          <div className="product-pairing-content">
                            <p>{product.product_type}</p>
                            <a href={`/products/${product.id}`} onClick={handleNavigation}>
                              <h3>{product.name}</h3>
                            </a>
                            <div className="product-pairing-footer">
                              <strong>{formatPrice.format(product.final_price)}</strong>
                              <button
                                type="button"
                                aria-label={`${getAddToCartLabel(product)}: ${product.name}`}
                                disabled={getAvailableQuantity(product) <= 0}
                                onClick={(event) => addToCart(product, 1, event.currentTarget)}
                              >
                                <FiPlus aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        </article>
                      </li>
                    )
                  })}
                </ul>
                )}
              </section>
            )}
          </>
        ) : (
          <div className="product-not-found">
            <h1 className="h2">{content.product.notFound}</h1>
            <a className="btn btn-primary" href="/products" onClick={handleNavigation}>{content.product.backToAll}</a>
          </div>
        )}
      </div>
    </section>
  )

  const cartPage = (
    <section className="section full-cart-page">
      <div className="container">
        <a className="catalog-back-link" href="/products" onClick={handleNavigation}>
          <FiArrowLeft aria-hidden="true" />
          {content.product.backToAll}
        </a>
        <div className="full-cart-heading">
          <p className="section-kicker">{content.cart.subtitle}</p>
          <h1 className="h1">{content.cart.cartPageTitle}</h1>
        </div>
        {productsLoading || cartLoadedFor !== cartStorageKey ? (
          <p className="empty-results" role="status">{content.cart.loadingBag}</p>
        ) : productError ? (
          <p className="empty-results" role="alert">
            {content.shop.productLoadError}: {productError}
          </p>
        ) : cartItems.length === 0 ? (
          <div className="cart-empty full-cart-empty">
            <FiShoppingBag aria-hidden="true" />
            <p>{content.cart.empty}</p>
            <a className="btn btn-primary" href="/products" onClick={handleNavigation}>
              {content.cart.continueShopping}
            </a>
          </div>
        ) : (
          <div className="full-cart-layout">
            <div className="full-cart-lines">
              {cartItems.map((product) => (
                <article className="full-cart-line" key={product.id}>
                  <a href={`/products/${product.id}`} onClick={handleNavigation}>
                    <img src={product.image_url} alt={product.name} />
                  </a>
                  <div className="full-cart-line-info">
                    <a href={`/products/${product.id}`} onClick={handleNavigation}><h2>{product.name}</h2></a>
                    <p>{formatPrice.format(product.final_price)}</p>
                    <div className="quantity-stepper">
                      <button type="button" aria-label={content.accessibility.decreaseQuantity} onClick={() => changeQuantity(product, -1)}><FiMinus /></button>
                      <span>{cart[product.id]}</span>
                      <button type="button" aria-label={content.accessibility.increaseQuantity} disabled={cart[product.id] >= product.stock_count} onClick={() => changeQuantity(product, 1)}><FiPlus /></button>
                    </div>
                    <div className="full-cart-line-actions">
                      <button type="button" onClick={() => saveForLater(product)}>
                        <FiHeart aria-hidden="true" /> {content.cart.saveForLater}
                      </button>
                      <button type="button" onClick={() => changeQuantity(product, -cart[product.id])}>
                        <FiTrash2 aria-hidden="true" /> {content.cart.removeItem}
                      </button>
                    </div>
                  </div>
                  <strong>{formatPrice.format(product.final_price * cart[product.id])}</strong>
                </article>
              ))}
            </div>
            <aside className="full-cart-summary">
              {freeDeliveryProgressView}
              <div className="cart-subtotal">
                <span>{content.cart.subtotal}</span>
                <strong>{formatPrice.format(subtotal)}</strong>
              </div>
              <p className="cart-delivery-note"><FiPackage aria-hidden="true" />{content.cart.deliveryFeeConfirmed}</p>
            </aside>
          </div>
        )}
        {!productsLoading && !productError && cartItems.length > 0 && (
          <>
            <div className="cart-page-actions">
              <a className="btn btn-secondary" href="/products" onClick={handleNavigation}>
                {content.cart.continueShopping}
              </a>
              <a className="btn btn-primary" href="/checkout" onClick={handleNavigation}>
                {content.cart.goToCheckout}
                <FiArrowRight aria-hidden="true" />
              </a>
            </div>
            {cartRecommendationError && (
              <p className="empty-results" role="alert">
                {content.cart.recommendationsError}: {cartRecommendationError}
              </p>
            )}
            {cartRecommendations.length > 0 && (
              <section className="cart-complements">
                <p className="section-kicker">{content.product.pairsWith}</p>
                <h2 className="h2">{content.cart.completeYourRoutine}</h2>
                <ul className="product-grid">
                  {cartRecommendations.map((product) => productCard(product, true))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </section>
  )

  const getVariantLabel = (product: Product) =>
    getProductVariants(product).length > 1 && cartVariants[product.id] ? ` (${cartVariants[product.id]})` : ''

  const isKenyanPhone = (value: string) => normalizeKenyanPhone(value) !== ''
  const selectedPickup = checkoutDetails.deliveryMethod === 'pickup'
    ? pickupServices.find((service) => service.name === checkoutDetails.pickupProvider)
    : undefined
  const riderDelivery = Boolean(selectedPickup && !selectedPickup.needsStage)
  const countyTowns = selectedCounty ? townsByCounty[selectedCounty] ?? [] : []
  const payPhone = mpesaPhone || checkoutDetails.phone
  const recipientDetailsComplete =
    checkoutDetails.recipientType === 'self' ||
    Boolean(
      checkoutDetails.recipientName.trim() &&
        (checkoutDetails.recipientEmail.trim() ||
          isKenyanPhone(checkoutDetails.recipientPhone)),
    )
  const checkoutDetailsComplete =
    Boolean(
      checkoutDetails.fullName.trim() &&
        checkoutDetails.email.trim() &&
        isKenyanPhone(checkoutDetails.phone) &&
        recipientDetailsComplete,
    ) &&
    (checkoutDetails.deliveryMethod === 'delivery' || Boolean(selectedPickup)) &&
    (!selectedPickup?.needsStage || Boolean(checkoutDetails.deliveryWindow)) &&
    Boolean(selectedCounty && checkoutDetails.town.trim() && checkoutDetails.address.trim())

  const mapSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [checkoutDetails.town, checkoutDetails.county].filter(Boolean).join(', ') || 'Kenya',
  )}`
  const deliverySummary = [
    checkoutDetails.deliveryMethod === 'pickup' ? checkoutDetails.pickupProvider : '',
    checkoutDetails.address,
    checkoutDetails.town,
    selectedCounty,
    selectedPickup?.needsStage ? checkoutDetails.deliveryWindow : '',
  ].filter(Boolean).join(', ')
  const quoteReady = deliveryQuote?.key === deliveryQuoteKey
  const deliveryFee = quoteReady ? deliveryQuote.fee : 0
  const orderTotal = subtotal + deliveryFee
  const deliveryFeeLabel = !quoteReady || deliveryQuote.status === 'to_confirm'
    ? content.checkout.deliveryToConfirm
    : deliveryQuote.status === 'free'
      ? content.checkout.freeDelivery
      : formatPrice.format(deliveryFee)

  const handlePlaceOrder = async () => {
    if (!store || placingOrder || !checkoutDetailsComplete) return
    if (paymentMethod === 'mpesa' && !isKenyanPhone(payPhone)) {
      setCheckoutError(content.order.pay.errors.INVALID_PHONE)
      return
    }
    const items = cartItems.map((product) => ({
      product_id: product.id,
      quantity: cart[product.id],
      variant: getProductVariants(product).length > 1 ? cartVariants[product.id] ?? '' : '',
    }))
    const isGift = checkoutDetails.recipientType === 'gift'
    const phoneNumber = normalizeKenyanPhone(checkoutDetails.phone)
    const details = {
      full_name: checkoutDetails.fullName,
      email: checkoutDetails.email,
      phone: phoneNumber,
      payment_method: paymentMethod,
      delivery_method: checkoutDetails.deliveryMethod,
      pickup_provider: checkoutDetails.pickupProvider,
      country: checkoutDetails.country,
      delivery_window: selectedPickup?.needsStage ? checkoutDetails.deliveryWindow : '',
      delivery_contact: riderDelivery ? checkoutDetails.deliveryContact || `${checkoutDetails.phone} · ${checkoutDetails.email}` : '',
      county: selectedCounty,
      town: checkoutDetails.town,
      address: checkoutDetails.address,
      instructions: checkoutDetails.instructions,
      recipient_name: isGift ? checkoutDetails.recipientName : '',
      recipient_email: isGift ? checkoutDetails.recipientEmail : '',
      recipient_phone: isGift ? checkoutDetails.recipientPhone : '',
      recipient_note: isGift ? checkoutDetails.recipientNote : '',
    }
    // Retrying the same order reuses its token, so the server never creates it twice.
    const attemptKey = JSON.stringify([items, details])
    if (checkoutAttempt.current.key !== attemptKey) {
      checkoutAttempt.current = { key: attemptKey, token: window.crypto.randomUUID() }
    }

    setPlacingOrder(true)
    setCheckoutError('')
    try {
      const placed = await placeStoreOrder({
        storeId: store.id,
        checkoutToken: checkoutAttempt.current.token,
        items,
        details,
        expectedTotal: orderTotal,
      })
      saveLastOrder(storeSlug, { orderNumber: placed.order_number, phone: phoneNumber })
      checkoutAttempt.current = { key: '', token: '' }
      if (paymentMethod !== 'cash_on_delivery') requestAutoPay(placed.order_number, paymentMethod === 'mpesa' ? normalizeKenyanPhone(payPhone) : '')
      setCart({})
      navigate('/order-received')
      setCatalogReloadTick((tick) => tick + 1)
    } catch (error) {
      console.error('Could not place the order.', error)
      const message = getErrorMessage(error)
      const errors = content.checkout.orderErrors
      const code = (['OUT_OF_STOCK', 'PRICE_CHANGED', 'PRODUCT_UNAVAILABLE', 'TOO_MANY_ORDERS', 'INVALID_EMAIL'] as const)
        .find((candidate) => message.includes(candidate)) ?? 'other'
      setCheckoutError(errors[code].replace('{product}', message.split('OUT_OF_STOCK: ')[1] ?? ''))
      if (['OUT_OF_STOCK', 'PRICE_CHANGED', 'PRODUCT_UNAVAILABLE'].includes(code)) {
        setCatalogReloadTick((tick) => tick + 1)
      }
    } finally {
      setPlacingOrder(false)
    }
  }

  const editCheckout = (changes: Partial<CheckoutDetails>) => {
    setCheckoutError('')
    setCheckoutDetails((details) => ({ ...details, ...changes }))
  }
  const checkoutField = (
    name: Exclude<keyof CheckoutDetails, 'recipientType' | 'deliveryMethod' | 'pickupProvider'>,
    label: string,
    Icon: IconType,
    options: InputHTMLAttributes<HTMLInputElement> & { multiline?: boolean } = {},
  ) => {
    const { multiline, ...inputProps } = options
    return (
      <label>
        {label}
        <span className={`checkout-input${multiline ? ' is-multiline' : ''}`}>
          <Icon aria-hidden="true" />
          {multiline ? (
            <textarea
              rows={2}
              value={checkoutDetails[name]}
              onChange={(event) => editCheckout({ [name]: event.target.value })}
            />
          ) : (
            <input
              {...inputProps}
              value={checkoutDetails[name]}
              onChange={(event) => editCheckout({ [name]: event.target.value })}
            />
          )}
        </span>
      </label>
    )
  }
  const contactComplete =
    Boolean(checkoutDetails.fullName.trim() && checkoutDetails.email.trim()) &&
    isKenyanPhone(checkoutDetails.phone) &&
    recipientDetailsComplete
  const checkoutSteps = (
    <ol className="checkout-progress" aria-label={content.checkout.title}>
      {([
        [content.checkout.information, PiUserLight, contactComplete],
        [content.checkout.deliveryFee, PiTruckLight, checkoutDetailsComplete],
        [content.checkout.payment, PiWalletLight, false],
      ] as const).map(([label, Icon, complete], index) => {
        const current = route.page === 'payment' ? index === 2 : !complete && (index === 0 || (index === 1 && contactComplete))
        return (
          <li
            className={complete ? 'is-complete' : current ? 'is-current' : ''}
            aria-current={current ? 'step' : undefined}
            key={label}
          >
            <span aria-hidden="true">{complete ? <PiCheckBold /> : <Icon />}</span>
            {label}
          </li>
        )
      })}
    </ol>
  )
  const checkoutSummaryItems = cartItems.map((product) => (
    <div className="checkout-summary-line" key={product.id}>
      {sayaraOriginalActive && <img src={product.image_url} alt="" />}
      <span>{product.name}{getVariantLabel(product)} × {cart[product.id]}</span>
      <strong>{formatPrice.format(product.final_price * cart[product.id])}</strong>
    </div>
  ))

  const checkoutPage = (
    <section className="section checkout-page">
      <div className="container">
        <a className="catalog-back-link" href="/cart" onClick={handleNavigation}>
          <FiArrowLeft aria-hidden="true" />
          {content.cart.cartPageTitle}
        </a>
        <div className="checkout-heading">
          <h1 className="h1">{content.checkout.title}</h1>
          <p>
            {content.checkout.subtitle}
            {account.sessionReady && !account.signedIn && (
              <> {accountCopy.checkoutPrompt} <a className="account-inline-link" href="/login?next=/checkout" onClick={handleNavigation}>{accountCopy.login}</a>. {accountCopy.checkoutPromptText}</>
            )}
          </p>
        </div>
        {cartItems.length > 0 && checkoutSteps}
        {cartItems.length === 0 ? (
          <div className="cart-empty full-cart-empty">
            <FiShoppingBag aria-hidden="true" />
            <p>{content.cart.empty}</p>
            <a className="btn btn-primary" href="/products" onClick={handleNavigation}>
              {content.cart.continueShopping}
            </a>
          </div>
        ) : (
          <div className="checkout-layout">
            <form
              className="checkout-form"
              onSubmit={(event) => {
                event.preventDefault()
                setCheckoutError('')
                if (!isKenyanPhone(checkoutDetails.phone)) {
                  setCheckoutError(content.checkout.invalidPhone)
                  return
                }
                if (checkoutDetails.recipientType === 'gift') {
                  const recipientPhoneDigits = checkoutDetails.recipientPhone.replace(/\D/g, '')
                  if (
                    recipientPhoneDigits.length > 3 &&
                    !isKenyanPhone(checkoutDetails.recipientPhone)
                  ) {
                    setCheckoutError(content.checkout.invalidPhone)
                    return
                  }
                  if (
                    !checkoutDetails.recipientName.trim() ||
                    (!checkoutDetails.recipientEmail.trim() && recipientPhoneDigits.length <= 3)
                  ) {
                    setCheckoutError(content.checkout.giftRecipientRequired)
                    return
                  }
                }
                if (checkoutDetails.deliveryMethod === 'pickup') {
                  if (!selectedPickup) {
                    setCheckoutError(content.checkout.choosePickupProvider)
                    return
                  }
                  if (selectedPickup.needsStage && !checkoutDetails.deliveryWindow) {
                    setCheckoutError(content.checkout.chooseDeliveryTime)
                    return
                  }
                }
                if (!selectedCounty) {
                  setCheckoutError(content.checkout.invalidCounty)
                  return
                }
                navigate('/payment')
              }}
            >
              <section className="checkout-section">
                <h2><PiUserLight aria-hidden="true" />{content.checkout.information}</h2>
                {checkoutField('fullName', content.checkout.fullName, PiUserLight, { autoComplete: 'name', required: true })}
                <div className="checkout-field-row">
                  {checkoutField('email', content.checkout.email, PiEnvelopeSimpleLight, {
                    type: 'email', autoComplete: 'email', required: true,
                  })}
                  {checkoutField('phone', content.checkout.phone, PiPhoneLight, {
                    type: 'tel', autoComplete: 'tel', required: true, placeholder: '0712 345 678',
                  })}
                </div>
              </section>

              <section className="checkout-section">
                <h2><PiGiftLight aria-hidden="true" />{content.checkout.recipientTitle}</h2>
                <div className="recipient-options" role="group" aria-label={content.checkout.recipientTitle}>
                  {([
                    ['self', content.checkout.forMe, PiFlowerTulipLight],
                    ['gift', content.checkout.sendAsGift, PiGiftLight],
                  ] as const).map(([recipientType, label, Icon]) => (
                    <button
                      className={`recipient-option${checkoutDetails.recipientType === recipientType ? ' is-selected' : ''}`}
                      type="button"
                      aria-pressed={checkoutDetails.recipientType === recipientType}
                      key={recipientType}
                      onClick={() => editCheckout({ recipientType })}
                    >
                      <Icon className="checkout-option-icon" aria-hidden="true" />
                      {label}
                    </button>
                  ))}
                </div>
                {checkoutDetails.recipientType === 'gift' && (
                  <div className="gift-recipient-fields">
                    {checkoutField('recipientName', content.checkout.receiverName, PiFlowerTulipLight, { required: true })}
                    <div className="checkout-field-row">
                      {checkoutField('recipientPhone', content.checkout.receiverPhone, PiPhoneLight, {
                        type: 'tel', placeholder: '0712 345 678',
                      })}
                      {checkoutField('recipientEmail', content.checkout.receiverEmail, PiEnvelopeSimpleLight, { type: 'email' })}
                    </div>
                    {checkoutField('recipientNote', content.checkout.giftNote, PiNotePencilLight, { multiline: true })}
                    <div className="gift-note-presets" aria-label={content.checkout.giftNote}>
                      {content.checkout.giftNotes.map((note) => (
                        <button type="button" key={note} onClick={() => editCheckout({ recipientNote: note })}>
                          {note}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="checkout-section checkout-delivery">
                <h2>
                  <PiTruckLight aria-hidden="true" />
                  {checkoutDetails.recipientType === 'gift'
                    ? content.checkout.deliveryForRecipient
                    : content.checkout.delivery}
                </h2>
                <label className="country-field">
                  {content.checkout.country}
                  <span className="checkout-input">
                    <PiGlobeHemisphereEastLight aria-hidden="true" />
                    <select
                      value={checkoutDetails.country}
                      autoComplete="country-name"
                      onChange={(event) => editCheckout({ country: event.target.value })}
                    >
                      {deliveryCountries.map((country) => (
                        <option value={country} key={country} disabled={country !== 'Kenya'}>
                          {country === 'Kenya' ? country : `${country} · ${content.checkout.comingSoon}`}
                        </option>
                      ))}
                    </select>
                  </span>
                </label>
                <div className="delivery-methods">
                  {(pickupServices.length > 0 ? ['delivery', 'pickup'] as const : ['delivery'] as const).map((method) => (
                    <label
                      className={`delivery-method${checkoutDetails.deliveryMethod === method ? ' is-selected' : ''}`}
                      key={method}
                    >
                      <input
                        type="radio"
                        name="delivery-method"
                        value={method}
                        checked={checkoutDetails.deliveryMethod === method}
                        onChange={() => editCheckout({ deliveryMethod: method })}
                      />
                      {method === 'delivery'
                        ? <PiHouseLineLight className="checkout-option-icon" aria-hidden="true" />
                        : <PiStorefrontLight className="checkout-option-icon" aria-hidden="true" />}
                      <span>
                        <strong>
                          {method === 'delivery' ? content.checkout.homeDelivery : content.checkout.pickup}
                        </strong>
                        <small>
                          {method === 'delivery'
                            ? content.checkout.homeDeliveryDescription
                            : content.checkout.pickupDescription}
                        </small>
                      </span>
                    </label>
                  ))}
                </div>
                {checkoutDetails.deliveryMethod === 'pickup' && (
                  <div className="pickup-provider-list">
                    {pickupServices.map((provider) => (
                      <button
                        className={`pickup-provider${checkoutDetails.pickupProvider === provider.name ? ' is-selected' : ''}`}
                        type="button"
                        aria-pressed={checkoutDetails.pickupProvider === provider.name}
                        key={provider.name}
                        onClick={() => editCheckout({ pickupProvider: provider.name })}
                      >
                        {provider.name}
                      </button>
                    ))}
                  </div>
                )}
                <div className="checkout-field-row">
                  <SearchSelect
                    label={content.checkout.county}
                    value={checkoutDetails.county}
                    options={kenyaCounties}
                    icon={PiMapTrifoldLight}
                    placeholder={content.checkout.countyPlaceholder}
                    noMatch={content.checkout.noMatch}
                    autoComplete="address-level1"
                    required
                    onChange={(county) => editCheckout(
                      // A town typed first stays if it is in the county just chosen.
                      !checkoutDetails.town || !kenyaCounties.includes(county) || isTownIn(county, checkoutDetails.town)
                        ? { county }
                        : { county, town: '' },
                    )}
                  />
                  <SearchSelect
                    label={content.checkout.town}
                    value={checkoutDetails.town}
                    options={countyTowns}
                    icon={PiMapPinLight}
                    placeholder={selectedCounty ? content.checkout.townPlaceholder : content.checkout.chooseCountyFirst}
                    disabled={!selectedCounty}
                    allowAny
                    autoComplete="address-level2"
                    required
                    onChange={(town) => editCheckout({ town })}
                  />
                </div>
                {selectedPickup?.needsStage ? (
                  <>
                    {checkoutField('address', content.checkout.stageName, PiStorefrontLight, {
                      required: true, placeholder: content.checkout.stagePlaceholder,
                    })}
                    <fieldset className="delivery-windows">
                      <legend><PiClockLight aria-hidden="true" />{content.checkout.deliveryTime}</legend>
                      <div>
                        {content.checkout.deliveryWindows.map((window) => (
                          <button
                            type="button"
                            key={window}
                            className={checkoutDetails.deliveryWindow === window ? 'is-selected' : undefined}
                            aria-pressed={checkoutDetails.deliveryWindow === window}
                            onClick={() => editCheckout({ deliveryWindow: window })}
                          >
                            {window}
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  </>
                ) : (
                  checkoutField('address', content.checkout.address, PiBuildingsLight, {
                    required: true, autoComplete: 'street-address',
                  })
                )}
                {riderDelivery && checkoutField('deliveryContact', content.checkout.riderContact, PiPhoneLight, {
                  placeholder: `${checkoutDetails.phone} · ${checkoutDetails.email}`,
                })}
                <a className="checkout-map-link" href={mapSearchUrl} target="_blank" rel="noreferrer">
                  <FiMapPin aria-hidden="true" />
                  {content.checkout.chooseOnMap}
                </a>
                {checkoutField('instructions', content.checkout.instructions, PiNotePencilLight, { multiline: true })}
              </section>
              {checkoutError && <p className="checkout-inline-error" role="alert">{checkoutError}</p>}
              <button className="btn btn-primary checkout-submit" type="submit">
                {content.checkout.continueToPayment}
                <FiArrowRight aria-hidden="true" />
              </button>
            </form>

            <aside className="checkout-summary">
              <p className="section-kicker">{content.checkout.orderSummary}</p>
              {checkoutSummaryItems}
              {checkoutDetails.recipientType === 'gift' && (
                <div className="checkout-summary-line">
                  <span>{content.checkout.receiverName}</span>
                  <strong>{checkoutDetails.recipientName || '—'}</strong>
                </div>
              )}
              <div className="checkout-summary-line">
                <span>{content.cart.subtotal}</span>
                <strong>{formatPrice.format(subtotal)}</strong>
              </div>
              <div className="checkout-summary-line">
                <span>{content.checkout.deliveryFee}</span>
                <span>{deliveryFeeLabel}</span>
              </div>
              <div className="checkout-summary-total">
                <span>{content.checkout.total}</span>
                <strong>{formatPrice.format(orderTotal)}</strong>
              </div>
            </aside>
          </div>
        )}
      </div>
    </section>
  )

  const paymentPage = (
    <section className="section checkout-page payment-page">
      <div className="container">
        <a className="catalog-back-link" href="/checkout" onClick={handleNavigation}>
          <FiArrowLeft aria-hidden="true" />
          {content.checkout.backToDetails}
        </a>
        <div className="checkout-heading">
          <h1 className="h1">{content.checkout.paymentTitle}</h1>
          <p>{content.checkout.paymentSubtitle}</p>
        </div>
        {cartItems.length > 0 && checkoutSteps}
        {cartItems.length === 0 ? (
          <div className="cart-empty full-cart-empty">
            <FiShoppingBag aria-hidden="true" />
            <p>{content.cart.empty}</p>
            <a className="btn btn-primary" href="/cart" onClick={handleNavigation}>
              {content.cart.cartPageTitle}
            </a>
          </div>
        ) : !checkoutDetailsComplete ? (
          <div className="checkout-required-details">
            <p>{content.checkout.completeDetailsFirst}</p>
            <a className="btn btn-primary" href="/checkout" onClick={handleNavigation}>
              {content.checkout.backToDetails}
            </a>
          </div>
        ) : (
          <div className="checkout-layout">
            <div className="payment-method-list">
              <div className="payment-choices" role="radiogroup" aria-label={content.checkout.paymentTitle}>
                {([
                  ['mpesa', content.checkout.mpesa, PiDeviceMobileLight],
                  ['card', content.checkout.card, PiCreditCardLight],
                  ['cash_on_delivery', content.checkout.cashOnDelivery, PiHandCoinsLight],
                ] as const).map(([method, label, Icon]) => (
                  <label
                    className={`payment-method${paymentMethod === method ? ' is-selected' : ''}`}
                    key={method}
                  >
                    <input
                      type="radio"
                      name="payment-method"
                      value={method}
                      checked={paymentMethod === method}
                      onChange={() => {
                        setCheckoutError('')
                        setPaymentMethod(method)
                      }}
                    />
                    <Icon className="payment-method-icon" aria-hidden="true" />
                    <strong>{label}</strong>
                  </label>
                ))}
              </div>
              <section className="checkout-section payment-detail" key={paymentMethod}>
                {paymentMethod === 'mpesa' ? (
                  <>
                    <p>{content.checkout.mpesaDescription}</p>
                    <label>
                      {content.checkout.mpesaPhone}
                      <span className="checkout-input">
                        <PiPhoneLight aria-hidden="true" />
                        <input
                          type="tel"
                          autoComplete="tel"
                          inputMode="tel"
                          value={payPhone}
                          placeholder="0712 345 678"
                          onChange={(event) => {
                            setCheckoutError('')
                            setMpesaPhone(event.target.value)
                          }}
                        />
                      </span>
                    </label>
                    <small>{content.checkout.mpesaPhoneCheck}</small>
                  </>
                ) : paymentMethod === 'card' ? (
                  <p>{content.checkout.cardDescription}</p>
                ) : (
                  <p>{content.checkout.cashOnDeliveryNote.replace('{total}', formatPrice.format(orderTotal))}</p>
                )}
              </section>
              {whatsappPhone && cartItems.length > 0 && (
                <a
                  className="payment-whatsapp"
                  href={`${shop.integrations.whatsappBaseUrl}${whatsappPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                    [
                      `Hello ${brandName}, I'd like to confirm my order:`,
                      ...cartItems.map(
                        (item) => `- ${item.name}${getVariantLabel(item)} × ${cart[item.id]} (${formatPrice.format(item.final_price * cart[item.id])})`,
                      ),
                      `Total: ${formatPrice.format(orderTotal)}`,
                      `Name: ${checkoutDetails.fullName}`,
                      `Phone: ${checkoutDetails.phone}`,
                      `Delivery: ${deliverySummary}`,
                      `Preferred payment: ${paymentMethod}`,
                    ].join('\n'),
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <FaWhatsapp aria-hidden="true" />
                  {content.cart.checkoutOnWhatsApp}
                </a>
              )}
            </div>
            <aside className="checkout-summary">
              <p className="section-kicker">{content.checkout.receiptPreview}</p>
              {checkoutSummaryItems}
              <p className="section-kicker checkout-receipt-details">{content.checkout.information}</p>
              <p className="checkout-customer-name">{checkoutDetails.fullName}</p>
              <p>{checkoutDetails.email} · {checkoutDetails.phone}</p>
              {checkoutDetails.recipientType === 'gift' && (
                <>
                  <p>{content.checkout.sendAsGift}: {checkoutDetails.recipientName}</p>
                  <p>
                    {[checkoutDetails.recipientEmail, checkoutDetails.recipientPhone]
                      .filter((value, index) =>
                        index === 0
                          ? Boolean(value.trim())
                          : value.replace(/\D/g, '').length > 3,
                      )
                      .join(' · ')}
                  </p>
                  {checkoutDetails.recipientNote && <p>{checkoutDetails.recipientNote}</p>}
                </>
              )}
              <p>
                {checkoutDetails.deliveryMethod === 'delivery'
                  ? content.checkout.homeDelivery
                  : content.checkout.pickup}
              </p>
              <p>
                {deliverySummary}
              </p>
              {checkoutDetails.instructions && <p>{checkoutDetails.instructions}</p>}
              <div className="checkout-summary-line">
                <span>{content.checkout.deliveryFee}</span>
                <span>{deliveryFeeLabel}</span>
              </div>
              <div className="checkout-summary-total">
                <span>{content.checkout.total}</span>
                <strong>{formatPrice.format(orderTotal)}</strong>
              </div>
              {checkoutError && <p className="checkout-inline-error" role="alert">{checkoutError}</p>}
              <button
                className="btn btn-primary checkout-submit"
                type="button"
                disabled={placingOrder || productsLoading || catalogLoadedTick !== catalogReloadTick || !quoteReady}
                onClick={() => void handlePlaceOrder()}
              >
                {placingOrder
                  ? content.checkout.placingOrder
                  : paymentMethod === 'mpesa'
                    ? content.checkout.placeAndPrompt
                    : paymentMethod === 'card'
                      ? content.checkout.placeAndCard
                      : content.checkout.placeOrder}
              </button>
            </aside>
          </div>
        )}
      </div>
    </section>
  )

  const chicStorefrontActive = sayaraOriginalActive && route.page !== 'admin'
  const isStaff = account.data?.role === 'admin'
  const accountHref = isStaff ? '/admin' : account.signedIn ? '/profile' : '/login'
  const accountLabel = isStaff ? accountCopy.staffArea : account.signedIn ? accountCopy.myProfile : accountCopy.login
  const chicSettings = (
    <div className="chic-settings">
      <div role="group" aria-label={content.settings.language}>
        {shop.settings.languages.map((language) => (
          <button
            type="button"
            key={language.code}
            aria-pressed={locale === language.code}
            onClick={() => setLocale(parseLocale(language.code))}
          >
            {language.label}
          </button>
        ))}
      </div>
    </div>
  )

  return (
    <div
      id="top"
      className={route.page === 'admin' ? 'admin-app-root' : 'storefront-app-root'}
      data-theme={route.page === 'admin' ? undefined : paletteName}
    >
      {chicStorefrontActive && (
        <div className="original-announcement" role="status">
          {store?.announcement_text || content.announcement}
        </div>
      )}
      {route.page === 'home' && themeOneActive && (
        <div className="theme1-announcement" role="status">{content.theme1.announcement}</div>
      )}
      {chicStorefrontActive ? (
        <ChicHeader
          brandName={brandName}
          copy={chicCopy}
          labels={{
            openMenu: content.accessibility.openMenu,
            closeMenu: content.accessibility.closeMenu,
            search: content.accessibility.search,
            searchPlaceholder: content.header.searchPlaceholder,
            openCart: content.accessibility.openCart,
          }}
          itemCount={itemCount}
          favoriteCount={favorites.length}
          bagBounces={cartFlight !== null}
          activeCategory={route.page === 'catalog' ? selectedCategory : ''}
          search={search}
          onSearch={setSearch}
          onSubmitSearch={() => navigate('/products')}
          searchResults={normalizedSearch ? products.filter(matchesSearch) : []}
          format={formatPrice}
          onNavigate={handleNavigation}
          onOpenBag={() => setCartOpen(true)}
          account={{
            href: accountHref,
            label: accountLabel,
            menuLabel: account.signedIn ? accountLabel : accountCopy.menuLogin,
            initial: profile?.full_name.slice(0, 1).toUpperCase() ?? '',
          }}
          settings={chicSettings}
        />
      ) : (
      <>
      <header className="header">
        <div className="header-top" data-header>
          <div className="container">
            <button
              className="nav-open-btn"
              type="button"
              aria-label={menuOpen ? content.accessibility.closeMenu : content.accessibility.openMenu}
              aria-expanded={menuOpen}
              onClick={() => {
                if (!menuOpen) setSidebarSetting(null)
                setMenuOpen(!menuOpen)
              }}
            >
              {menuOpen ? <FiX /> : <FiMenu />}
            </button>
            <a href="/" onClick={handleNavigation} className="logo header-logo" aria-label={brandName}>
              <span className="header-brand-lockup">
                <span className="header-wordmark" style={{ fontFamily: logoMainFont }}>{logoText}</span>
                <span className="header-subword" style={{ fontFamily: logoSubtextFont }}>{logoSubtext}</span>
              </span>
            </a>
            <div className="header-actions">
              {route.page !== 'admin' && renderThemeSwitcher('header-theme-switcher')}
              <button
                className="header-action-btn search-toggle"
                type="button"
                aria-label={content.accessibility.search}
                aria-expanded={searchOpen}
                onClick={() => setSearchOpen((open) => !open)}
              >
                <FiSearch aria-hidden="true" />
              </button>
              <a
                className="header-action-btn wishlist-trigger"
                href="/favorites"
                onClick={handleNavigation}
                aria-label={`${content.accessibility.favorites} (${favorites.length})`}
              >
                <FiHeart aria-hidden="true" />
                {favorites.length > 0 && <span className="btn-badge">{favorites.length}</span>}
              </a>
              <button
                className="header-action-btn"
                type="button"
                aria-label={account.signedIn ? accountLabel : accountCopy.menuLogin}
                onClick={() => navigate(accountHref)}
              >
                <FiUser aria-hidden="true" />
              </button>
              <button
                className={`header-action-btn cart-trigger${cartFlight ? ' is-pulsing' : ''}`}
                type="button"
                aria-label={`${content.accessibility.openCart} (${itemCount})`}
                onClick={() => setCartOpen(true)}
              >
                <FiShoppingBag aria-hidden="true" />
                <span className="btn-badge">{itemCount}</span>
              </button>
            </div>
            {searchOpen && (
              <form
                className="header-search-panel"
                onSubmit={(event) => {
                  event.preventDefault()
                  setSearchOpen(false)
                  if (route.page !== 'catalog') navigate('/products')
                }}
              >
                <input
                  type="search"
                  name="search"
                  placeholder={content.header.searchPlaceholder}
                  className="search-field"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  aria-label={content.header.searchPlaceholder}
                  autoFocus
                />
                <button className="search-submit" type="submit" aria-label={content.accessibility.search}>
                  <FiSearch aria-hidden="true" />
                </button>
              </form>
            )}
            <nav className="navbar">
              <ul className="navbar-list">
                {navigationItems.map((item) => (
                  <li key={item.label}>
                    <a href={item.href} onClick={handleNavigation} className="navbar-link has-after">{item.label}</a>
                  </li>
                ))}
              </ul>
            </nav>
          </div>
        </div>
      </header>

      <div className={`sidebar${menuOpen ? ' is-open' : ''}`}>
        <div className={`mobile-navbar${menuOpen ? ' active' : ''}`}>
          <div className="wrapper">
            <a href="/" onClick={(event) => { handleNavigation(event); setMenuOpen(false) }} className="logo" aria-label={brandName}>
              <BrandLockup
                brandName={brandName}
                logoImage={logoImage}
                logoText={logoText}
                logoSubtext={logoSubtext}
                logoMainFont={logoMainFont}
                logoSubtextFont={logoSubtextFont}
              />
            </a>
            <button
              className="nav-close-btn"
              type="button"
              aria-label={content.accessibility.closeMenu}
              onClick={() => setMenuOpen(false)}
            >
              <FiX aria-hidden="true" />
            </button>
          </div>
          <ul className="navbar-list">
            {navigationItems.map((item) => (
              <li key={item.label}>
                <a
                  href={item.href}
                  className="navbar-link"
                  onClick={(event) => {
                    handleNavigation(event)
                    setMenuOpen(false)
                  }}
                >
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
          {route.page !== 'admin' && renderThemeSwitcher('mobile-theme-switcher')}
          {!sidebarSetting ? (
            <>
              <div className="mobile-language-picker">
                <label htmlFor="language-picker">{content.settings.language}</label>
                <select
                  id="language-picker"
                  value={locale}
                  onChange={(event) => setLocale(parseLocale(event.target.value))}
                >
                  {shop.settings.languages.map((language) => (
                    <option value={language.code} key={language.code}>{language.label}</option>
                  ))}
                </select>
              </div>
              <div className="mobile-settings-list">
                <button type="button" onClick={() => setSidebarSetting('currency')}>
                  <span>{content.settings.currencyTitle}</span>
                  <span className="mobile-settings-value">{store?.currency_code || shop.currency.code}</span>
                </button>
              </div>
            </>
          ) : (
            <section className="mobile-sidebar-setting" aria-labelledby="mobile-setting-title">
              <button
                className="mobile-settings-back"
                type="button"
                onClick={() => setSidebarSetting(null)}
              >
                <FiArrowLeft aria-hidden="true" />
                {content.settings.back}
              </button>
              <h2 id="mobile-setting-title">{content.settings.currencyTitle}</h2>
              <div className="mobile-currency-setting">
                <p>{content.settings.currencyDescription}</p>
                <strong>{store?.currency_code || shop.currency.code}</strong>
                <span>{formatPrice.format(0)}</span>
              </div>
            </section>
          )}
        </div>
        <button
          type="button"
          className="overlay"
          aria-label={content.accessibility.closeMenu}
          onClick={() => {
            setMenuOpen(false)
            setSidebarSetting(null)
          }}
        />
      </div>
      </>
      )}

      <main>
        {route.page === 'home' && sayaraOriginalActive ? (
          <ChicHome
            copy={chicCopy}
            labels={{
              home: content.sections.home,
              collections: content.sections.collections,
              shop: content.sections.shop,
              loading: content.shop.loadingProducts,
            }}
            products={featuredProducts.map((product) => productCard(product))}
            loading={productsLoading}
            error={productError && `${content.shop.productLoadError}: ${productError}`}
            emptyLabel={content.shop.noFeaturedProducts}
            onNavigate={handleNavigation}
          />
        ) : route.page === 'home' ? <article>
            {!themeOneActive && store?.announcement_text && (
              <div className="store-announcement" role="status">
                {store.announcement_text}
              </div>
            )}
          <section className="section hero" id="home" aria-label={content.sections.home} data-section>
            <div className="container">
              {themeOneActive ? (
                <article className="theme1-hero">
                    <div className="theme1-hero-copy">
                      <p className="hero-subtitle">{content.theme1.eyebrow}</p>
                      <h1 className="hero-title">{content.theme1.headline}</h1>
                      <p className="hero-text">{content.theme1.description}</p>
                      <a href="#shop" className="theme1-pill-link">
                        {content.theme1.buttonLabel}<FiArrowRight aria-hidden="true" />
                      </a>
                    </div>
                    <img
                      className="theme1-hero-image"
                      src={content.theme1.heroImage}
                      alt=""
                      loading="eager"
                      fetchPriority="high"
                      decoding="async"
                    />
                    <a
                      className="theme1-hero-spotlight"
                      href={content.theme1.spotlight.href}
                      onClick={handleNavigation}
                    >
                      <img src={content.theme1.spotlight.image} alt="" loading="lazy" />
                      <span className="theme1-spotlight-info">
                        <strong>{content.theme1.spotlight.title}</strong>
                        <span>{content.theme1.spotlight.description}</span>
                      </span>
                      <span className="theme1-circle-arrow" aria-hidden="true"><FiArrowRight /></span>
                    </a>
                </article>
              ) : (
                <ul className="has-scrollbar">
                  {content.hero.slides.map((slide, slideIndex) => (
                    <li className="scrollbar-item" key={slide.title}>
                      <div
                        className="hero-card has-bg-image"
                        style={{
                          backgroundImage: `url("${slide.image}")`,
                        } as CSSProperties}
                      >
                        <div className="card-content">
                          <p className="hero-subtitle">
                            {slideIndex === 0 && <FiHeart aria-hidden="true" />}
                            {slide.subtitle}
                          </p>
                          <h1 className="h1 hero-title">
                            {slide.title}<br />{slide.highlight}
                          </h1>
                          <p className="hero-text">{slide.description}</p>
                          <a href="#shop" className="btn btn-primary">{content.hero.buttonLabel}</a>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>

          <section className="section collection" id="collection" aria-label={content.sections.collections} data-section>
            <div className="container">
              <ul className="collection-list">
                {(themeOneActive ? content.theme1.collections : content.collections).map((collection) => (
                  <li key={collection.title}>
                    {themeOneActive ? (
                      <a
                        href={collection.href}
                        onClick={handleNavigation}
                        className="theme1-category-card"
                      >
                        <img src={collection.image} alt="" loading="lazy" />
                        <span className="theme1-category-overlay" aria-hidden="true" />
                        <span className="theme1-category-copy">
                          <span>{collection.eyebrow}</span>
                          <strong>{collection.title}</strong>
                          <span className="theme1-category-cta">
                            {collection.linkLabel}<FiArrowRight aria-hidden="true" />
                          </span>
                        </span>
                      </a>
                    ) : (
                      <article className="collection-card has-before hover:shine">
                        <p className="card-text">{collection.eyebrow}</p>
                        <h2 className="h2 card-title">{collection.title}</h2>
                        <a href={collection.href} className="btn-link">
                          <span className="span">{collection.linkLabel}</span>
                          <FiArrowRight aria-hidden="true" />
                        </a>
                        <div
                          className="has-bg-image"
                          style={{ backgroundImage: `url("${collection.image}")` } as CSSProperties}
                        />
                      </article>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="section shop" id="shop" aria-label={content.sections.shop} data-section>
            <div className="container">
              <div className="title-wrapper">
                <div>
                  <p className="section-kicker">{content.shop.bestSellersKicker}</p>
                  <h2 className="h2 section-title">{content.shop.bestSellersTitle}</h2>
                </div>
                <div className="theme1-shop-tools">
                  {featuredCarouselActive && featuredPageCount > 1 && (
                    <div className="theme1-carousel-arrows">
                      <button
                        type="button"
                        aria-label={content.theme1.previousProducts}
                        disabled={activeFeaturedIndex === 0}
                        onClick={() => scrollFeaturedProducts(-1)}
                      >
                        <FiArrowLeft aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={content.theme1.nextProducts}
                        disabled={activeFeaturedIndex >= featuredPageCount - 1}
                        onClick={() => scrollFeaturedProducts(1)}
                      >
                        <FiArrowRight aria-hidden="true" />
                      </button>
                    </div>
                  )}
                  <a href="/products" onClick={handleNavigation} className="btn-link">
                    <span className="span">{content.labels.shopAll}</span>
                    <FiArrowRight aria-hidden="true" />
                  </a>
                </div>
              </div>
              {productsLoading ? (
                <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
              ) : productError ? (
                <p className="empty-results" role="alert">
                  {content.shop.productLoadError}: {productError}
                </p>
              ) : featuredProducts.length > 0 ? (
                <ul
                  key={featuredCarouselActive ? featuredProductIdsKey : 'default-featured-products'}
                  className={`${themeOneActive ? 'has-scrollbar theme1-featured-track ' : ''}featured-products-grid`}
                  ref={featuredCarouselActive ? theme1FeaturedTrackRef : undefined}
                  onScroll={featuredCarouselActive ? updateFeaturedIndex : undefined}
                >
                  {featuredProducts.map((product) => productCard(product))}
                </ul>
              ) : (
                <p className="empty-results">
                  {allFeaturedProducts.length === 0
                    ? content.shop.noFeaturedProducts
                    : content.labels.noResults}
                </p>
              )}
              {featuredCarouselActive && featuredPageCount > 1 && (
                <div className="theme1-carousel-pagination" role="group" aria-label={content.shop.bestSellersTitle}>
                  {Array.from({ length: featuredPageCount }, (_, index) => (
                    <button
                      className={index === activeFeaturedIndex ? 'is-active' : ''}
                      type="button"
                      key={`featured-indicator-${index}`}
                      aria-label={content.theme1.pageNumberLabel
                        .replace('{current}', String(index + 1))
                        .replace('{total}', String(featuredPageCount))}
                      aria-pressed={index === activeFeaturedIndex}
                      onClick={() => showFeaturedProduct(index)}
                    />
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="section banner" aria-label={content.sections.promotions} data-section>
            <div className="container">
              <ul className="banner-list">
                {content.banners.map((banner, index) => (
                  <li key={banner.title}>
                    <article className={`banner-card banner-card-${index + 1} has-before hover:shine`}>
                      <p className="card-subtitle">{banner.subtitle}</p>
                      <h2 className="h2 card-title">{banner.title}</h2>
                      <p className="card-text">{banner.description}</p>
                      <a href={banner.href} className="btn btn-secondary">{banner.linkLabel}</a>
                      <div
                        className="has-bg-image"
                        style={{ backgroundImage: `url("${banner.image}")` } as CSSProperties}
                      >
                        {banner.brandLabelOverlay && (
                          <span className="image-brand-overlay" aria-hidden="true">{logoText}</span>
                        )}
                      </div>
                    </article>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="section feature" aria-label={content.sections.whyUs} data-section>
            <div className="container">
              <h2 className="h2-large section-title">{content.features.title}</h2>
              <ul className="flex-list">
                {content.features.items.map((feature) => {
                  const Icon = getFeatureIcon(feature.icon)
                  return (
                    <li className="flex-item" key={feature.title}>
                      <article className="feature-card">
                        <span className="feature-icon" aria-hidden="true">
                          <Icon />
                        </span>
                        <h3 className="h3 card-title">{feature.title}</h3>
                        <p className="card-text">{feature.description}</p>
                      </article>
                    </li>
                  )
                })}
              </ul>
            </div>
          </section>

          {/*
          <section className="section offer" id="offer" aria-label={content.sections.offer} data-section>
            <div className="container">
              <figure className="offer-banner">
                {content.offer.images.map((image) => (
                  <div className="offer-image-wrap" key={image.src}>
                    <img src={image.src} loading="lazy" alt={image.alt} className="w-100" />
                    {image.brandLabelOverlay && (
                      <span className="image-brand-overlay" aria-hidden="true">{logoText}</span>
                    )}
                  </div>
                ))}
              </figure>
              <div className="offer-content">
                <p className="offer-subtitle">
                  <span className="span">{content.offer.subtitle}</span>
                  {content.offer.discountLabel && <span className="badge">{content.offer.discountLabel}</span>}
                </p>
                <h2 className="h2-large section-title">{content.offer.title}</h2>
                <p className="section-text">{content.offer.description}</p>
                {content.offer.endsAt && (
                  <p className="offer-expiry">{content.offer.endsAt}</p>
                )}
                <a href="#shop" className="btn btn-primary">
                  {content.offer.buttonLabel}
                </a>
              </div>
            </div>
          </section>

          <section className="section blog" id="blog" aria-label={content.sections.discover} data-section>
            <div className="container">
              <h2 className="h2-large section-title">{content.blog.title}</h2>
              <ul className="flex-list">
                {content.blog.items.map((item) => (
                  <li className="flex-item" key={item.title}>
                    <article className="blog-card">
                      <figure className="card-banner img-holder has-before hover:shine">
                        <img src={item.image} loading="lazy" alt={item.title} className="img-cover" />
                      </figure>
                      <h3 className="h3"><a href={item.href} onClick={handleNavigation} className="card-title">{item.title}</a></h3>
                      <a href={item.href} onClick={handleNavigation} className="btn-link">
                        <span className="span">{item.linkLabel}</span>
                        <FiArrowRight aria-hidden="true" />
                      </a>
                    </article>
                  </li>
                ))}
              </ul>
            </div>
          </section>
          */}
        </article> : route.page === 'catalog' ? catalogPage : route.page === 'favorites'
          ? favoritesPage : route.page === 'product' ? productDetailPage : route.page === 'cart' ? cartPage
            : route.page === 'checkout' ? checkoutPage : route.page === 'payment' ? paymentPage
              : ['login', 'profile', 'reset-password'].includes(route.page) ? (
              <Suspense fallback={<section className="section account-page" aria-busy="true" />}>
                {route.page === 'login' ? (
                  <LoginPage account={account} storeId={store?.id ?? null} storeSlug={storeSlug} brandName={brandName} locale={locale} navigate={navigate} />
                ) : route.page === 'reset-password' ? (
                  <ResetPasswordPage account={account} brandName={brandName} locale={locale} navigate={navigate} />
                ) : (
                  <ProfilePage
                    account={account}
                    storeId={store?.id ?? null}
                    brandName={brandName}
                    locale={locale}
                    products={products}
                    favorites={favorites}
                    onToggleFavorite={toggleFavorite}
                    onAddToBag={(product) => buyAgain([{ productId: product.id, quantity: (cart[product.id] ?? 0) + 1, variant: '' }])}
                    onBuyAgain={buyAgain}
                    onSignOut={() => void signOutCustomer()}
                    navigate={navigate}
                    onNavigate={handleNavigation}
                  />
                )}
              </Suspense>
              ) : route.page === 'order' ? (
              <Suspense fallback={<section className="section" aria-busy="true"><div className="container"><p className="empty-results" role="status">{content.shop.loadingProducts}</p></div></section>}>
                <OrderPage
                  key={String(route.justPlaced)}
                  storeId={store?.id ?? null}
                  storeSlug={storeSlug}
                  storeName={brandName}
                  locale={locale}
                  justPlaced={route.justPlaced}
                  whatsappPhone={whatsappPhone}
                  phone={phone}
                  email={contactEmail}
                  shopCity={store?.city ?? 'Nairobi'}
                  signedIn={account.signedIn && !isStaff}
                  onNavigate={handleNavigation}
                  mpesa={typeof storeSettings.mpesa_number === 'string' && storeSettings.mpesa_number
                    ? {
                      type: storeSettings.mpesa_type === 'paybill' ? 'paybill' : 'till',
                      number: storeSettings.mpesa_number,
                      name: typeof storeSettings.mpesa_name === 'string' ? storeSettings.mpesa_name : '',
                    }
                    : null}
                />
              </Suspense>
              )
              : route.page === 'policy' ? (
              <Suspense fallback={<section className="section" aria-busy="true"><div className="container"><p className="empty-results" role="status">{content.shop.loadingProducts}</p></div></section>}>
                <PolicyPage
                  storeId={store?.id ?? null}
                  storeName={brandName}
                  locale={locale}
                  policyType={route.policyType}
                  contactPhone={phone}
                  whatsappPhone={whatsappPhone}
                  onNavigate={handleNavigation}
                />
              </Suspense>
              ) : route.page === 'editorial' ? (
              <Suspense fallback={<section className="section" aria-busy="true"><div className="container"><p className="empty-results" role="status">{content.shop.loadingProducts}</p></div></section>}>
                <EditorialPage
                  slug={route.slug}
                  storeName={brandName}
                  locale={locale}
                  whatsappPhone={whatsappPhone}
                  onNavigate={handleNavigation}
                />
              </Suspense>
              ) : (
                <Suspense fallback={<section className="admin-page"><p className="admin-muted">Loading admin portal...</p></section>}>
                  <AdminPage
                    storeSlug={storeSlug}
                    publicStore={store}
                    onNavigate={handleNavigation}
                    onCatalogChanged={() => {
                      setCatalogReloadTick((tick) => tick + 1)
                      try { window.localStorage.setItem(catalogChangedKey, String(Date.now())) } catch { /* private mode */ }
                    }}
                    onStoreChanged={setStore}
                  />
                </Suspense>
              )}
      </main>

      {route.page === 'home' && themeOneActive && (
        <section className="theme1-watermark-banner" aria-label={content.sections.shop}>
          <div className="theme1-watermark-stage">
            <p className="theme1-giant-wordmark" aria-hidden="true">{logoText.toLocaleLowerCase(locale)}</p>
            <img className="theme1-watermark-product" src={content.theme1.spotlight.image} alt="" loading="lazy" />
          </div>
          <a className="theme1-full-cta" href="/products" onClick={handleNavigation}>
            {content.theme1.fullShopLabel}<FiArrowRight aria-hidden="true" />
          </a>
        </section>
      )}

      {chicStorefrontActive ? (
        <ChicFooter
          brandName={brandName}
          description={content.footer.storeDescription}
          phone={phone}
          email={contactEmail}
          whatsappUrl={whatsappPhone ? whatsappUrl : ''}
          whatsappLabel={content.footer.whatsappLabel}
          instagram={socialLinks.instagram}
          tiktok={socialLinks.tiktok}
          facebook={socialLinks.facebook}
          pinterest={socialLinks.pinterest}
          linkGroups={[
            { title: content.footer.linksTitle, links: content.footer.links },
            { title: content.footer.informationTitle, links: content.footer.information },
          ]}
          newsletter={{
            ...content.footer.newsletter,
            email: newsletterEmail,
            busy: newsletterBusy,
            message: newsletterMessage,
            onEmail: setNewsletterEmail,
            onSubmit: subscribeToNewsletter,
          }}
          copyright={content.footer.copyright}
          onNavigate={handleNavigation}
        />
      ) : (
      <footer className="footer" id="contact" data-section>
        <div className="container">
          <div className="footer-top">
            <ul className="footer-list">
              <li><p className="footer-list-title">{logoText}</p></li>
              <li><p className="footer-list-text">{content.footer.storeDescription}</p></li>
              <li className="footer-contact-line">
                {phone && <a href={`tel:${phone.replace(/[^\d+]/g, '')}`}>{phone}</a>}
                {whatsappPhone && (
                  <a
                    className="footer-whatsapp-link"
                    href={`${shop.integrations.whatsappBaseUrl}${whatsappPhone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={content.footer.whatsappLabel}
                  >
                    <FaWhatsapp aria-hidden="true" />
                  </a>
                )}
              </li>
              <li className="footer-social-links">
                {socialLinks.instagram ? (
                  <a href={socialLinks.instagram} target="_blank" rel="noreferrer" aria-label={content.footer.socialLabels.instagram}>
                    <FaInstagram aria-hidden="true" />
                  </a>
                ) : (
                  <span role="img" aria-label={content.footer.socialLabels.instagram}><FaInstagram aria-hidden="true" /></span>
                )}
                {socialLinks.tiktok ? (
                  <a href={socialLinks.tiktok} target="_blank" rel="noreferrer" aria-label={content.footer.socialLabels.tiktok}>
                    <FaTiktok aria-hidden="true" />
                  </a>
                ) : (
                  <span role="img" aria-label={content.footer.socialLabels.tiktok}><FaTiktok aria-hidden="true" /></span>
                )}
                {socialLinks.facebook && (
                  <a href={socialLinks.facebook} target="_blank" rel="noreferrer" aria-label="Facebook">
                    <FaFacebookF aria-hidden="true" />
                  </a>
                )}
                {socialLinks.pinterest && (
                  <a href={socialLinks.pinterest} target="_blank" rel="noreferrer" aria-label="Pinterest">
                    <FaPinterestP aria-hidden="true" />
                  </a>
                )}
              </li>
            </ul>
            <ul className="footer-list">
              <li><p className="footer-list-title">{content.footer.linksTitle}</p></li>
              {content.footer.links.map((link) => (
                <li key={link.label}><a href={link.href} onClick={handleNavigation} className="footer-link">{link.label}</a></li>
              ))}
            </ul>
            <ul className="footer-list">
              <li><p className="footer-list-title">{content.footer.informationTitle}</p></li>
              {content.footer.information.map((link) => (
                <li key={link.label}><a href={link.href} onClick={handleNavigation} className="footer-link">{link.label}</a></li>
              ))}
            </ul>
            <section className="footer-newsletter" aria-labelledby="newsletter-title">
              <h2 className="newsletter-title" id="newsletter-title">{content.footer.newsletter.title}</h2>
              <p className="newsletter-text">{content.footer.newsletter.description}</p>
              <form className="newsletter-form" onSubmit={subscribeToNewsletter}>
                <label className="visually-hidden" htmlFor="newsletter-email">
                  {content.footer.newsletter.emailLabel}
                </label>
                <input
                  className="email-field"
                  id="newsletter-email"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={newsletterEmail}
                  onChange={(event) => setNewsletterEmail(event.target.value)}
                  placeholder={content.footer.newsletter.placeholder}
                />
                <button className="btn btn-primary" type="submit" disabled={newsletterBusy}>
                  {content.footer.newsletter.submit}
                </button>
              </form>
              {newsletterMessage && (
                <p className="newsletter-message" role="status" aria-live="polite">
                  {newsletterMessage}
                </p>
              )}
            </section>
          </div>
          <div className="footer-bottom">
            <div className="wrapper">
              <p className="copyright">
                &copy; {brandName}. {content.footer.copyright}
              </p>
              <p className="footer-credit">Developed and maintained by P3L Developers, Nairobi.</p>
            </div>
          </div>
        </div>
      </footer>
      )}

      {cartFlight && (
        <span
          key={cartFlight.id}
          className="cart-flight"
          style={{
            left: cartFlight.left,
            top: cartFlight.top,
            '--cart-flight-x': `${cartFlight.x}px`,
            '--cart-flight-y': `${cartFlight.y}px`,
          } as CSSProperties}
          onAnimationEnd={() => setCartFlight(null)}
          aria-hidden="true"
        >
          <span className="cart-flight-card">
            <FiShoppingBag className="cart-flight-fallback" aria-hidden="true" />
            <img src={cartFlight.imageUrl} alt="" />
            <span className="cart-flight-ribbon">{content.messages.addedToCart}</span>
          </span>
          <span className="cart-flight-sparkle sparkle-one" />
          <span className="cart-flight-sparkle sparkle-two" />
          <span className="cart-flight-sparkle sparkle-three" />
        </span>
      )}

      {showBackToTop && (
        <a className="back-top-btn" href="#top" aria-label={content.accessibility.backToTop}>
          <FiChevronUp aria-hidden="true" />
        </a>
      )}

      {notice && (
        <div className="store-notice" role="status">
          <FiCheck aria-hidden="true" />
          <span>{notice}</span>
          <button type="button" aria-label={content.accessibility.dismissNotice} onClick={() => setNotice('')}>
            <FiX aria-hidden="true" />
          </button>
        </div>
      )}

      {cartOpen && (
        <div className="cart-overlay" onMouseDown={closeCart}>
          <aside
            className="cart-panel"
            role="dialog"
            aria-modal="true"
            aria-label={content.cart.title}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="cart-panel-heading">
              <div>
                <p className="section-kicker">
                  {recentlyAddedProduct ? content.cart.addedTitle : content.cart.subtitle}
                </p>
                <h2>{content.cart.title} ({itemCount})</h2>
              </div>
              <button type="button" className="cart-close" aria-label={content.accessibility.closeCart} onClick={closeCart}>
                <FiX aria-hidden="true" />
              </button>
            </div>
            {recentlyAddedProduct && (
              <div className="cart-added-success" role="status">
                <FiCheck aria-hidden="true" />
                <span>{content.cart.addedTitle}</span>
                <span className="cart-sparkle" aria-hidden="true"><FiStar /></span>
              </div>
            )}
            {cartItems.length === 0 ? (
              <div className="cart-empty">
                <FiShoppingBag aria-hidden="true" />
                <p>{content.cart.empty}</p>
                <button type="button" className="btn btn-primary" onClick={closeCart}>
                  {content.cart.continueShopping}
                </button>
              </div>
            ) : (
              <>
                <div className="cart-lines">
                  {cartItems.map((product) => (
                    <div className="cart-line" key={product.id}>
                      <a href={`/products/${product.id}`} onClick={(event) => { closeCart(); handleNavigation(event) }}>
                        <img src={product.image_url} alt={product.name} />
                      </a>
                      <div className="cart-line-details">
                        <strong>{product.name}{getVariantLabel(product)}</strong>
                        <span>{formatPrice.format(product.final_price)}</span>
                        <div className="quantity-stepper">
                          <button type="button" aria-label={content.accessibility.decreaseQuantity} onClick={() => changeQuantity(product, -1)}><FiMinus /></button>
                          <span>{cart[product.id]}</span>
                          <button type="button" aria-label={content.accessibility.increaseQuantity} disabled={cart[product.id] >= product.stock_count} onClick={() => changeQuantity(product, 1)}><FiPlus /></button>
                        </div>
                      </div>
                      <strong>{formatPrice.format(product.final_price * cart[product.id])}</strong>
                    </div>
                  ))}
                </div>
                {drawerPairing && (
                  <section className="cart-recommendations">
                    <p className="section-kicker">{content.product.pairsWith}</p>
                    {pairing(drawerPairing)}
                  </section>
                )}
                <div className="cart-panel-footer">
                  {freeDeliveryProgressView}
                  <div className="cart-subtotal">
                    <span>{content.cart.subtotal}</span>
                    <strong>{formatPrice.format(subtotal)}</strong>
                  </div>
                  <p>{content.cart.deliveryFeeConfirmed}</p>
                  <a className="btn btn-primary checkout-link" href="/checkout" onClick={handleNavigation}>
                    {content.cart.goToCheckout}<FiArrowRight aria-hidden="true" />
                  </a>
                  <button className="continue-shopping" type="button" onClick={closeCart}>
                    {content.cart.continueShopping}
                  </button>
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </div>
  )
}

export default App
