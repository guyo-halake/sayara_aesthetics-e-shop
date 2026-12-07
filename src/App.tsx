import { lazy, Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent, type MouseEvent as ReactMouseEvent } from 'react'
import { EditorialPage, type EditorialSlug } from './components/EditorialPage'
import { PolicyPage, type PolicyType } from './components/PolicyPage'
import { FaFacebookF, FaInstagram, FaPinterestP, FaTiktok, FaWhatsapp } from 'react-icons/fa'
import {
  FiAward,
  FiArrowLeft,
  FiArrowRight,
  FiArrowUpRight,
  FiCheck,
  FiChevronDown,
  FiChevronUp,
  FiCreditCard,
  FiGrid,
  FiHeart,
  FiImage,
  FiMapPin,
  FiMenu,
  FiMinus,
  FiPackage,
  FiPhone,
  FiPlus,
  FiSearch,
  FiShoppingBag,
  FiStar,
  FiTrash2,
  FiTruck,
  FiUser,
  FiX,
} from 'react-icons/fi'
import shop from './config/shop.json'
import type {
  Json,
  Product,
  ProductImage,
  ProductReview,
  ProductRitualStep,
  Store,
} from './lib/database.types'
import { supabase, supabaseConfigurationError } from './lib/supabase'
import './App.css'

const AdminPage = lazy(async () => {
  const module = await import('./components/AdminPage')
  return { default: module.AdminPage }
})

type Locale = keyof typeof shop.content
type PaletteName = keyof typeof shop.theme.palettes
type StorefrontRoute =
  | { page: 'home' }
  | { page: 'catalog' }
  | { page: 'favorites' }
  | { page: 'product'; productId: string }
  | { page: 'cart' }
  | { page: 'checkout' }
  | { page: 'payment' }
  | { page: 'policy'; policyType: PolicyType }
  | { page: 'editorial'; slug: EditorialSlug }
  | { page: 'admin' }

type DeliveryMethod = 'delivery' | 'pickup'
type RecipientType = 'self' | 'gift'
type PaymentMethod = 'mpesa' | 'card' | 'cash_on_delivery'
type PickupProvider = 'pickup_mtaani' | 'super_metro' | 'lopha' | 'uber_bolt'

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
  pickupProvider: PickupProvider | ''
  county: string
  town: string
  address: string
  instructions: string
}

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
const orderNumberPattern = `SAYARA-00...-${String(new Date().getFullYear()).slice(-2)}`

const paletteNames: PaletteName[] = ['pink', 'beige']
const defaultPaletteName =
  paletteNames.find((name) => name === shop.theme.defaultPalette) ?? 'beige'

const readPalettePreference = (): PaletteName => {
  if (typeof window === 'undefined') return defaultPaletteName
  try {
    const savedPalette = window.localStorage.getItem('sayara-theme-palette')
    return savedPalette === 'beige' ? 'beige' : defaultPaletteName
  } catch (error) {
    console.warn('Could not read the saved theme palette; using the default palette.', error)
    return defaultPaletteName
  }
}

const readStorefrontRoute = (): StorefrontRoute => {
  const pathname = window.location.pathname.replace(/\/+$/, '') || '/'
  if (pathname === '/products') return { page: 'catalog' }
  if (pathname === '/favorites') return { page: 'favorites' }
  if (pathname === '/cart') return { page: 'cart' }
  if (pathname === '/checkout') return { page: 'checkout' }
  if (pathname === '/payment') return { page: 'payment' }
  if (pathname === '/privacy') return { page: 'policy', policyType: 'privacy' }
  if (pathname === '/policies/privacy') return { page: 'policy', policyType: 'privacy' }
  if (pathname === '/policies/delivery') return { page: 'policy', policyType: 'delivery' }
  if (pathname === '/policies/returns') return { page: 'policy', policyType: 'returns' }
  if (pathname === '/policies/terms') return { page: 'policy', policyType: 'terms' }
  if (pathname === '/story') return { page: 'editorial', slug: 'story' }
  if (pathname === '/notes') return { page: 'editorial', slug: 'notes' }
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
}: {
  brandName: string
  logoImage: string
  logoText: string
  logoSubtext: string
}) {
  if (logoImage) {
    return <img src={logoImage} alt={brandName} />
  }

  return (
    <span className="logo-lockup">
      <span className="logo-wordmark">{logoText}</span>
      <span className="logo-subword">{logoSubtext}</span>
    </span>
  )
}

function App() {
  const storeSlug =
    import.meta.env.VITE_STORE_SLUG || (import.meta.env.DEV ? 'sayara-local-test' : '')
  const favoritesStorageKey = `sayara-favorites:${storeSlug || 'unconfigured'}`
  const [locale, setLocale] = useState<Locale>(defaultLocale)
  const [paletteName, setPaletteName] = useState<PaletteName>(readPalettePreference)
  const [menuOpen, setMenuOpen] = useState(false)
  const [sidebarSetting, setSidebarSetting] = useState<'currency' | 'theme' | null>(null)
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
  const [notice, setNotice] = useState('')
  const [showBackToTop, setShowBackToTop] = useState(false)
  const [store, setStore] = useState<Store | null>(null)
  const [products, setProducts] = useState<Product[]>([])
  const [productsLoading, setProductsLoading] = useState(true)
  const [productError, setProductError] = useState('')
  const [catalogReloadTick, setCatalogReloadTick] = useState(0)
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
  const [detailQuantity, setDetailQuantity] = useState(1)
  const [selectedVariant, setSelectedVariant] = useState('')
  const [newsletterEmail, setNewsletterEmail] = useState('')
  const [newsletterMessage, setNewsletterMessage] = useState('')
  const [newsletterBusy, setNewsletterBusy] = useState(false)
  const [cartRecommendationResult, setCartRecommendationResult] = useState<{
    cartKey: string
    ids: string[]
    error: string
  }>({ cartKey: '', ids: [], error: '' })
  const [checkoutDetails, setCheckoutDetails] = useState<CheckoutDetails>({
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
    county: '',
    town: '',
    address: '',
    instructions: '',
  })
  const [checkoutError, setCheckoutError] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('mpesa')
  const cartFlightId = useRef(0)

  const content = shop.content[locale]
  const activePalette = shop.theme.palettes[paletteName]
  const activePaletteLabel =
    paletteName === 'pink' ? content.settings.pinkPalette : content.settings.beigePalette
  const brandName = store?.name || shop.brand.name
  const logoText = store?.logo_text || shop.brand.logoText
  const logoSubtext = store?.logo_subtext || shop.brand.logoSubtext
  const logoImage = store?.logo_url || shop.brand.logoImage
  const phone = store?.phone || shop.brand.phone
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

  const navigate = (path: string) => {
    window.history.pushState(null, '', path)
    setRoute(readStorefrontRoute())
    setSelectedCategory(new URLSearchParams(window.location.search).get('category') ?? '')
    setCartOpen(false)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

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

        const { data: storeData, error: storeError } = await supabase
          .from('stores')
          .select('*')
          .eq('slug', storeSlug)
          .eq('is_published', true)
          .maybeSingle()

        if (storeError) throw storeError
        if (!storeData) throw new Error(`Published store "${storeSlug}" was not found.`)
        if (cancelled) return
        setStore(storeData)

        const [productsResult, imagesResult] = await Promise.all([
          supabase
            .from('products')
            .select('*')
            .eq('store_id', storeData.id)
            .eq('is_active', true)
            .eq('is_test_data', storeData.is_test_store)
            .order('sort_order', { ascending: true })
            .order('name', { ascending: true }),
          supabase
            .from('product_images')
            .select('*')
            .eq('store_id', storeData.id)
            .eq('image_type', 'gallery')
            .order('sort_order', { ascending: true }),
        ])

        if (cancelled) return
        if (productsResult.error) throw productsResult.error
        if (imagesResult.error) {
          if (imagesResult.error.code !== 'PGRST205') throw imagesResult.error
          console.warn(
            'Product gallery is unavailable until the product_images migration is applied.',
            imagesResult.error,
          )
          setCatalogImages([])
        } else {
          setCatalogImages(imagesResult.data)
        }

        setProducts(productsResult.data)
      } catch (error) {
        if (cancelled) return
        setProductError(getErrorMessage(error))
        setStore(null)
        setProducts([])
        setCatalogImages([])
      } finally {
        if (!cancelled) setProductsLoading(false)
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
    } catch {
      setNotice(content.cart.saveError)
    }
  }, [cart, cartLoadedFor, cartStorageKey, content.cart.saveError])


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
  }, [productError, products, productsLoading])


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
      setDetailQuantity(1)
      return
    }

    let cancelled = false
    const loadProductExperience = async () => {
      setExperienceLoading(true)
      setExperienceError('')
      setSelectedGalleryImage('')
      setDetailQuantity(1)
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

        setProductImages(imagesResult.error ? [] : imagesResult.data ?? [])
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

    const root = document.documentElement
    Object.entries(activePalette).forEach(([name, value]) => {
      root.style.setProperty(name, value)
    })
    root.style.setProperty('--ff-urbanist', shop.theme.fontFamily)
    root.style.setProperty('--ff-sora', shop.theme.headingFontFamily)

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
  }, [activePalette, brandName, content.metadata.description, content.metadata.title, locale, store?.favicon_initial])


  useEffect(() => {
    try {
      window.localStorage.setItem('sayara-theme-palette', paletteName)
    } catch (error) {
      console.warn('Could not save the selected theme palette on this device.', error)
    }
  }, [paletteName])

  useEffect(() => {
    const settings = store?.settings
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return
    const savedPalette = settings.theme_palette
    if (savedPalette === 'beige') setPaletteName('beige')
  }, [store?.settings])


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
      window.scrollTo({ top: 0 })
    } else if (window.location.hash) {
      document.getElementById(window.location.hash.slice(1))?.scrollIntoView()
    }
  }, [
    brandName,
    content.cart.cartPageTitle,
    content.catalog.title,
    content.checkout.paymentTitle,
    content.checkout.title,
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
    const updateScrollState = () => setShowBackToTop(window.scrollY > 300)
    window.addEventListener('scroll', updateScrollState, { passive: true })
    return () => window.removeEventListener('scroll', updateScrollState)
  }, [])


  useEffect(() => {
    const header = document.querySelector<HTMLElement>('[data-header]')
    let lastScrollPosition = window.scrollY

    const updateHeader = () => {
      if (!header) return
      if (window.scrollY > 150) header.classList.add('active')
      else header.classList.remove('active')

      if (lastScrollPosition >= window.scrollY) header.classList.remove('header-hide')
      else header.classList.add('header-hide')
      lastScrollPosition = window.scrollY
    }

    updateHeader()
    window.addEventListener('scroll', updateHeader, { passive: true })
    return () => window.removeEventListener('scroll', updateHeader)
  }, [])


  useEffect(() => {
    const revealSections = () => {
      document.querySelectorAll<HTMLElement>('[data-section]').forEach((section) => {
        if (section.getBoundingClientRect().top < window.innerHeight / 2) {
          section.classList.add('active')
        }
      })
    }

    revealSections()
    window.addEventListener('scroll', revealSections, { passive: true })
    return () => window.removeEventListener('scroll', revealSections)
  }, [])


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
  const normalizedSearch = search.trim().toLocaleLowerCase(locale)
  const matchesSearch = (product: Product) =>
    !normalizedSearch ||
    `${product.name} ${product.description} ${product.product_type}`
      .toLocaleLowerCase(locale)
      .includes(normalizedSearch)
  const allFeaturedProducts = products.filter((product) => product.is_featured)
  const featuredProducts = allFeaturedProducts.filter(matchesSearch).slice(0, 8)
  const productTypes = Array.from(new Set(products.map((product) => product.product_type).filter(Boolean)))
  const matchesCategory = (product: Product) => {
    const type = product.product_type.toLocaleLowerCase(locale)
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
  const detailPairings = (
    relatedProducts.filter((product) => product.stock_count > 0)
  ).slice(0, 3)
  const detailSimilarProducts = selectedProduct
    ? products
        .filter(
          (product) =>
            product.id !== selectedProduct.id &&
            product.stock_count > 0 &&
            product.product_type === selectedProduct.product_type,
        )
        .slice(0, 3)
    : []
  const detailDiscoveryProducts =
    detailPairings.length > 0 ? detailPairings : detailSimilarProducts
  const currentCartRecommendationIds =
    cartRecommendationResult.cartKey === cartProductIdsKey ? cartRecommendationResult.ids : []
  const cartRecommendationError =
    cartRecommendationResult.cartKey === cartProductIdsKey ? cartRecommendationResult.error : ''
  const configuredCartRecommendations = currentCartRecommendationIds
    .map((productId) => products.find((product) => product.id === productId))
    .filter((product): product is Product => product !== undefined)
    .filter((product) => product.stock_count > 0 && !cartProductIds.has(product.id))
  const cartRecommendations = (
    configuredCartRecommendations.length > 0
      ? configuredCartRecommendations
      : products.filter(
          (product) =>
            product.is_featured && product.stock_count > 0 && !cartProductIds.has(product.id),
        )
  ).slice(0, 4)
  const averageRating =
    productReviews.length > 0
      ? productReviews.reduce((sum, review) => sum + review.rating, 0) / productReviews.length
      : 0
  const freeDeliveryProgress =
    freeDeliveryThreshold > 0 ? Math.min(subtotal / freeDeliveryThreshold, 1) * 100 : 0
  const amountToFreeDelivery = Math.max(freeDeliveryThreshold - subtotal, 0)
  const selectedProductImages = selectedProduct
    ? productImages.filter((image) => image.product_id === selectedProduct.id)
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
    Math.max(product.stock_count - (cart[product.id] ?? 0), 0)

  const getAddToCartLabel = (product: Product) => {
    if (product.stock_count <= 0) return content.product.outOfStock
    if (getAvailableQuantity(product) <= 0) return content.cart.inBag
    return content.labels.addToCart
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
    const availableQuantity = product.stock_count - (cart[product.id] ?? 0)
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
  const drawerSuggestions = relatedProducts.filter(
    (product) => product.stock_count > 0 && !cart[product.id],
  )
  const drawerRecommendations = (
    drawerSuggestions.length > 0
      ? drawerSuggestions
      : products.filter((product) => product.stock_count > 0 && !cart[product.id] && product.is_featured)
  ).slice(0, 2)

  const productCard = (product: Product, inGrid = false) => {
    const failedImages = failedProductGalleryImages[product.id] ?? []
    const productImageUrls = [
      product.image_url,
      ...catalogImages
        .filter((image) => image.product_id === product.id)
        .map((image) => image.image_url),
    ].filter(
      (imageUrl, index, imageUrls) =>
        imageUrl && imageUrls.indexOf(imageUrl) === index && !failedImages.includes(imageUrl),
    )
    const [primaryImageUrl, secondaryImageUrl] = productImageUrls

    return (
    <li className={`scrollbar-item${inGrid ? ' product-grid-item' : ''}`} key={product.id}>
      <article className="shop-card">
        <div className={`card-banner img-holder product-image-holder${secondaryImageUrl ? ' has-secondary-image' : ''}`}>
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
            <h1 className="h1">{content.catalog.title}</h1>
            <p className="catalog-description">{content.catalog.description}</p>
          </div>
          {!productsLoading && !productError && (
            <span className="catalog-count">{products.length} {content.catalog.productsCount}</span>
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
            {productTypes.map((productType) => (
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
        {productsLoading ? (
          <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
        ) : productError ? (
          <p className="empty-results" role="alert">
            {content.shop.productLoadError}: {productError}
          </p>
        ) : catalogProducts.length > 0 ? (
          <ul className="product-grid">
            {catalogProducts.map((product) => productCard(product, true))}
          </ul>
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
                  <a className="product-rating-summary" href="#product-reviews">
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
                      {' · '}{store?.country || 'Kenya'}
                    </span>
                  </a>
                )}
                <div className="product-detail-price">
                  {selectedProduct.base_price > selectedProduct.final_price && (
                    <del>{formatPrice.format(selectedProduct.base_price)}</del>
                  )}
                  <strong>{formatPrice.format(selectedProduct.final_price)}</strong>
                </div>
                {selectedProductDescription && (
                  <p className="product-detail-description">{selectedProductDescription}</p>
                )}
                {selectedProduct.is_test_data && (
                  <p className="product-preview-note">{content.product.previewNotice}</p>
                )}
                {selectedProduct.volume_label && (() => {
                  const variants = selectedProduct.volume_label
                    .split(/[/|,]+/)
                    .map((v) => v.trim())
                    .filter(Boolean)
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
                {selectedProduct.stock_count > 0 ? (
                  <p className="product-stock"><span aria-hidden="true" />{content.product.inStock}</p>
                ) : (
                  <p className="product-stock is-unavailable">{content.product.outOfStock}</p>
                )}
                <div className="product-detail-actions">
                  <div className="quantity-stepper" aria-label={content.accessibility.increaseQuantity}>
                    <button
                      type="button"
                      aria-label={content.accessibility.decreaseQuantity}
                      disabled={detailQuantity <= 1}
                      onClick={() => setDetailQuantity((quantity) => Math.max(1, quantity - 1))}
                    >
                      <FiMinus aria-hidden="true" />
                    </button>
                    <span>{detailQuantity}</span>
                    <button
                      type="button"
                      aria-label={content.accessibility.increaseQuantity}
                      disabled={detailQuantity >= getAvailableQuantity(selectedProduct)}
                      onClick={() => setDetailQuantity((quantity) => Math.min(
                        getAvailableQuantity(selectedProduct),
                        quantity + 1,
                      ))}
                    >
                      <FiPlus aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    className="btn btn-primary product-add-button"
                    type="button"
                    disabled={detailQuantity > getAvailableQuantity(selectedProduct)}
                    onClick={(event) => addToCart(selectedProduct, detailQuantity, event.currentTarget)}
                  >
                    <FiShoppingBag aria-hidden="true" />
                    {getAddToCartLabel(selectedProduct)}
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
            {selectedProduct.stock_count > 0 && (
              <div className="mobile-product-buy-bar">
                <strong>{formatPrice.format(selectedProduct.final_price)}</strong>
                <button
                  className="btn btn-primary"
                  type="button"
                  disabled={detailQuantity > getAvailableQuantity(selectedProduct)}
                  onClick={(event) => addToCart(selectedProduct, detailQuantity, event.currentTarget)}
                >
                  <FiShoppingBag aria-hidden="true" />
                  {getAddToCartLabel(selectedProduct)}
                </button>
              </div>
            )}
            {experienceLoading && <p className="empty-results" role="status">{content.product.loadingDetails}</p>}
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
                <div className="title-wrapper">
                  <div>
                    <p className="section-kicker">
                      {detailPairings.length > 0 ? content.product.pairsWith : content.product.similarProducts}
                    </p>
                    <h2 className="h2 section-title">
                      {detailPairings.length > 0 ? content.product.relatedProducts : content.product.similarProducts}
                    </h2>
                    <p className="product-pairing-description">
                      {detailPairings.length > 0
                        ? content.product.pairingDescription
                        : content.product.similarProductsDescription}
                    </p>
                  </div>
                  <a href="/products" onClick={handleNavigation} className="btn-link">
                    <span>{content.labels.shopAll}</span>
                    <FiArrowRight aria-hidden="true" />
                  </a>
                </div>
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
              </section>
            )}
            <section className="product-reviews" id="product-reviews">
              <div className="title-wrapper">
                <div>
                  <p className="section-kicker">{content.product.reviews}</p>
                  <h2 className="h2 section-title">{content.product.reviews}</h2>
                </div>
                {productReviews.length > 0 && <span>{averageRating.toFixed(1)} / 5 · {productReviews.length}</span>}
              </div>
              {productReviews.length > 0 ? (
                <ul className="review-grid">
                  {productReviews.map((review) => (
                    <li className="review-card" key={review.id}>
                      <div className="review-stars" aria-label={`${review.rating} ${content.labels.outOfFive}`}>
                        {Array.from({ length: 5 }, (_, index) => (
                          <FiStar key={index} className={index < review.rating ? 'rating-star is-filled' : 'rating-star'} aria-hidden="true" />
                        ))}
                      </div>
                      {review.title && <h3>{review.title}</h3>}
                      <p>{review.body}</p>
                      {review.customer_photo_url && review.photo_consent && (
                        <img className="review-customer-photo" src={review.customer_photo_url} alt={content.product.customerPhoto} loading="lazy" />
                      )}
                      <div className="review-attribution">
                        <strong>{review.display_name}</strong>
                        {review.verified_purchase && <span>{content.product.verifiedPurchase}</span>}
                      </div>
                    </li>
                  ))}
                </ul>
              ) : !experienceLoading && !experienceError ? (
                <p className="empty-results">{content.product.noReviews}</p>
              ) : null}
            </section>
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

  const isKenyanPhone = (value: string) => /^254[17]\d{8}$/.test(value.replace(/\D/g, ''))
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
    (checkoutDetails.deliveryMethod === 'pickup'
      ? false
      : Boolean(
          kenyaCounties.some(
            (county) => county.toLowerCase() === checkoutDetails.county.trim().toLowerCase(),
          ) &&
            checkoutDetails.town.trim() &&
            checkoutDetails.address.trim(),
        ))

  const mapSearchUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    [checkoutDetails.town, checkoutDetails.county].filter(Boolean).join(', ') || 'Kenya',
  )}`
  const pickupProviderOptions = [
    ['pickup_mtaani', content.checkout.pickupMtaani],
    ['super_metro', content.checkout.superMetro],
    ['lopha', content.checkout.lopha],
    ['uber_bolt', content.checkout.uberBolt],
  ] as const

  const checkoutPage = (
    <section className="section checkout-page">
      <div className="container">
        <a className="catalog-back-link" href="/cart" onClick={handleNavigation}>
          <FiArrowLeft aria-hidden="true" />
          {content.cart.cartPageTitle}
        </a>
        <div className="checkout-heading">
          <p className="section-kicker">01 · {content.checkout.information}</p>
          <h1 className="h1">{content.checkout.title}, lovely ♡</h1>
          <p>{content.checkout.subtitle}</p>
        </div>
        <div className="checkout-progress" aria-label={content.checkout.title}>
          <span className="is-complete">01 · {content.checkout.information}</span>
          <span className="is-current">02 · {content.checkout.delivery}</span>
          <span>03 · {content.checkout.paymentTitle}</span>
        </div>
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
                  setCheckoutError(
                    checkoutDetails.pickupProvider
                      ? content.checkout.pickupUnavailable
                      : content.checkout.choosePickupProvider,
                  )
                  return
                }
                if (
                  !kenyaCounties.some(
                    (county) => county.toLowerCase() === checkoutDetails.county.trim().toLowerCase(),
                  )
                ) {
                  setCheckoutError(content.checkout.invalidCounty)
                  return
                }
                navigate('/payment')
              }}
            >
              <section className="checkout-section">
                <h2>{content.checkout.information}</h2>
                <label>
                  {content.checkout.fullName}
                  <input
                    autoComplete="name"
                    required
                    value={checkoutDetails.fullName}
                    onChange={(event) => setCheckoutDetails((details) => ({
                      ...details,
                      fullName: event.target.value,
                    }))}
                  />
                </label>
                <div className="checkout-field-row">
                  <label>
                    {content.checkout.email}
                    <input
                      type="email"
                      autoComplete="email"
                      required
                      value={checkoutDetails.email}
                      onChange={(event) => setCheckoutDetails((details) => ({
                        ...details,
                        email: event.target.value,
                      }))}
                    />
                  </label>
                  <label>
                    {content.checkout.phone}
                    <input
                      type="tel"
                      autoComplete="tel"
                      required
                      placeholder="+254 7XX XXX XXX"
                      value={checkoutDetails.phone}
                      onChange={(event) => {
                        setCheckoutError('')
                        setCheckoutDetails((details) => ({
                          ...details,
                          phone: event.target.value,
                        }))
                      }}
                    />
                  </label>
                </div>
              </section>

              <section className="checkout-section">
                <h2>{content.checkout.recipientTitle}</h2>
                <div className="recipient-options" role="group" aria-label={content.checkout.recipientTitle}>
                  {([
                    ['self', content.checkout.forMe],
                    ['gift', content.checkout.sendAsGift],
                  ] as const).map(([recipientType, label]) => (
                    <button
                      className={`recipient-option${checkoutDetails.recipientType === recipientType ? ' is-selected' : ''}`}
                      type="button"
                      aria-pressed={checkoutDetails.recipientType === recipientType}
                      key={recipientType}
                      onClick={() => {
                        setCheckoutError('')
                        setCheckoutDetails((details) => ({ ...details, recipientType }))
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                {checkoutDetails.recipientType === 'gift' && (
                  <div className="gift-recipient-fields">
                    <label>
                      {content.checkout.receiverName}
                      <input
                        autoComplete="name"
                        required
                        value={checkoutDetails.recipientName}
                        onChange={(event) => {
                          setCheckoutError('')
                          setCheckoutDetails((details) => ({
                            ...details,
                            recipientName: event.target.value,
                          }))
                        }}
                      />
                    </label>
                    <div className="checkout-field-row">
                      <label>
                        {content.checkout.receiverEmail}
                        <input
                          type="email"
                          autoComplete="email"
                          value={checkoutDetails.recipientEmail}
                          onChange={(event) => {
                            setCheckoutError('')
                            setCheckoutDetails((details) => ({
                              ...details,
                              recipientEmail: event.target.value,
                            }))
                          }}
                        />
                      </label>
                      <label>
                        {content.checkout.receiverPhone}
                        <input
                          type="tel"
                          autoComplete="tel"
                          placeholder="+254 7XX XXX XXX"
                          value={checkoutDetails.recipientPhone}
                          onChange={(event) => {
                            setCheckoutError('')
                            setCheckoutDetails((details) => ({
                              ...details,
                              recipientPhone: event.target.value,
                            }))
                          }}
                        />
                      </label>
                    </div>
                    <label>
                      {content.checkout.giftNote}
                      <textarea
                        rows={3}
                        value={checkoutDetails.recipientNote}
                        onChange={(event) => setCheckoutDetails((details) => ({
                          ...details,
                          recipientNote: event.target.value,
                        }))}
                      />
                    </label>
                    <div className="gift-note-presets" aria-label={content.checkout.giftNote}>
                      {content.checkout.giftNotes.map((note) => (
                        <button
                          type="button"
                          key={note}
                          onClick={() => setCheckoutDetails((details) => ({
                            ...details,
                            recipientNote: note,
                          }))}
                        >
                          {note}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </section>

              <section className="checkout-section">
                <h2>
                  {checkoutDetails.recipientType === 'gift'
                    ? content.checkout.deliveryForRecipient
                    : content.checkout.delivery}
                </h2>
                <div className="delivery-methods">
                  {(['delivery', 'pickup'] as const).map((method) => (
                    <label
                      className={`delivery-method${checkoutDetails.deliveryMethod === method ? ' is-selected' : ''}`}
                      key={method}
                    >
                      <input
                        type="radio"
                        name="delivery-method"
                        value={method}
                        checked={checkoutDetails.deliveryMethod === method}
                        onChange={() => {
                          setCheckoutError('')
                          setCheckoutDetails((details) => ({
                            ...details,
                            deliveryMethod: method,
                          }))
                        }}
                      />
                      <span>
                        <strong>
                          {method === 'delivery'
                            ? content.checkout.homeDelivery
                            : content.checkout.pickup}
                        </strong>
                        {method === 'delivery' && <small>{content.checkout.deliveryAcrossKenya}</small>}
                      </span>
                    </label>
                  ))}
                </div>
                {checkoutDetails.deliveryMethod === 'delivery' ? (
                  <>
                    <label>
                      {content.checkout.county}
                      <input
                        list="kenya-counties"
                        required
                        autoComplete="address-level1"
                        aria-describedby="county-help"
                        placeholder={content.checkout.countyPlaceholder}
                        value={checkoutDetails.county}
                        onChange={(event) => {
                          setCheckoutError('')
                          setCheckoutDetails((details) => ({
                            ...details,
                            county: event.target.value,
                          }))
                        }}
                      />
                      <datalist id="kenya-counties">
                        {kenyaCounties.map((county) => <option value={county} key={county} />)}
                      </datalist>
                      <small className="checkout-field-hint" id="county-help">
                        {content.checkout.countySearchHint}
                      </small>
                    </label>
                    <label>
                      {content.checkout.town}
                      <input
                        required
                        autoComplete="address-level2"
                        value={checkoutDetails.town}
                        onChange={(event) => {
                          setCheckoutError('')
                          setCheckoutDetails((details) => ({
                            ...details,
                            town: event.target.value,
                          }))
                        }}
                      />
                    </label>
                    <a className="checkout-map-link" href={mapSearchUrl} target="_blank" rel="noreferrer">
                      <FiMapPin aria-hidden="true" />
                      {content.checkout.chooseOnMap}
                    </a>
                    <label>
                      {content.checkout.address}
                      <input
                        required
                        autoComplete="street-address"
                        value={checkoutDetails.address}
                        onChange={(event) => {
                          setCheckoutError('')
                          setCheckoutDetails((details) => ({
                            ...details,
                            address: event.target.value,
                          }))
                        }}
                      />
                    </label>
                    <label>
                      {content.checkout.instructions}
                      <textarea
                        rows={2}
                        value={checkoutDetails.instructions}
                        onChange={(event) => setCheckoutDetails((details) => ({
                          ...details,
                          instructions: event.target.value,
                        }))}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <div className="pickup-provider-list">
                      {pickupProviderOptions.map(([provider, label]) => (
                        <button
                          className={`pickup-provider${checkoutDetails.pickupProvider === provider ? ' is-selected' : ''}`}
                          type="button"
                          aria-pressed={checkoutDetails.pickupProvider === provider}
                          key={provider}
                          onClick={() => {
                            setCheckoutError('')
                            setCheckoutDetails((details) => ({
                              ...details,
                              pickupProvider: provider,
                            }))
                          }}
                        >
                          <span>{label}</span>
                          <small>{content.checkout.unavailableNow}</small>
                        </button>
                      ))}
                    </div>
                    {checkoutDetails.pickupProvider && (
                      <p className="checkout-inline-error" role="status">
                        {content.checkout.pickupUnavailable}
                      </p>
                    )}
                  </>
                )}
              </section>
              {checkoutError && <p className="checkout-inline-error" role="alert">{checkoutError}</p>}
              <button className="btn btn-primary checkout-submit" type="submit">
                {content.checkout.continueToPayment}
                <FiArrowRight aria-hidden="true" />
              </button>
            </form>

            <aside className="checkout-summary">
              <p className="section-kicker">{content.checkout.orderSummary}</p>
              {cartItems.map((product) => (
                <div className="checkout-summary-line" key={product.id}>
                  <span>{product.name} × {cart[product.id]}</span>
                  <strong>{formatPrice.format(product.final_price * cart[product.id])}</strong>
                </div>
              ))}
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
                <span>{content.checkout.deliveryToConfirm}</span>
              </div>
              <div className="checkout-summary-total">
                <span>{content.checkout.total}</span>
                <strong>{formatPrice.format(subtotal)}</strong>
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
          <p className="section-kicker">02 · {content.checkout.paymentTitle}</p>
          <h1 className="h1">{content.checkout.paymentTitle}</h1>
          <p>{content.checkout.paymentSubtitle}</p>
        </div>
        <div className="checkout-progress" aria-label={content.checkout.paymentTitle}>
          <span className="is-complete">01 · {content.checkout.information}</span>
          <span className="is-complete">02 · {content.checkout.delivery}</span>
          <span className="is-current">03 · {content.checkout.paymentTitle}</span>
        </div>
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
            <div className="payment-method-list" role="radiogroup" aria-label={content.checkout.paymentTitle}>
              {([
                ['mpesa', content.checkout.mpesa, content.checkout.mpesaDescription],
                ['card', content.checkout.card, content.checkout.cardDescription],
                ['cash_on_delivery', content.checkout.cashOnDelivery, content.checkout.cashOnDeliveryDescription],
              ] as const).map(([method, label, description]) => (
                <label
                  className={`payment-method${paymentMethod === method ? ' is-selected' : ''}`}
                  key={method}
                >
                  <input
                    type="radio"
                    name="payment-method"
                    value={method}
                    checked={paymentMethod === method}
                    onChange={() => setPaymentMethod(method)}
                  />
                  <span>
                    <span className="payment-method-icon" aria-hidden="true">
                      {method === 'mpesa'
                        ? <FiPhone />
                        : method === 'card'
                          ? <FiCreditCard />
                          : <FiPackage />}
                    </span>
                  </span>
                  <span className="payment-method-copy">
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </span>
                </label>
              ))}
              {paymentMethod === 'mpesa' && (
                <label className="payment-phone-field">
                  {content.checkout.mpesaPhone}
                  <input
                    type="tel"
                    autoComplete="tel"
                    value={checkoutDetails.phone}
                    onChange={(event) => setCheckoutDetails((details) => ({
                      ...details,
                      phone: event.target.value,
                    }))}
                  />
                </label>
              )}
              <p className="payment-provider-note" id="payment-status" role="status">
                {content.checkout.paymentNotConfigured}
              </p>
              {whatsappPhone && cartItems.length > 0 && (
                <a
                  className="btn btn-secondary"
                  href={`${shop.integrations.whatsappBaseUrl}${whatsappPhone.replace(/\D/g, '')}?text=${encodeURIComponent(
                    [
                      `Hello ${brandName}, I'd like to confirm my order:`,
                      ...cartItems.map(
                        (item) => `- ${item.name} × ${cart[item.id]} (${formatPrice.format(item.final_price * cart[item.id])})`,
                      ),
                      `Subtotal: ${formatPrice.format(subtotal)}`,
                      `Name: ${checkoutDetails.fullName}`,
                      `Phone: ${checkoutDetails.phone}`,
                      `Delivery: ${checkoutDetails.deliveryMethod === 'delivery' ? `${checkoutDetails.address}, ${checkoutDetails.town}, ${checkoutDetails.county}` : content.checkout.pickup}`,
                      `Preferred payment: ${paymentMethod}`,
                    ].join('\n'),
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  {content.cart.checkoutOnWhatsApp}
                </a>
              )}
            </div>
            <aside className="checkout-summary">
              <p className="section-kicker">{content.checkout.receiptPreview}</p>
              <div className="checkout-order-number">
                <span>{content.checkout.orderNumber}</span>
                <strong>{content.checkout.orderNumberPending.replace('{format}', orderNumberPattern)}</strong>
              </div>
              {cartItems.map((product) => (
                <div className="checkout-summary-line" key={product.id}>
                  <span>{product.name} × {cart[product.id]}</span>
                  <strong>{formatPrice.format(product.final_price * cart[product.id])}</strong>
                </div>
              ))}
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
                {checkoutDetails.deliveryMethod === 'delivery'
                  ? `${checkoutDetails.address}, ${checkoutDetails.town}, ${checkoutDetails.county}`
                  : content.checkout.pickupUnavailable}
              </p>
              {checkoutDetails.instructions && <p>{checkoutDetails.instructions}</p>}
              <div className="checkout-summary-total">
                <span>{content.checkout.total}</span>
                <strong>{formatPrice.format(subtotal)}</strong>
              </div>
              <button
                className="btn btn-primary checkout-submit"
                type="button"
                disabled
                aria-describedby="payment-status"
              >
                {paymentMethod === 'mpesa' ? content.checkout.sendStk : content.checkout.payNow}
              </button>
            </aside>
          </div>
        )}
      </div>
    </section>
  )

  return (
    <div id="top" className={route.page === 'admin' ? 'admin-app-root' : undefined}>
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
                <span className="header-wordmark">{logoText}</span>
                <span className="header-subword">{logoSubtext}</span>
              </span>
            </a>
            <div className="header-actions">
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
                aria-label={content.accessibility.account}
                onClick={() => navigate('/admin')}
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
                {content.navigation.map((item) => (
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
            {content.navigation.map((item) => (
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
                <button type="button" onClick={() => setSidebarSetting('theme')}>
                  <span>{content.settings.themeTitle}</span>
                  <span className="mobile-settings-value">{activePaletteLabel}</span>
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
              <h2 id="mobile-setting-title">
                {sidebarSetting === 'theme' ? content.settings.themeTitle : content.settings.currencyTitle}
              </h2>
              {sidebarSetting === 'currency' ? (
                <div className="mobile-currency-setting">
                  <p>{content.settings.currencyDescription}</p>
                  <strong>{store?.currency_code || shop.currency.code}</strong>
                  <span>{formatPrice.format(0)}</span>
                </div>
              ) : (
                <div className="mobile-theme-setting">
                  <p>{content.settings.themeDescription}</p>
                  <div className="theme-palette-list" role="radiogroup" aria-label={content.settings.themeTitle}>
                    {paletteNames.map((name) => {
                      const colors = shop.theme.palettes[name]
                      const label =
                        name === 'pink' ? content.settings.pinkPalette : content.settings.beigePalette
                      const description =
                        name === 'pink'
                          ? content.settings.pinkPaletteDescription
                          : content.settings.beigePaletteDescription
                      const swatches = [
                        '--pale-spring-bud',
                        '--sayara-powder',
                        '--sayara-petal',
                        '--sayara-blush',
                        '--hoockers-green',
                        '--black',
                      ] as const

                      return (
                        <button
                          className={`theme-palette-option${paletteName === name ? ' is-selected' : ''}`}
                          type="button"
                          aria-pressed={paletteName === name}
                          key={name}
                          onClick={() => setPaletteName(name)}
                        >
                          <span className="theme-palette-swatches" aria-hidden="true">
                            {swatches.map((token) => (
                              <span key={token} style={{ backgroundColor: colors[token] }} />
                            ))}
                          </span>
                          <span className="theme-palette-copy">
                            <strong>{label}</strong>
                            <small>{description}</small>
                          </span>
                          {paletteName === name && <FiCheck aria-hidden="true" />}
                        </button>
                      )
                    })}
                  </div>
                  <p className="theme-settings-note">{content.settings.themeNote}</p>
                </div>
              )}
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

      <main>
        {route.page === 'home' ? <article>
            {store?.announcement_text && (
              <div className="store-announcement" role="status">
                {store.announcement_text}
              </div>
            )}
          <section className="section hero" id="home" aria-label={content.sections.home} data-section>
            <div className="container">
              <ul className="has-scrollbar">
                {content.hero.slides.map((slide, slideIndex) => (
                  <li className="scrollbar-item" key={slide.title}>
                    <div
                      className="hero-card has-bg-image"
                      style={{ backgroundImage: `url("${slide.image}")` } as CSSProperties}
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
                      {slide.brandLabels.map((label, index) => (
                        <span
                          className="hero-brand-overlay"
                          key={`${slide.title}-${index}`}
                          style={{
                            left: `${label.x}%`,
                            top: `${label.y}%`,
                            width: `${label.width}px`,
                            color: label.color,
                            backgroundColor: label.background,
                            transform: `translate(-50%, -50%) rotate(${label.rotation}deg)`,
                          }}
                          aria-hidden="true"
                        >
                          {logoText}
                        </span>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          <section className="section collection" id="collection" aria-label={content.sections.collections} data-section>
            <div className="container">
              <ul className="collection-list">
                {content.collections.map((collection) => (
                  <li key={collection.title}>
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
                <a href="/products" onClick={handleNavigation} className="btn-link">
                  <span className="span">{content.labels.shopAll}</span>
                  <FiArrowRight aria-hidden="true" />
                </a>
              </div>
              {productsLoading ? (
                <p className="empty-results" role="status">{content.shop.loadingProducts}</p>
              ) : productError ? (
                <p className="empty-results" role="alert">
                  {content.shop.productLoadError}: {productError}
                </p>
              ) : featuredProducts.length > 0 ? (
                <ul className="has-scrollbar featured-products-grid">
                  {featuredProducts.map((product) => productCard(product))}
                </ul>
              ) : (
                <p className="empty-results">
                  {allFeaturedProducts.length === 0
                    ? content.shop.noFeaturedProducts
                    : content.labels.noResults}
                </p>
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
              : route.page === 'policy' ? (
                <PolicyPage
                  storeId={store?.id ?? null}
                  storeName={brandName}
                  locale={locale}
                  policyType={route.policyType}
                  contactPhone={phone}
                  whatsappPhone={whatsappPhone}
                  onNavigate={handleNavigation}
                />
              ) : route.page === 'editorial' ? (
                <EditorialPage
                  slug={route.slug}
                  storeName={brandName}
                  locale={locale}
                  whatsappPhone={whatsappPhone}
                  onNavigate={handleNavigation}
                />
              ) : (
                <Suspense fallback={<section className="admin-page"><p className="admin-muted">Loading admin portal...</p></section>}>
                  <AdminPage
                    storeSlug={storeSlug}
                    publicStore={store}
                    onNavigate={handleNavigation}
                    onCatalogChanged={() => setCatalogReloadTick((tick) => tick + 1)}
                    onStoreChanged={setStore}
                  />
                </Suspense>
              )}
      </main>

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
                <h2>{recentlyAddedProduct ? recentlyAddedProduct.name : content.cart.title} ({itemCount})</h2>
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
                      <img src={product.image_url} alt={product.name} />
                      <div className="cart-line-details">
                        <strong>{product.name}</strong>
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
                {drawerRecommendations.length > 0 && (
                  <section className="cart-recommendations">
                    <p className="section-kicker">{content.product.pairsWith}</p>
                    <div className="cart-recommendation-list">
                      {drawerRecommendations.map((product) => (
                        <article className="cart-recommendation" key={product.id}>
                          <img src={product.image_url} alt={product.name} />
                          <div>
                            <strong>{product.name}</strong>
                            <span>{formatPrice.format(product.final_price)}</span>
                          </div>
                          <button
                            type="button"
                            aria-label={`${content.labels.addToCart}: ${product.name}`}
                            onClick={(event) => addToCart(product, 1, event.currentTarget)}
                          >
                            <FiPlus aria-hidden="true" />
                          </button>
                        </article>
                      ))}
                    </div>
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
