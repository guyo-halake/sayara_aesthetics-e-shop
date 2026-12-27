import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type MouseEvent } from 'react'
import shop from '../config/shop.json'
import type { Session } from '@supabase/supabase-js'
import {
  FiArrowDownRight,
  FiArrowRight,
  FiArrowUpRight,
  FiArchive,
  FiBell,
  FiCheck,
  FiCheckCircle,
  FiImage,
  FiInbox,
  FiCreditCard,
  FiDollarSign,
  FiEdit2,
  FiEye,
  FiExternalLink,
  FiHome,
  FiLogOut,
  FiMail,
  FiMessageCircle,
  FiMenu,
  FiMoon,
  FiPackage,
  FiPhone,
  FiPrinter,
  FiRefreshCw,
  FiSearch,
  FiSettings,
  FiStar,
  FiZap,
  FiShoppingBag,
  FiSun,
  FiTrash2,
  FiTruck,
  FiUsers,
  FiX,
} from 'react-icons/fi'
import { AdminAddAdmin } from './AdminAddAdmin'
import { AdminMessages } from './AdminMessages'
import { AdminSkeleton, Celebration, EmptyState, Sparkline, useConfirmDialog, useToasts } from './AdminUi'
import { chicAssets } from '../lib/chic'
import { askOdin } from '../lib/odin'
import { FaWhatsapp } from 'react-icons/fa'
import { disablePush, enablePush, getPushState, type PushState } from '../lib/adminPush'
import { supabase, supabaseConfigurationError } from '../lib/supabase'
import {
  defaultThemeId,
  isThemeId,
  themeColors,
  themeIds,
  themePresets,
  type ThemeId,
} from '../config/theme-presets'
import type {
  DeliveryZone,
  DeliveryMethod,
  InventoryMovement,
  Json,
  NewsletterSubscriber,
  Order,
  OrderEvent,
  OrderItem,
  Payment,
  Product,
  ProductCategory,
  ProductImage,
  ProductRequest,
  ProductReview,
  Store,
  StoreCart,
  StoreCustomer,
  StoreExpense,
  StoreMember,
  StorePolicy,
} from '../lib/database.types'

type AdminTab =
  | 'overview'
  | 'orders'
  | 'products'
  | 'inventory'
  | 'restocking'
  | 'payments'
  | 'expenses'
  | 'customers'
  | 'messages'
  | 'reviews'
  | 'settings'
  | 'integrations'
  | 'website'
  | 'appearance'

const eventTitles: Record<string, string> = {
  pending_confirmation: 'Order waiting for confirmation',
  confirmed: 'Order confirmed',
  processing: 'Order being prepared',
  fulfilled: 'Order completed',
  cancelled: 'Order cancelled',
  awaiting_fulfillment: 'Order waiting to be sent',
  preparing: 'Order being packed',
  awaiting_delivery: 'Order ready to send',
  out_for_delivery: 'Order on the way',
  delivered: 'Order delivered',
  failed_delivery: 'Delivery failed',
  returned: 'Order returned',
}

const getEventTitle = (event: OrderEvent) =>
  event.event_type === 'details_updated' ? 'Order details edited'
    : event.event_type === 'payment_method_changed' ? 'Payment method changed'
      : eventTitles[event.new_status ?? ''] ?? 'Order updated'

type PaymentView = 'outstanding' | 'history'
type InventoryView = 'all' | 'low-stock' | 'available' | 'requests' | 'movements'
type OverviewTable = 'orders' | 'payments' | 'customers'
type OverviewPeriod = 'today' | '7days' | '30days' | 'all'
type OrdersPageView = 'orders' | 'carts'
type ProductPageFilter = 'active' | 'low' | 'archived' | 'all'
type OrderDateMode = 'today' | 'all' | 'custom'

type AdminPageProps = {
  storeSlug: string
  publicStore: Store | null
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
  onCatalogChanged: () => void
  onStoreChanged: (store: Store) => void
}

const formatCurrency = (amount: number, currencyCode = 'KES') =>
  new Intl.NumberFormat('en-KE', {
    style: 'currency',
    currency: currencyCode,
    maximumFractionDigits: 0,
  }).format(amount)

const isInPeriod = (value: string, period: OverviewPeriod, timeZone: string) => {
  const date = new Date(value)
  if (period === 'all') return true
  if (period === 'today') {
    const formatDay = (day: Date) => new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(day)
    return formatDay(date) === formatDay(new Date())
  }
  const days = period === '7days' ? 7 : 30
  return date.getTime() >= Date.now() - days * 24 * 60 * 60 * 1000
}

const getErrorText = (err: unknown) => {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    const { code, message } = err as { code?: unknown; message: unknown }
    if (code === '23505') return 'That name is already used. Pick a different one.'
    if (code === '42501') return 'Your account is not allowed to change this.'
    return String(message)
  }
  return 'An unexpected error occurred.'
}

/** Supabase reports success when its access rules quietly match no rows, so count them. */
const requireRows = <T,>(rows: T[] | null, action: string) => {
  if (!rows?.length) throw new Error(`Nothing was ${action}. Reload the page and try again; if it keeps happening, your account may not have permission.`)
  return rows
}

const getWhatsAppHref = (phone: string | null | undefined, message: string) => {
  const digits = phone?.replace(/\D/g, '') ?? ''
  const internationalNumber = digits.startsWith('0') ? `254${digits.slice(1)}` : digits
  return internationalNumber
    ? `https://wa.me/${internationalNumber}?text=${encodeURIComponent(message)}`
    : ''
}

const getOrderRef = (order: Order) => order.order_number || order.id.slice(0, 8).toUpperCase()

type PillTone = 'new' | 'pending' | 'paid' | 'shipped' | 'delivered' | 'cancelled' | 'neutral'

/** One short, coloured label that says where an order stands. */
const getOrderPill = (order: Order, paymentDue: number): { label: string; tone: PillTone } => {
  if (order.status === 'draft') return { label: 'Saved cart', tone: 'neutral' }
  if (order.status === 'cancelled') return { label: 'Cancelled', tone: 'cancelled' }
  if (order.delivery_status === 'delivered' || order.status === 'fulfilled') return { label: 'Delivered', tone: 'delivered' }
  if (order.delivery_status === 'failed_delivery') return { label: 'Delivery failed', tone: 'cancelled' }
  if (order.delivery_status === 'returned') return { label: 'Returned', tone: 'neutral' }
  if (order.delivery_status === 'out_for_delivery') return { label: 'Shipped', tone: 'shipped' }
  if (order.status === 'pending_confirmation') return { label: 'New', tone: 'new' }
  if (paymentDue <= 0) return { label: 'Paid', tone: 'paid' }
  return { label: 'Pending', tone: 'pending' }
}

const getDayKey = (value: string | Date, timeZone: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value))

/** The last `days` calendar days in the shop's time zone, oldest first. */
const getRecentDayKeys = (days: number, timeZone: string) =>
  Array.from({ length: days }, (_, index) =>
    getDayKey(new Date(Date.now() - (days - 1 - index) * 24 * 60 * 60 * 1000), timeZone))

const getTrend = (current: number, previous: number) => {
  if (previous === 0) return current === 0 ? 0 : 100
  return Math.round(((current - previous) / previous) * 100)
}

const formatRelativeTime = (value: string) => {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000)
  if (minutes < 1) return 'just now'
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} h ago`
  const days = Math.round(hours / 24)
  if (days < 7) return days === 1 ? 'yesterday' : `${days} days ago`
  return new Date(value).toLocaleDateString('en-KE', { day: 'numeric', month: 'short' })
}

const countryNames = (() => {
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' })
  } catch {
    return null
  }
})()

/** "Phone · Chrome on Android · Kenya · from instagram.com", from what the shop saved about a cart's visitor. */
const describeCartVisitor = (cart: StoreCart) => {
  const visitor = cart.visitor ?? {}
  const country = visitor.country ? countryNames?.of(visitor.country) ?? visitor.country : visitor.timezone?.split('/').pop()?.replace(/_/g, ' ')
  return [
    visitor.device,
    visitor.browser && visitor.os ? `${visitor.browser} on ${visitor.os}` : visitor.browser || visitor.os,
    country,
    visitor.referrer && visitor.referrer !== 'Direct' ? `from ${visitor.referrer}` : visitor.referrer ? 'came directly' : '',
  ].filter(Boolean).join(' · ')
}

const getInitials = (name: string) =>
  name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toUpperCase()).join('') || '?'

const playOrderChime = () => {
  try {
    const audio = new AudioContext()
    ;[880, 1175].forEach((frequency, index) => {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      tone.frequency.value = frequency
      volume.gain.value = 0.15
      tone.connect(volume).connect(audio.destination)
      tone.start(audio.currentTime + index * 0.18)
      tone.stop(audio.currentTime + index * 0.18 + 0.16)
    })
    window.setTimeout(() => void audio.close(), 1000)
  } catch (error) {
    console.warn('Could not play the new order sound.', error)
  }
}

const isDashboardDemoOrder = (order: Order) =>
  order.source_reference?.startsWith('sayara-dashboard-demo-v1/') ?? false

const getCartLineItems = (cart: StoreCart) => {
  if (!Array.isArray(cart.items)) return []
  return cart.items.flatMap((item) => {
    if (typeof item !== 'object' || item === null || Array.isArray(item)) return []
    const productId = item.product_id
    const quantity = item.quantity
    return typeof productId === 'string' &&
      typeof quantity === 'number' &&
      Number.isInteger(quantity) &&
      quantity > 0
      ? [{ productId, quantity }]
      : []
  })
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character] ?? character)

export function AdminPage({
  storeSlug,
  publicStore,
  onNavigate,
  onCatalogChanged,
  onStoreChanged,
}: AdminPageProps) {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const knownOrderIds = useRef<Set<string> | null>(null)
  const [pushState, setPushState] = useState<PushState>('unsupported')
  const [emailInput, setEmailInput] = useState('')
  const [passwordInput, setPasswordInput] = useState('')
  const [signingIn, setSigningIn] = useState(false)

  const [adminStore, setAdminStore] = useState<Store | null>(publicStore)
  const [membership, setMembership] = useState<StoreMember | null>(null)
  const [accessChecked, setAccessChecked] = useState(false)

  const [activeTab, setActiveTab] = useState<AdminTab>('overview')
  const [inventoryView, setInventoryView] = useState<InventoryView>('all')
  const [paymentView, setPaymentView] = useState<PaymentView>('outstanding')
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 900,
  )
  const [adminSearch, setAdminSearch] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [darkMode, setDarkMode] = useState(
    () => typeof window !== 'undefined' && window.localStorage.getItem('sayara-admin-theme') === 'dark',
  )
  const [loadingData, setLoadingData] = useState(false)
  const [overviewTable, setOverviewTable] = useState<OverviewTable>('orders')
  const [activityPeriod, setActivityPeriod] = useState<OverviewPeriod>('7days')
  const [ordersPageView, setOrdersPageView] = useState<OrdersPageView>('orders')
  const [ordersPageSearch, setOrdersPageSearch] = useState('')
  const [ordersDateMode, setOrdersDateMode] = useState<OrderDateMode>('today')
  const [ordersDateFrom, setOrdersDateFrom] = useState('')
  const [ordersDateTo, setOrdersDateTo] = useState('')
  const [errorMessage, setErrorMessage] = useState('')
  const [confirmAction, confirmDialog] = useConfirmDialog()
  const [notify, toastElement] = useToasts()
  const [celebrationBurst, setCelebrationBurst] = useState(0)
  /** Set just before a status message, to offer Undo in its notification. */
  const pendingUndo = useRef<(() => void) | undefined>(undefined)

  /** Shows a short notification for a finished action, with Undo when one was prepared. */
  const announce = useCallback((message: string) => {
    notify(message, { undo: pendingUndo.current })
    pendingUndo.current = undefined
  }, [notify])

  const [products, setProducts] = useState<Product[]>([])
  const [productCategories, setProductCategories] = useState<ProductCategory[]>([])
  const [productImages, setProductImages] = useState<ProductImage[]>([])
  const [savedCarts, setSavedCarts] = useState<StoreCart[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [orderItems, setOrderItems] = useState<OrderItem[]>([])
  const [orderEvents, setOrderEvents] = useState<OrderEvent[]>([])
  const [productRequests, setProductRequests] = useState<ProductRequest[]>([])
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<StoreExpense[]>([])
  const [policies, setPolicies] = useState<StorePolicy[]>([])
  const [customerAccounts, setCustomerAccounts] = useState<StoreCustomer[]>([])
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([])
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([])
  const [deliveryMethods, setDeliveryMethods] = useState<DeliveryMethod[]>([])
  const [reviews, setReviews] = useState<ProductReview[]>([])
  const [reviewFilter, setReviewFilter] = useState<'pending' | 'published' | 'all'>('pending')
  const [inventorySearch, setInventorySearch] = useState('')
  const [productSearch, setProductSearch] = useState('')
  const [productPageFilter, setProductPageFilter] = useState<ProductPageFilter>('active')
  const [restockSearch, setRestockSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [restockThreshold, setRestockThreshold] = useState('5')

  // Product create and edit forms
  const [addProductOpen, setAddProductOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [adjustingStockProduct, setAdjustingStockProduct] = useState<Product | null>(null)
  const [stockAdjustment, setStockAdjustment] = useState('1')
  const [newProductName, setNewProductName] = useState('')
  const [newProductCategoryId, setNewProductCategoryId] = useState('')
  const [newProductPrice, setNewProductPrice] = useState('')
  const [newProductDiscount, setNewProductDiscount] = useState('0')
  const [newProductMinimumDiscount, setNewProductMinimumDiscount] = useState('0')
  const [newProductMaximumDiscount, setNewProductMaximumDiscount] = useState('100')
  const [newProductStock, setNewProductStock] = useState('0')
  const [newProductDesc, setNewProductDesc] = useState('')
  const [newSupplierPhone, setNewSupplierPhone] = useState('')
  const [newSupplierEmail, setNewSupplierEmail] = useState('')
  const [newProductFiles, setNewProductFiles] = useState<File[]>([])
  const [odinBusy, setOdinBusy] = useState<'' | 'new' | 'edit'>('')
  const [editingProductFiles, setEditingProductFiles] = useState<File[]>([])
  const [editingProductDiscount, setEditingProductDiscount] = useState('0')
  const [categoryManagerOpen, setCategoryManagerOpen] = useState(false)
  const [categoryNameInput, setCategoryNameInput] = useState('')
  const [busyAction, setBusyAction] = useState('')
  const [stockReason, setStockReason] = useState<'adjustment' | 'purchase'>('adjustment')
  const [stockNote, setStockNote] = useState('Admin stock adjustment')

  // Payment create form
  const [payOrderId, setPayOrderId] = useState('')
  const [payMethod, setPayMethod] = useState<Payment['method']>('mpesa')
  const [payStatus, setPayStatus] = useState<Payment['status']>('received')
  const [payAmount, setPayAmount] = useState('')
  const [payRef, setPayRef] = useState('')
  const [payNotes, setPayNotes] = useState('')
  const [paymentFormOpen, setPaymentFormOpen] = useState(false)
  const [productRequestFormOpen, setProductRequestFormOpen] = useState(false)
  const [requestProductName, setRequestProductName] = useState('')
  const [requestCustomerName, setRequestCustomerName] = useState('')
  const [requestCustomerEmail, setRequestCustomerEmail] = useState('')
  const [requestCustomerPhone, setRequestCustomerPhone] = useState('')
  const [requestQuantity, setRequestQuantity] = useState('1')
  const [requestSource, setRequestSource] = useState<ProductRequest['source']>('whatsapp')
  const [requestNotes, setRequestNotes] = useState('')
  const [viewingOrder, setViewingOrder] = useState<Order | null>(null)
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [editCustomerName, setEditCustomerName] = useState('')
  const [editCustomerPhone, setEditCustomerPhone] = useState('')
  const [editCustomerEmail, setEditCustomerEmail] = useState('')
  const [editDeliveryTown, setEditDeliveryTown] = useState('')
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('')
  const [editDeliveryInstructions, setEditDeliveryInstructions] = useState('')
  const [editDeliveryFee, setEditDeliveryFee] = useState('0')
  const [editTracking, setEditTracking] = useState({ carrier: '', number: '', url: '' })

  // Expense create form
  const [expDesc, setExpDesc] = useState('')
  const [expenseView, setExpenseView] = useState<'record' | 'history'>('record')
  const [expCategory, setExpCategory] = useState('inventory')
  const [expAmount, setExpAmount] = useState('')
  const [expDate, setExpDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [expRef, setExpRef] = useState('')

  // Policy editor state
  const [policyType, setPolicyType] = useState<StorePolicy['policy_type']>('privacy')
  const [policyLocale, setPolicyLocale] = useState<'en' | 'sw'>('en')
  const [policyTitle, setPolicyTitle] = useState('')
  const [policyBody, setPolicyBody] = useState('')
  const [policyPublished, setPolicyPublished] = useState(true)

  const [storeNameInput, setStoreNameInput] = useState('')
  const [logoTextInput, setLogoTextInput] = useState('')
  const [logoMainFontInput, setLogoMainFontInput] = useState<'Sora' | 'Inter'>('Sora')
  const [logoSubtextInput, setLogoSubtextInput] = useState('')
  const [logoSubtextFontInput, setLogoSubtextFontInput] = useState<'Sora' | 'Inter'>('Inter')
  const [logoUrlInput, setLogoUrlInput] = useState('')
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [whatsappInput, setWhatsappInput] = useState('')
  const [emailInputSettings, setEmailInputSettings] = useState('')
  const [ownerPhoneInput, setOwnerPhoneInput] = useState('')
  const [ownerEmailInput, setOwnerEmailInput] = useState('')
  const [instagramInput, setInstagramInput] = useState('')
  const [tiktokInput, setTiktokInput] = useState('')
  const [facebookInput, setFacebookInput] = useState('')
  const [pinterestInput, setPinterestInput] = useState('')
  const [mpesaTypeInput, setMpesaTypeInput] = useState<'till' | 'paybill'>('till')
  const [mpesaNumberInput, setMpesaNumberInput] = useState('')
  const [mpesaNameInput, setMpesaNameInput] = useState('')
  const [freeDeliveryInput, setFreeDeliveryInput] = useState('')
  const [paletteInput, setPaletteInput] = useState<ThemeId>(defaultThemeId)
  const [currencyCodeInput, setCurrencyCodeInput] = useState('KES')
  const [shopIdentityEditing, setShopIdentityEditing] = useState(false)
  const [zoneNameInput, setZoneNameInput] = useState('')
  const [zoneRegionInput, setZoneRegionInput] = useState('')
  const [zoneFeeInput, setZoneFeeInput] = useState('0')
  const [zoneMinimumFeeInput, setZoneMinimumFeeInput] = useState('0')
  const [zoneMaximumFeeInput, setZoneMaximumFeeInput] = useState('0')
  const [zoneDaysMinInput, setZoneDaysMinInput] = useState('')
  const [zoneDaysMaxInput, setZoneDaysMaxInput] = useState('')

  useEffect(() => {
    const client = supabase
    if (!client) {
      setAuthLoading(false)
      return
    }

    let mounted = true
    void client.auth.getSession().then(({ data, error }) => {
      if (!mounted) return
      if (error) setAuthError(error.message)
      setSession(data.session ?? null)
      setAuthLoading(false)
    })

    const { data: listener } = client.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return
      setSession(nextSession)
      setAuthLoading(false)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  const resetPaymentSettings = useCallback((settings: { [key: string]: Json | undefined }) => {
    setMpesaTypeInput(settings.mpesa_type === 'paybill' ? 'paybill' : 'till')
    setMpesaNumberInput(typeof settings.mpesa_number === 'string' ? settings.mpesa_number : '')
    setMpesaNameInput(typeof settings.mpesa_name === 'string' ? settings.mpesa_name : '')
    const threshold = settings.free_delivery_threshold
    setFreeDeliveryInput(typeof threshold === 'number' && threshold > 0 ? String(threshold) : '')
  }, [])

  const verifyMembershipAndStore = useCallback(async () => {
    const client = supabase
    if (!client || !session?.user) {
      setMembership(null)
      setAccessChecked(true)
      return
    }

    setAccessChecked(false)
    setErrorMessage('')
    try {
      let targetStore = publicStore
      if (!targetStore && storeSlug) {
        const { data: storeRow, error: storeErr } = await client
          .from('stores')
          .select('*')
          .eq('slug', storeSlug)
          .maybeSingle()
        if (storeErr) throw storeErr
        targetStore = storeRow
      }

      if (!targetStore) {
        const { data: memberStores, error: msErr } = await client
          .from('store_members')
          .select('store_id')
          .eq('user_id', session.user.id)
          .eq('status', 'active')
          .limit(1)
        if (msErr) throw msErr
        const firstStoreId = memberStores?.[0]?.store_id
        if (firstStoreId) {
          const { data: fallbackStore } = await client
            .from('stores')
            .select('*')
            .eq('id', firstStoreId)
            .maybeSingle()
          targetStore = fallbackStore
        }
      }

      setAdminStore(targetStore ?? null)

      if (!targetStore) {
        setMembership(null)
        setAccessChecked(true)
        return
      }

      const { data: memberRow, error: memberErr } = await client
        .from('store_members')
        .select('*')
        .eq('store_id', targetStore.id)
        .eq('user_id', session.user.id)
        .eq('status', 'active')
        .maybeSingle()

      if (memberErr) throw memberErr
      setMembership(memberRow ?? null)
    } catch (err) {
      setErrorMessage(getErrorText(err))
      setMembership(null)
    } finally {
      setAccessChecked(true)
    }
  }, [publicStore, session, storeSlug])

  useEffect(() => {
    void verifyMembershipAndStore()
  }, [verifyMembershipAndStore])

  const announceNewOrders = useCallback((latest: Order[]) => {
    const known = knownOrderIds.current
    const placed = latest.filter((order) => order.status !== 'draft')
    knownOrderIds.current = new Set(placed.map((order) => order.id))
    if (!known) return
    const fresh = placed.filter((order) => !known.has(order.id) && order.order_source === 'web')
    if (fresh.length === 0) return
    playOrderChime()
    setCelebrationBurst(Date.now())
    notify(
      fresh.length === 1
        ? `New order ${getOrderRef(fresh[0])} from ${fresh[0].customer_name}: ${formatCurrency(Number(fresh[0].total_amount), fresh[0].currency_code)}!`
        : `${fresh.length} new orders just came in!`,
      { tone: 'celebrate' },
    )
  }, [notify])

  // Refreshes only order data, so forms being edited elsewhere are left alone.
  const refreshOrders = useCallback(async () => {
    const client = supabase
    if (!client || !adminStore || !membership) return
    const [orderRes, itemRes, eventRes, paymentRes] = await Promise.all([
      client.from('orders').select('*').eq('store_id', adminStore.id).order('created_at', { ascending: false }),
      client.from('order_items').select('*').eq('store_id', adminStore.id).order('created_at', { ascending: true }),
      client.from('order_events').select('*').eq('store_id', adminStore.id).order('created_at', { ascending: false }).limit(100),
      client.from('payments').select('*').eq('store_id', adminStore.id).order('created_at', { ascending: false }),
    ])
    const error = orderRes.error || itemRes.error || eventRes.error || paymentRes.error
    if (error) {
      console.error('Could not refresh orders.', error)
      return
    }
    setOrders(orderRes.data ?? [])
    setOrderItems(itemRes.data ?? [])
    setOrderEvents(eventRes.data ?? [])
    setPayments(paymentRes.data ?? [])
    announceNewOrders(orderRes.data ?? [])
  }, [adminStore, announceNewOrders, membership])

  useEffect(() => {
    const client = supabase
    if (!client || !adminStore || !membership) return
    let timer = 0
    const scheduleRefresh = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void refreshOrders(), 400)
    }
    const channel = client
      .channel(`admin-orders-${adminStore.id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `store_id=eq.${adminStore.id}` },
        scheduleRefresh,
      )
      .subscribe()
    // Covers dropped connections and phones waking from sleep.
    const poll = window.setInterval(scheduleRefresh, 60_000)
    window.addEventListener('focus', scheduleRefresh)
    return () => {
      window.clearTimeout(timer)
      window.clearInterval(poll)
      window.removeEventListener('focus', scheduleRefresh)
      void client.removeChannel(channel)
    }
  }, [adminStore, membership, refreshOrders])

  useEffect(() => {
    if (membership) void getPushState().then(setPushState)
  }, [membership])

  const handleEnablePush = async () => {
    if (!adminStore || !session?.user) return
    setBusyAction('enable-push')
    setErrorMessage('')
    try {
      await enablePush(adminStore.id, session.user.id)
      announce('Order alerts are on for this device.')
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setPushState(await getPushState())
      setBusyAction('')
    }
  }

  const loadAdminData = useCallback(async () => {
    const client = supabase
    if (!client || !adminStore || !membership) return

    setLoadingData(true)
    setErrorMessage('')
    try {
      const [
        prodRes,
        categoryRes,
        productImageRes,
        cartRes,
        ordRes,
        itemRes,
        eventRes,
        inventoryRes,
        payRes,
        expRes,
        polRes,
        subRes,
        zoneRes,
        deliveryMethodRes,
        reviewRes,
        requestRes,
        accountRes,
      ] = await Promise.all([
        client
          .from('products')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        client
          .from('product_categories')
          .select('*')
          .eq('store_id', adminStore.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
        client
          .from('product_images')
          .select('*')
          .eq('store_id', adminStore.id)
          .eq('image_type', 'gallery')
          .order('sort_order', { ascending: true }),
        client
          .from('store_carts')
          .select('*')
          .eq('store_id', adminStore.id)
          .eq('status', 'active')
          .order('updated_at', { ascending: false })
          .limit(300),
        client
          .from('orders')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false }),
        client
          .from('order_items')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: true }),
        client
          .from('order_events')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(100),
        client
          .from('inventory_movements')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(200),
        client
          .from('payments')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false }),
        client
          .from('store_expenses')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('expense_date', { ascending: false }),
        client
          .from('store_policies')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('policy_type', { ascending: true }),
        client
          .from('newsletter_subscribers')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('subscribed_at', { ascending: false })
          .limit(200),
        client
          .from('delivery_zones')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('region', { ascending: true }),
        client
          .from('delivery_methods')
          .select('*')
          .eq('store_id', adminStore.id)
          .eq('is_active', true)
          .order('sort_order', { ascending: true }),
        client
          .from('product_reviews')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(300),
        client
          .from('product_requests')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(300),
        client
          .from('store_customers')
          .select('id,store_id,user_id,full_name,username,email,phone,location,created_at')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(1000),
      ])

      if (prodRes.error) throw prodRes.error
      if (ordRes.error) throw ordRes.error
      if (itemRes.error) throw itemRes.error
      if (eventRes.error) throw eventRes.error
      if (polRes.error) throw polRes.error

      setProducts(prodRes.data ?? [])
      setProductCategories(categoryRes.data ?? [])
      setProductImages(productImageRes.data ?? [])
      setSavedCarts(cartRes.data ?? [])
      setOrders(ordRes.data ?? [])
      announceNewOrders(ordRes.data ?? [])
      setOrderItems(itemRes.data ?? [])
      setOrderEvents(eventRes.data ?? [])
      setPolicies(polRes.data ?? [])

      const missingMigrationErrors: string[] = []
      if (categoryRes.error) {
        missingMigrationErrors.push(`product_categories: ${categoryRes.error.message}`)
      }
      if (productImageRes.error) {
        missingMigrationErrors.push(`product_images: ${productImageRes.error.message}`)
      }
      if (cartRes.error) {
        missingMigrationErrors.push(
          cartRes.error.message.includes('schema cache') || cartRes.error.message.includes('does not exist')
            ? 'Saved cart syncing is not installed. Apply 20261210130000_add_admin_catalog_and_saved_carts.sql.'
            : `store_carts: ${cartRes.error.message}`,
        )
      }
      if (inventoryRes.error) {
        missingMigrationErrors.push(`inventory_movements: ${inventoryRes.error.message}`)
        setInventoryMovements([])
      } else {
        setInventoryMovements(inventoryRes.data ?? [])
      }

      if (payRes.error) {
        missingMigrationErrors.push(`payments: ${payRes.error.message}`)
        setPayments([])
      } else {
        setPayments(payRes.data ?? [])
      }

      if (expRes.error) {
        missingMigrationErrors.push(`store_expenses: ${expRes.error.message}`)
        setExpenses([])
      } else {
        setExpenses(expRes.data ?? [])
      }

      if (accountRes.error) {
        missingMigrationErrors.push(`store_customers: ${accountRes.error.message}`)
        setCustomerAccounts([])
      } else {
        setCustomerAccounts((accountRes.data ?? []).filter((account) => account.user_id))
      }

      if (subRes.error) {
        missingMigrationErrors.push(`newsletter_subscribers: ${subRes.error.message}`)
        setSubscribers([])
      } else {
        setSubscribers(subRes.data ?? [])
      }

      if (zoneRes.error) {
        missingMigrationErrors.push(`delivery_zones: ${zoneRes.error.message}`)
        setDeliveryZones([])
      } else {
        setDeliveryZones(zoneRes.data ?? [])
      }

      if (deliveryMethodRes.error) {
        missingMigrationErrors.push(`delivery_methods: ${deliveryMethodRes.error.message}`)
        setDeliveryMethods([])
      } else {
        setDeliveryMethods(deliveryMethodRes.data ?? [])
      }

      if (reviewRes.error) {
        missingMigrationErrors.push(`product_reviews: ${reviewRes.error.message}`)
        setReviews([])
      } else {
        setReviews(reviewRes.data ?? [])
      }

      if (requestRes.error) {
        missingMigrationErrors.push(
          requestRes.error.message.includes('schema cache') || requestRes.error.message.includes('does not exist')
            ? 'Customer request tracking is not installed. Apply 20261210110000_add_customer_product_requests.sql in the Supabase SQL Editor.'
            : `product_requests: ${requestRes.error.message}`,
        )
        setProductRequests([])
      } else {
        setProductRequests(requestRes.data ?? [])
      }

      if (missingMigrationErrors.length > 0) {
        setErrorMessage(
          `Some admin features could not load (${missingMigrationErrors.join(' | ')}). Check that the required Supabase migrations and member access policies are applied.`,
        )
      }
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setLoadingData(false)
    }
  }, [adminStore, announceNewOrders, membership])

  useEffect(() => {
    if (membership && adminStore) {
      void loadAdminData()
    }
  }, [adminStore, loadAdminData, membership])

  useEffect(() => {
    const existing = policies.find(
      (p) => p.policy_type === policyType && p.locale === policyLocale,
    )
    if (existing) {
      setPolicyTitle(existing.title)
      setPolicyBody(existing.body)
      setPolicyPublished(existing.is_published)
    } else {
      setPolicyTitle('')
      setPolicyBody('')
      setPolicyPublished(true)
    }
  }, [policies, policyLocale, policyType])

  useEffect(() => {
    if (!adminStore) return
    const settings =
      typeof adminStore.settings === 'object' &&
      adminStore.settings !== null &&
      !Array.isArray(adminStore.settings)
        ? adminStore.settings
        : {}
    const themePalette = settings.theme_palette
    setStoreNameInput(adminStore.name)
    setLogoTextInput(adminStore.logo_text)
    setLogoSubtextInput(adminStore.logo_subtext)
    setLogoUrlInput(adminStore.logo_url ?? '')
    setLogoFile(null)
    setLogoMainFontInput(settings.logo_main_font === 'Inter' ? 'Inter' : 'Sora')
    setLogoSubtextFontInput(settings.logo_subtext_font === 'Sora' ? 'Sora' : 'Inter')
    setWhatsappInput(adminStore.whatsapp_phone ?? '')
    setEmailInputSettings(adminStore.contact_email ?? '')
    setOwnerPhoneInput(typeof settings.owner_phone === 'string' ? settings.owner_phone : adminStore.phone ?? '')
    setOwnerEmailInput(typeof settings.owner_email === 'string' ? settings.owner_email : '')
    setInstagramInput(adminStore.instagram_url ?? '')
    setTiktokInput(adminStore.tiktok_url ?? '')
    setFacebookInput(adminStore.facebook_url ?? '')
    setPinterestInput(adminStore.pinterest_url ?? '')
    resetPaymentSettings(settings)
    setPaletteInput(isThemeId(themePalette) ? themePalette : defaultThemeId)
    setCurrencyCodeInput(adminStore.currency_code || 'KES')
  }, [adminStore, resetPaymentSettings])

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) {
      setAuthError(supabaseConfigurationError || 'Supabase Auth is not configured.')
      return
    }
    setAuthError('')
    setSigningIn(true)
    try {
      const normalized = emailInput.trim().toLowerCase()
      const { error } = await supabase.auth.signInWithPassword({
        email: normalized,
        password: passwordInput,
      })
      if (error) throw error
      setPasswordInput('')
    } catch (err) {
      setAuthError(getErrorText(err))
    } finally {
      setSigningIn(false)
    }
  }

  const handleSignOut = async () => {
    if (!supabase) return
    try {
      await disablePush()
    } catch (error) {
      console.error('Could not turn off order alerts on this device.', error)
    }
    await supabase.auth.signOut()
    knownOrderIds.current = null
    setMembership(null)
    setErrorMessage('')
  }

  const adminSearchResults = useMemo(() => {
    const query = adminSearch.trim().toLowerCase()
    if (!query) return []

    return [
      ...orders
        .filter((order) =>
          [order.order_number, order.customer_name, order.customer_email, order.customer_phone, order.id]
            .some((value) => value?.toLowerCase().includes(query)),
        )
        .slice(0, 4)
        .map((order) => ({
          id: order.id,
          label: order.customer_name,
          detail: `Order #${getOrderRef(order)}`,
          tab: 'orders' as AdminTab,
          order,
        })),
      ...products
        .filter((product) => product.name.toLowerCase().includes(query))
        .slice(0, 3)
        .map((product) => ({
          id: product.id,
          label: product.name,
          detail: 'Product',
          tab: 'products' as AdminTab,
          order: null,
        })),
    ].slice(0, 7)
  }, [adminSearch, orders, products])

  const selectAdminSearchResult = (result: (typeof adminSearchResults)[number]) => {
    setActiveTab(result.tab)
    if (result.order) setViewingOrder(result.order)
    setAdminSearch('')
    setSearchOpen(false)
  }

  const toggleAdminTheme = () => {
    const nextTheme = !darkMode
    setDarkMode(nextTheme)
    window.localStorage.setItem('sayara-admin-theme', nextTheme ? 'dark' : 'light')
  }

  const isSidebarTabActive = (tab: AdminTab) => {
    if (tab === 'products') return ['products', 'inventory'].includes(activeTab)
    if (tab === 'website') return ['website', 'settings'].includes(activeTab)
    return activeTab === tab
  }

  const getProductImageStoragePath = (imageUrl: string) => {
    try {
      const marker = '/storage/v1/object/public/sayara-product-images/'
      const pathname = new URL(imageUrl).pathname
      const markerIndex = pathname.indexOf(marker)
      return markerIndex < 0 ? null : decodeURIComponent(pathname.slice(markerIndex + marker.length))
    } catch {
      return null
    }
  }

  const getStoreAssetPath = (assetUrl: string, storeId: string) => {
    try {
      const marker = '/storage/v1/object/public/sayara-store-assets/'
      const pathname = new URL(assetUrl).pathname
      const markerIndex = pathname.indexOf(marker)
      if (markerIndex < 0) return null
      const path = decodeURIComponent(pathname.slice(markerIndex + marker.length))
      return path.startsWith(`${storeId}/`) ? path : null
    } catch {
      return null
    }
  }

  const removeProductImageFiles = async (imageUrls: string[]) => {
    if (!supabase) return
    const paths = imageUrls
      .map(getProductImageStoragePath)
      .filter((path): path is string => Boolean(path))
    if (!paths.length) return
    const { error } = await supabase.storage.from('sayara-product-images').remove(paths)
    if (error) throw error
  }

  const uploadProductImages = async (files: File[], productId: string) => {
    if (!supabase || !adminStore) throw new Error('Supabase is not configured for image uploads.')
    if (files.length < 1 || files.length > 5) throw new Error('Choose between one and five product images.')
    const uploaded: Array<{ path: string; url: string }> = []
    try {
      for (const file of files) {
        if (!file.type.startsWith('image/') || file.size > 5 * 1024 * 1024) {
          throw new Error(`${file.name} must be an image no larger than 5 MB.`)
        }
        const safeName = file.name.toLowerCase().replace(/[^a-z0-9._-]+/g, '-')
        const path = `${adminStore.id}/${productId}/${window.crypto.randomUUID()}-${safeName}`
        const { error } = await supabase.storage
          .from('sayara-product-images')
          .upload(path, file, { cacheControl: '31536000', contentType: file.type, upsert: false })
        if (error) throw error
        const { data } = supabase.storage.from('sayara-product-images').getPublicUrl(path)
        uploaded.push({ path, url: data.publicUrl })
      }
      return uploaded
    } catch (error) {
      if (uploaded.length) {
        const { error: cleanupError } = await supabase.storage
          .from('sayara-product-images')
          .remove(uploaded.map((item) => item.path))
        if (cleanupError) {
          throw new Error(`${getErrorText(error)} Image cleanup also failed: ${cleanupError.message}`)
        }
      }
      throw error
    }
  }

  const handleCreateCategory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    const name = categoryNameInput.trim()
    const slug = name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    if (!name || !slug) {
      setErrorMessage('Enter a category name containing letters or numbers.')
      return
    }
    setBusyAction('create-product-category')
    setErrorMessage('')
    try {
      const { data, error } = await supabase
        .from('product_categories')
        .insert({ store_id: adminStore.id, name, slug, sort_order: productCategories.length })
        .select('*')
        .single()
      if (error) throw error
      setProductCategories((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)))
      setNewProductCategoryId(data.id)
      setCategoryNameInput('')
      setCategoryManagerOpen(false)
      announce(`Added category "${data.name}".`)
    } catch (error) {
      setErrorMessage(getErrorText(error))
    } finally {
      setBusyAction('')
    }
  }

  const handleDeleteCategory = async (category: { id: string; name: string }, productCount: number) => {
    if (!supabase || !adminStore) return
    if (productCount > 0) {
      setErrorMessage(`"${category.name}" still has ${productCount} ${productCount === 1 ? 'product' : 'products'}. Move ${productCount === 1 ? 'it' : 'them'} to another category first, then delete it.`)
      return
    }
    const confirmed = await confirmAction({
      title: `Delete the category “${category.name}”?`,
      body: 'No products use it. This cannot be undone.',
      confirmLabel: 'Delete category',
      danger: true,
    })
    if (!confirmed) return
    setBusyAction(`delete-category-${category.id}`)
    setErrorMessage('')
    try {
      const { data: rows, error } = await supabase
        .from('product_categories')
        .delete()
        .eq('id', category.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      requireRows(rows, 'deleted')
      setProductCategories((current) => current.filter((item) => item.id !== category.id))
      announce(`Deleted category "${category.name}".`)
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(`Category was not deleted: ${getErrorText(err)}`)
    } finally {
      setBusyAction('')
    }
  }

  const findCategory = (name: string) =>
    productCategories.find((category) => category.name.trim().toLowerCase() === name.trim().toLowerCase())

  /** Odin AI drafts the name, description and category from the photos; the admin checks it before saving. */
  const writeWithOdin = async (target: 'new' | 'edit') => {
    if (!adminStore || odinBusy) return
    setOdinBusy(target)
    setErrorMessage('')
    try {
      const draft = await askOdin({
        storeId: adminStore.id,
        files: target === 'new' ? newProductFiles : editingProductFiles,
        imageUrl: target === 'edit' ? editingProduct?.image_url : null,
        name: target === 'new' ? newProductName : editingProduct?.name,
        categories: productCategories.map((category) => category.name),
      })
      const category = findCategory(draft.category)
      if (target === 'new') {
        setNewProductName(draft.name)
        setNewProductDesc(draft.description)
        if (category) setNewProductCategoryId(category.id)
      } else {
        setEditingProduct((current) => current && {
          ...current,
          name: draft.name,
          description: draft.description,
          ...(category ? { category_id: category.id, product_type: category.name } : {}),
        })
      }
      announce('Odin wrote a draft. Check it, change anything you like, then save.')
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setOdinBusy('')
    }
  }

  const handleCreateProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user) return
    const category = productCategories.find((item) => item.id === newProductCategoryId)
    const price = Number(newProductPrice)
    const discount = Number(newProductDiscount)
    const minimumDiscount = Number(newProductMinimumDiscount)
    const maximumDiscount = Number(newProductMaximumDiscount)
    const initialStock = Number.parseInt(newProductStock, 10)
    if (
      !newProductName.trim() ||
      !category ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isFinite(discount) ||
      discount < 0 ||
      discount > 100 ||
      !Number.isFinite(minimumDiscount) ||
      minimumDiscount < 0 ||
      minimumDiscount > 100 ||
      !Number.isFinite(maximumDiscount) ||
      maximumDiscount < minimumDiscount ||
      maximumDiscount > 100 ||
      discount < minimumDiscount ||
      discount > maximumDiscount ||
      !Number.isInteger(initialStock) ||
      initialStock < 0 ||
      newProductFiles.length < 1 ||
      newProductFiles.length > 5
    ) {
      setErrorMessage('Enter a product name, choose a database category, set valid prices and discount limits, enter whole-number stock, and upload one to five images.')
      return
    }
    const productId = window.crypto.randomUUID()
    const finalPrice = Math.round(price * (1 - discount / 100) * 100) / 100
    let uploadedImages: Array<{ path: string; url: string }> = []
    let insertedProductId = ''
    setBusyAction('create-product')
    setErrorMessage('')
    try {
      uploadedImages = await uploadProductImages(newProductFiles, productId)
      const { data: created, error: insertErr } = await supabase
        .from('products')
        .insert({
          id: productId,
          store_id: adminStore.id,
          name: newProductName.trim(),
          product_type: category.name,
          category_id: category.id,
          description: newProductDesc.trim(),
          base_price: price,
          final_price: finalPrice,
          minimum_discount_percent: minimumDiscount,
          maximum_discount_percent: maximumDiscount,
          stock_count: 0,
          restock_url: null,
          image_url: uploadedImages[0].url,
          supplier_phone: newSupplierPhone.trim() || null,
          supplier_email: newSupplierEmail.trim() || null,
          is_active: true,
          is_featured: false,
          is_test_data: adminStore.is_test_store,
          sort_order: products.length + 1,
        })
        .select('*')
        .single()

      if (insertErr) throw insertErr
      insertedProductId = created.id

      if (uploadedImages.length > 1) {
        const { error: galleryError } = await supabase.from('product_images').insert(
          uploadedImages.slice(1).map((image, index) => ({
            store_id: adminStore.id,
            product_id: created.id,
            image_url: image.url,
            alt_text: `${created.name} product image ${index + 2}`,
            image_type: 'gallery' as const,
            sort_order: index,
          })),
        )
        if (galleryError) throw galleryError
      }

      if (Number.isInteger(initialStock) && initialStock > 0) {
        const { error: movErr } = await supabase.from('inventory_movements').insert({
          store_id: adminStore.id,
          product_id: created.id,
          quantity_change: initialStock,
          reason: 'initial_stock',
          note: 'Initial stock from admin dashboard',
          created_by: session.user.id,
        })
        if (movErr) throw movErr
      }

      setNewProductName('')
      setNewProductPrice('')
      setNewProductDiscount('0')
      setNewProductMinimumDiscount('0')
      setNewProductMaximumDiscount('100')
      setNewProductStock('0')
      setNewProductDesc('')
      setNewSupplierPhone('')
      setNewSupplierEmail('')
      setNewProductFiles([])
      setNewProductCategoryId('')
      setAddProductOpen(false)
      announce(`Product "${created.name}" was added to the database.`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      let message = getErrorText(err)
      if (insertedProductId) {
        const { error: rollbackError } = await supabase
          .from('products')
          .delete()
          .eq('id', insertedProductId)
          .eq('store_id', adminStore.id)
        if (rollbackError) message += ` Product rollback failed: ${rollbackError.message}`
      }
      if (uploadedImages.length) {
        const { error: cleanupError } = await supabase.storage
          .from('sayara-product-images')
          .remove(uploadedImages.map((image) => image.path))
        if (cleanupError) message += ` Image cleanup failed: ${cleanupError.message}`
      }
      setErrorMessage(`Product was not fully saved: ${message}`)
    } finally {
      setBusyAction('')
    }
  }

  const adjustProductStock = async (
    product: Product,
    adjustment: string,
    reason: 'adjustment' | 'purchase' = stockReason,
    note = stockNote,
  ) => {
    if (!supabase || !adminStore || !session?.user) return
    const delta = Number.parseInt(adjustment, 10)
    if (!Number.isInteger(delta) || delta === 0) {
      setErrorMessage('Enter a non-zero integer stock change (e.g. 5 or -2).')
      return
    }
    if (product.stock_count + delta < 0) {
      setErrorMessage('Stock cannot be reduced below zero.')
      return
    }
    if (reason === 'purchase' && delta < 0) {
      setErrorMessage('A received stock purchase must increase stock.')
      return
    }
    setBusyAction(`stock-${product.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase.from('inventory_movements').insert({
        store_id: adminStore.id,
        product_id: product.id,
        quantity_change: delta,
        reason: reason === 'purchase' ? 'purchase' : delta > 0 ? 'restock' : 'adjustment',
        note: note.trim() || null,
        created_by: session.user.id,
      })
      if (error) throw error
      setAdjustingStockProduct(null)
      setStockAdjustment('1')
      setStockReason('adjustment')
      setStockNote('Admin stock adjustment')
      announce(`Updated stock for "${product.name}".`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const openProductEditor = (product: Product) => {
    setEditingProduct(product)
    setEditingProductFiles([])
    setEditingProductDiscount(
      product.base_price > 0
        ? String(Math.max(0, Math.round((1 - product.final_price / product.base_price) * 100)))
        : '0',
    )
  }

  const handleUpdateProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !editingProduct) return
    const category = productCategories.find((item) => item.id === editingProduct.category_id) ??
      productCategories.find((item) => item.name === editingProduct.product_type)
    const discount = Number(editingProductDiscount)
    if (
      !editingProduct.name.trim() ||
      !category ||
      !Number.isFinite(editingProduct.base_price) ||
      editingProduct.base_price < 0 ||
      !Number.isFinite(discount) ||
      editingProduct.minimum_discount_percent < 0 ||
      editingProduct.maximum_discount_percent > 100 ||
      editingProduct.minimum_discount_percent > editingProduct.maximum_discount_percent ||
      discount < editingProduct.minimum_discount_percent ||
      discount > editingProduct.maximum_discount_percent ||
      editingProductFiles.length > 5
    ) {
      setErrorMessage('Enter a product name, select a database category, and keep the discount within the configured minimum and maximum.')
      return
    }

    setBusyAction(`edit-${editingProduct.id}`)
    setErrorMessage('')
    let uploadedImages: Array<{ path: string; url: string }> = []
    let galleryAdded = false
    let saved = false
    try {
      if (editingProductFiles.length > 0) {
        uploadedImages = await uploadProductImages(editingProductFiles, editingProduct.id)
        if (uploadedImages.length > 1) {
          const { error: galleryError } = await supabase.from('product_images').insert(
            uploadedImages.slice(1).map((image, index) => ({
              store_id: adminStore.id,
              product_id: editingProduct.id,
              image_url: image.url,
              alt_text: `${editingProduct.name} product image ${index + 2}`,
              image_type: 'gallery' as const,
              sort_order: index,
            })),
          )
          if (galleryError) throw galleryError
          galleryAdded = true
        }
      }

      const { data: updatedRows, error } = await supabase
        .from('products')
        .update({
          name: editingProduct.name.trim(),
          product_type: category.name,
          category_id: category.id,
          description: editingProduct.description.trim(),
          base_price: editingProduct.base_price,
          final_price: Math.round(editingProduct.base_price * (1 - discount / 100) * 100) / 100,
          minimum_discount_percent: editingProduct.minimum_discount_percent,
          maximum_discount_percent: editingProduct.maximum_discount_percent,
          image_url: uploadedImages[0]?.url ?? editingProduct.image_url,
          restock_url: editingProduct.restock_url?.trim() || null,
          supplier_phone: editingProduct.supplier_phone?.trim() || null,
          supplier_email: editingProduct.supplier_email?.trim() || null,
        })
        .eq('id', editingProduct.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      requireRows(updatedRows, 'saved')
      saved = true

      if (uploadedImages.length > 0) {
        const oldGallery = productImages.filter((image) => image.product_id === editingProduct.id)
        if (oldGallery.length) {
          const { error: deleteGalleryError } = await supabase
            .from('product_images')
            .delete()
            .in('id', oldGallery.map((image) => image.id))
          if (deleteGalleryError) {
            setErrorMessage(`Product saved, but the previous gallery could not be replaced: ${deleteGalleryError.message}`)
          } else {
            try {
              await removeProductImageFiles([editingProduct.image_url, ...oldGallery.map((image) => image.image_url)])
            } catch (cleanupError) {
              setErrorMessage(`Product saved, but old image files could not be removed: ${getErrorText(cleanupError)}`)
            }
          }
        } else {
          try {
            await removeProductImageFiles([editingProduct.image_url])
          } catch (cleanupError) {
            setErrorMessage(`Product saved, but the old image file could not be removed: ${getErrorText(cleanupError)}`)
          }
        }
      }

      announce(`Product "${editingProduct.name}" was updated in the database.`)
      setEditingProduct(null)
      setEditingProductFiles([])
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      if (!saved) {
        let cleanupMessage = ''
        if (galleryAdded) {
          const { error: galleryCleanupError } = await supabase
            .from('product_images')
            .delete()
            .in('image_url', uploadedImages.slice(1).map((image) => image.url))
          if (galleryCleanupError) cleanupMessage += ` Gallery cleanup failed: ${galleryCleanupError.message}`
        }
        if (uploadedImages.length) {
          const { error: fileCleanupError } = await supabase.storage
            .from('sayara-product-images')
            .remove(uploadedImages.map((image) => image.path))
          if (fileCleanupError) cleanupMessage += ` Image cleanup failed: ${fileCleanupError.message}`
        }
        setErrorMessage(`Product was not updated: ${getErrorText(err)}${cleanupMessage}`)
      } else {
        setErrorMessage(`Product was saved, but follow-up cleanup failed: ${getErrorText(err)}`)
      }
    } finally {
      setBusyAction('')
    }
  }

  const handleArchiveProduct = async (product: Product) => {
    if (!supabase || !adminStore) return
    const confirmed = await confirmAction({
      title: `Archive “${product.name}”?`,
      body: 'It leaves the shop but stays saved here, so you can bring it back any time.',
      confirmLabel: 'Archive product',
    })
    if (!confirmed) return

    setBusyAction(`archive-${product.id}`)
    setErrorMessage('')
    try {
      const { data: rows, error } = await supabase
        .from('products')
        .update({ is_active: false, is_featured: false })
        .eq('id', product.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      requireRows(rows, 'archived')

      pendingUndo.current = () => void handleRestoreProduct(product)
      announce(`Archived “${product.name}”.`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleDeleteProduct = async (product: Product) => {
    if (!supabase || !adminStore) return
    const confirmed = await confirmAction({
      title: `Delete “${product.name}” for good?`,
      body: 'Its photos and stock history are deleted too, and this cannot be undone. Past orders keep their copy of the item.',
      confirmLabel: 'Delete permanently',
      danger: true,
    })
    if (!confirmed) return

    const oldImages = [
      product.image_url,
      ...productImages.filter((image) => image.product_id === product.id).map((image) => image.image_url),
    ]
    setBusyAction(`delete-${product.id}`)
    setErrorMessage('')
    try {
      const { data: rows, error } = await supabase
        .from('products')
        .delete()
        .eq('id', product.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      requireRows(rows, 'deleted')

      announce(`Deleted "${product.name}" from the database.`)
      try {
        await removeProductImageFiles(oldImages)
      } catch (cleanupError) {
        setErrorMessage(`Product was deleted, but image cleanup failed: ${getErrorText(cleanupError)}`)
      }
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(`Product was not deleted: ${getErrorText(err)}`)
    } finally {
      setBusyAction('')
    }
  }

  const handleRestoreProduct = async (product: Product) => {
    if (!supabase || !adminStore) return

    setBusyAction(`restore-${product.id}`)
    setErrorMessage('')
    try {
      const { data: rows, error } = await supabase
        .from('products')
        .update({ is_active: true })
        .eq('id', product.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      requireRows(rows, 'restored')

      announce(`“${product.name}” is back in the shop.`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const updateOrderStatus = async (
    order: Order,
    updates: Partial<Pick<Order, 'status' | 'delivery_status' | 'tracking_carrier' | 'tracking_number' | 'payment_method'>>,
    undoing = false,
  ): Promise<void> => {
    if (!supabase || !adminStore || !session?.user) return
    setBusyAction(`order-${order.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('orders')
        .update(updates)
        .eq('id', order.id)
        .eq('store_id', adminStore.id)
      if (error) throw error

      const statusChanged = updates.status && updates.status !== order.status
      const deliveryChanged =
        updates.delivery_status && updates.delivery_status !== order.delivery_status
      const paymentMethodChanged =
        updates.payment_method && updates.payment_method !== order.payment_method
      const events: Array<Pick<
        OrderEvent,
        'store_id' | 'order_id' | 'event_type' | 'previous_status' | 'new_status' | 'actor_type' | 'actor_user_id'
      >> = []
      if (statusChanged) {
        events.push({
          store_id: adminStore.id,
          order_id: order.id,
          event_type: 'status_changed',
          previous_status: order.status ?? null,
          new_status: updates.status ?? null,
          actor_type: 'admin',
          actor_user_id: session.user.id,
        })
      }
      if (deliveryChanged) {
        events.push({
          store_id: adminStore.id,
          order_id: order.id,
          event_type: 'delivery_status_changed',
          previous_status: order.delivery_status ?? null,
          new_status: updates.delivery_status ?? null,
          actor_type: 'admin',
          actor_user_id: session.user.id,
        })
      }
      if (paymentMethodChanged) {
        events.push({
          store_id: adminStore.id,
          order_id: order.id,
          event_type: 'payment_method_changed',
          previous_status: order.payment_method ?? null,
          new_status: updates.payment_method ?? null,
          actor_type: 'admin',
          actor_user_id: session.user.id,
        })
      }
      if (events.length) {
        const { error: eventError } = await supabase.from('order_events').insert(events)
        if (eventError) throw eventError
      }

      // Cancelling and turning a cart into an order move stock, so those are not undone from a notification.
      const canUndo = !undoing &&
        updates.status !== 'cancelled' &&
        order.status !== 'draft' &&
        order.status !== 'cancelled'
      if (canUndo) {
        const previous: typeof updates = {}
        for (const key of Object.keys(updates) as Array<keyof typeof updates>) {
          ;(previous as Record<string, unknown>)[key] = order[key]
        }
        pendingUndo.current = () => void updateOrderStatus({ ...order, ...updates } as Order, previous, true)
      }
      const ref = getOrderRef(order)
      announce(
        undoing
          ? `Order ${ref} is back as it was.`
          : updates.status === 'cancelled'
            ? `Order ${ref} cancelled. Its items are back in stock.`
            : updates.delivery_status === 'out_for_delivery'
              ? `Order ${ref} marked as shipped.`
              : updates.delivery_status === 'delivered'
                ? `Order ${ref} marked as delivered.`
                : updates.status === 'confirmed'
                  ? `Order ${ref} confirmed.`
                  : `Order ${ref} updated.`,
      )
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const openOrderEditor = (order: Order) => {
    setEditingOrder(order)
    setEditCustomerName(order.customer_name)
    setEditCustomerPhone(order.customer_phone ?? '')
    setEditCustomerEmail(order.customer_email ?? '')
    setEditDeliveryTown(order.delivery_town ?? '')
    setEditDeliveryAddress(order.delivery_address ?? '')
    setEditDeliveryInstructions(order.delivery_instructions ?? '')
    setEditDeliveryFee(String(order.delivery_fee))
    setEditTracking({
      carrier: order.tracking_carrier ?? '',
      number: order.tracking_number ?? '',
      url: order.tracking_url ?? '',
    })
  }

  const handleSaveOrderEdits = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user || !editingOrder) return
    if (!editCustomerName.trim()) {
      setErrorMessage('Customer name is required.')
      return
    }
    const deliveryFee = Number(editDeliveryFee)
    if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
      setErrorMessage('Enter a delivery fee of zero or more.')
      return
    }
    const trackingUrl = editTracking.url.trim()
    if (trackingUrl && !/^https:\/\/\S+$/i.test(trackingUrl)) {
      setErrorMessage('The live tracking link must start with https://')
      return
    }

    setBusyAction(`edit-order-${editingOrder.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('orders')
        .update({
          customer_name: editCustomerName.trim(),
          customer_phone: editCustomerPhone.trim() || null,
          customer_whatsapp: editCustomerPhone.trim() || null,
          customer_email: editCustomerEmail.trim() || null,
          delivery_town: editDeliveryTown.trim() || null,
          delivery_address: editDeliveryAddress.trim() || null,
          delivery_instructions: editDeliveryInstructions.trim() || null,
          delivery_fee: deliveryFee,
          tracking_carrier: editTracking.carrier.trim() || null,
          tracking_number: editTracking.number.trim() || null,
          tracking_url: trackingUrl || null,
          total_amount: Number(editingOrder.total_amount) - Number(editingOrder.delivery_fee) + deliveryFee,
        })
        .eq('id', editingOrder.id)
        .eq('store_id', adminStore.id)
      if (error) throw error

      const { error: eventError } = await supabase.from('order_events').insert({
        store_id: adminStore.id,
        order_id: editingOrder.id,
        event_type: 'details_updated',
        previous_status: editingOrder.status,
        new_status: editingOrder.status,
        actor_type: 'admin',
        actor_user_id: session.user.id,
        details: { updated_fields: ['customer', 'delivery'] },
      })
      if (eventError) throw eventError

      setEditingOrder(null)
      setViewingOrder(null)
      announce(`Order ${getOrderRef(editingOrder)} updated.`)
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handlePrintReceipt = (order: Order) => {
    const receiptWindow = window.open('', '_blank', 'width=760,height=760')
    if (!receiptWindow) {
      setErrorMessage('Allow pop-ups to print this receipt.')
      return
    }

    const items = orderItems.filter((item) => item.order_id === order.id)
    const itemRows = items.map((item) => `
      <tr>
        <td>${escapeHtml(item.product_name_snapshot)} × ${item.quantity}</td>
        <td>${escapeHtml(formatCurrency(Number(item.line_total), order.currency_code))}</td>
      </tr>
    `).join('')

    receiptWindow.document.write(`<!doctype html>
      <html><head><meta charset="utf-8"><title>Receipt</title>
      <style>
        body{font:15px Arial,sans-serif;color:#342c2a;margin:40px}
        h1{font-size:24px;margin-bottom:4px}p{margin:6px 0}
        table{width:100%;border-collapse:collapse;margin-top:24px}
        th,td{padding:10px 0;border-bottom:1px solid #ddd;text-align:left}
        th:last-child,td:last-child{text-align:right}
        .total{font-weight:bold;font-size:18px;text-align:right;margin-top:20px}
      </style></head><body>
      <h1>Sayara Aesthetics</h1><p>Order receipt</p>
      <p>Order: ${escapeHtml(getOrderRef(order))}</p>
      <p>Date: ${escapeHtml(new Date(order.created_at).toLocaleString())}</p>
      <p>Customer: ${escapeHtml(order.customer_name)}</p>
      <p>Phone: ${escapeHtml(order.customer_phone || '—')}</p>
      <table><thead><tr><th>Item</th><th>Amount</th></tr></thead>
      <tbody>${itemRows}</tbody></table>
      <p class="total">Total: ${escapeHtml(formatCurrency(Number(order.total_amount), order.currency_code))}</p>
      </body></html>`)
    receiptWindow.document.close()
    receiptWindow.focus()
    receiptWindow.print()
  }

  const handleEmailReceipt = (order: Order) => {
    if (!order.customer_email) {
      setErrorMessage(`Order ${getOrderRef(order)} has no customer email address.`)
      return
    }
    const items = orderItems
      .filter((item) => item.order_id === order.id)
      .map((item) =>
        `${item.product_name_snapshot} × ${item.quantity}: ${formatCurrency(Number(item.line_total), order.currency_code)}`,
      )
    const body = [
      `Receipt for order ${getOrderRef(order)}`,
      '',
      ...items,
      '',
      `Total: ${formatCurrency(Number(order.total_amount), order.currency_code)}`,
      `Date: ${new Date(order.created_at).toLocaleDateString('en-KE', { timeZone: adminStore?.timezone || 'Africa/Nairobi' })}`,
      'Sayara Aesthetics',
    ].join('\n')
    window.location.href = `mailto:${encodeURIComponent(order.customer_email)}?subject=${encodeURIComponent(`Sayara receipt ${getOrderRef(order)}`)}&body=${encodeURIComponent(body)}`
  }

  const resolveSubmittedPayment = async (payment: Payment, status: 'received' | 'failed') => {
    if (!supabase || !adminStore || !session?.user) return
    setBusyAction(`payment-${payment.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('payments')
        .update({
          status,
          received_at: status === 'received' ? new Date().toISOString() : null,
          recorded_by: session.user.id,
        })
        .eq('id', payment.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      announce(status === 'received' ? 'Payment confirmed.' : 'Payment code rejected.')
      await refreshOrders()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const openPaymentFormForOrder = (
    order?: Order,
    method: Payment['method'] = 'mpesa',
  ) => {
    setActiveTab('payments')
    setPaymentView('outstanding')
    if (order) {
      const received = payments
        .filter((payment) => payment.order_id === order.id && payment.status === 'received')
        .reduce((sum, payment) => sum + Number(payment.amount), 0)
      setPayOrderId(order.id)
      setPayAmount(String(Math.max(Number(order.total_amount) - received, 0)))
    } else {
      setPayOrderId('')
      setPayAmount('')
    }
    setPayMethod(method)
    setPayStatus('received')
    setPayRef('')
    setPayNotes('')
    setPaymentFormOpen(true)
  }

  const handleRecordPayment = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user) return
    const amount = Number(payAmount)
    const order = orders.find((candidate) => candidate.id === payOrderId)
    if (!order || !Number.isFinite(amount) || amount <= 0) {
      setErrorMessage('Select an order and enter a payment amount greater than zero.')
      return
    }
    const received = payments
      .filter((payment) => payment.order_id === order.id && payment.status === 'received')
      .reduce((sum, payment) => sum + Number(payment.amount), 0)
    const amountDue = Math.max(Number(order.total_amount) - received, 0)
    if (amount > amountDue) {
      setErrorMessage(`The amount exceeds this order's remaining balance of ${formatCurrency(amountDue, order.currency_code)}.`)
      return
    }
    setBusyAction('record-payment')
    setErrorMessage('')
    try {
      const { error } = await supabase.from('payments').insert({
        store_id: adminStore.id,
        order_id: payOrderId,
        method: payMethod,
        status: payStatus,
        amount,
        currency_code: adminStore.currency_code,
        provider_reference: payRef.trim() || null,
        received_at: payStatus === 'received' ? new Date().toISOString() : null,
        recorded_by: session.user.id,
        notes: payNotes.trim(),
      })
      if (error) throw error
      setPayAmount('')
      setPayRef('')
      setPayNotes('')
      setPaymentFormOpen(false)
      announce('Payment recorded.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleCreateProductRequest = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    const quantity = Number(requestQuantity)
    if (
      !requestProductName.trim() ||
      !requestCustomerName.trim() ||
      !Number.isInteger(quantity) ||
      quantity < 1
    ) {
      setErrorMessage('Enter the requested product, customer name, and a whole-number quantity.')
      return
    }

    setBusyAction('create-product-request')
    setErrorMessage('')
    try {
      const { error } = await supabase.from('product_requests').insert({
        store_id: adminStore.id,
        product_name: requestProductName.trim(),
        customer_name: requestCustomerName.trim(),
        customer_email: requestCustomerEmail.trim() || null,
        customer_phone: requestCustomerPhone.trim() || null,
        quantity,
        source: requestSource,
        notes: requestNotes.trim(),
      })
      if (error) throw error
      setRequestProductName('')
      setRequestCustomerName('')
      setRequestCustomerEmail('')
      setRequestCustomerPhone('')
      setRequestQuantity('1')
      setRequestNotes('')
      setProductRequestFormOpen(false)
      announce('Customer request saved.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const updateProductRequestStatus = async (
    request: ProductRequest,
    status: ProductRequest['status'],
  ) => {
    if (!supabase || !adminStore) return
    setBusyAction(`request-${request.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('product_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', request.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      announce(`Request for "${request.product_name}" marked ${status}.`)
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleRecordExpense = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user) return
    const amount = Number(expAmount)
    if (!expDesc.trim() || Number.isNaN(amount) || amount <= 0) {
      setErrorMessage('Enter an expense description and positive amount.')
      return
    }
    setBusyAction('record-expense')
    setErrorMessage('')
    try {
      const { error } = await supabase.from('store_expenses').insert({
        store_id: adminStore.id,
        description: expDesc.trim(),
        category: expCategory.trim() || 'other',
        amount,
        currency_code: adminStore.currency_code,
        expense_date: expDate,
        reference: expRef.trim() || null,
        recorded_by: session.user.id,
      })
      if (error) throw error
      setExpDesc('')
      setExpAmount('')
      setExpRef('')
      announce('Expense recorded.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleVoidExpense = async (expense: StoreExpense) => {
    if (!supabase || !adminStore) return
    setBusyAction(`void-${expense.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('store_expenses')
        .update({ is_voided: true })
        .eq('id', expense.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleSavePolicy = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    if (!policyTitle.trim() || !policyBody.trim()) {
      setErrorMessage('Policy title and body are required.')
      return
    }
    setBusyAction('save-policy')
    setErrorMessage('')
    try {
      const { error } = await supabase.from('store_policies').upsert(
        {
          store_id: adminStore.id,
          policy_type: policyType,
          locale: policyLocale,
          title: policyTitle.trim(),
          body: policyBody.trim(),
          is_published: policyPublished,
        },
        { onConflict: 'store_id,policy_type,locale' },
      )
      if (error) throw error
      announce(`Saved ${policyType} (${policyLocale}) policy.`)
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleSaveStoreSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    if (!storeNameInput.trim() || !logoTextInput.trim() || !currencyCodeInput.trim()) {
      setErrorMessage('Shop name, main logo text, and currency are required.')
      return
    }

    const currentSettings =
      typeof adminStore.settings === 'object' &&
      adminStore.settings !== null &&
      !Array.isArray(adminStore.settings)
        ? adminStore.settings
        : {}
    const nextSettings: Record<string, Json | undefined> = {
      ...currentSettings,
    }
    nextSettings.logo_main_font = logoMainFontInput
    nextSettings.logo_subtext_font = logoSubtextFontInput
    nextSettings.owner_phone = ownerPhoneInput.trim()
    nextSettings.owner_email = ownerEmailInput.trim()
    nextSettings.mpesa_type = mpesaTypeInput
    nextSettings.mpesa_number = mpesaNumberInput.replace(/\D/g, '')
    nextSettings.mpesa_name = mpesaNameInput.trim()
    nextSettings.free_delivery_threshold = Math.max(Number(freeDeliveryInput) || 0, 0)

    setBusyAction('save-store-settings')
    setErrorMessage('')
    let uploadedLogoPath: string | null = null
    try {
      let nextLogoUrl = logoUrlInput.trim() || null
      if (logoFile) {
        const safeName = logoFile.name.replace(/[^a-zA-Z0-9._-]/g, '-')
        uploadedLogoPath = `${adminStore.id}/logo/${window.crypto.randomUUID()}-${safeName}`
        const { error: uploadError } = await supabase.storage
          .from('sayara-store-assets')
          .upload(uploadedLogoPath, logoFile, { contentType: logoFile.type, upsert: false })
        if (uploadError) throw uploadError
        const { data } = supabase.storage.from('sayara-store-assets').getPublicUrl(uploadedLogoPath)
        nextLogoUrl = data.publicUrl
      }

      const { data, error } = await supabase
        .from('stores')
        .update({
          name: storeNameInput.trim(),
          logo_text: logoTextInput.trim(),
          logo_subtext: logoSubtextInput.trim(),
          logo_url: nextLogoUrl,
          phone: ownerPhoneInput.trim() || null,
          whatsapp_phone: whatsappInput.trim() || null,
          contact_email: emailInputSettings.trim() || null,
          currency_code: currencyCodeInput.trim().toUpperCase(),
          instagram_url: instagramInput.trim() || null,
          tiktok_url: tiktokInput.trim() || null,
          facebook_url: facebookInput.trim() || null,
          pinterest_url: pinterestInput.trim() || null,
          settings: nextSettings,
        })
        .eq('id', adminStore.id)
        .select('*')
        .single()
      if (error) throw error
      if (uploadedLogoPath && adminStore.logo_url) {
        const previousPath = getStoreAssetPath(adminStore.logo_url, adminStore.id)
        if (previousPath) {
          const { error: removeError } = await supabase.storage
            .from('sayara-store-assets')
            .remove([previousPath])
          if (removeError) {
            setErrorMessage(`Shop identity saved, but the previous logo could not be removed: ${removeError.message}`)
          }
        }
      }
      setAdminStore(data)
      onStoreChanged(data)
      setLogoFile(null)
      setShopIdentityEditing(false)
      announce('Shop identity and contact information saved.')
    } catch (err) {
      let message = getErrorText(err)
      if (uploadedLogoPath) {
        const { error: cleanupError } = await supabase.storage
          .from('sayara-store-assets')
          .remove([uploadedLogoPath])
        if (cleanupError) message += ` Logo cleanup failed: ${cleanupError.message}`
      }
      setErrorMessage(`Shop information was not saved: ${message}`)
    } finally {
      setBusyAction('')
    }
  }

  const handleSaveStoreAppearance = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!adminStore) {
      setErrorMessage('The shop could not be loaded. Refresh and try again.')
      return
    }
    if (!supabase) {
      setErrorMessage(supabaseConfigurationError || 'Store database is not configured.')
      return
    }

    const currentSettings =
      typeof adminStore.settings === 'object' &&
      adminStore.settings !== null &&
      !Array.isArray(adminStore.settings)
        ? adminStore.settings
        : {}

    setBusyAction('save-store-appearance')
    setErrorMessage('')
    try {
      const { data, error } = await supabase
        .from('stores')
        .update({
          settings: {
            ...currentSettings,
            theme_palette: paletteInput,
          },
        })
        .eq('id', adminStore.id)
        .select('*')
        .single()
      if (error) throw error

      setAdminStore(data)
      onStoreChanged(data)
      announce(`Storefront appearance saved: ${themePresets[paletteInput].label}.`)
    } catch (err) {
      setErrorMessage(`Storefront appearance was not saved: ${getErrorText(err)}`)
    } finally {
      setBusyAction('')
    }
  }

  const handleCreateDeliveryZone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    const fee = Number(zoneFeeInput)
    const minimumFee = Number(zoneMinimumFeeInput)
    const maximumFee = Number(zoneMaximumFeeInput)
    const daysMin = zoneDaysMinInput.trim() ? Number(zoneDaysMinInput) : null
    const daysMax = zoneDaysMaxInput.trim() ? Number(zoneDaysMaxInput) : null
    if (
      !zoneNameInput.trim() ||
      !zoneRegionInput.trim() ||
      !Number.isFinite(fee) ||
      fee < 0 ||
      !Number.isFinite(minimumFee) ||
      minimumFee < 0 ||
      !Number.isFinite(maximumFee) ||
      maximumFee < minimumFee ||
      fee < minimumFee ||
      fee > maximumFee ||
      (daysMin !== null && (!Number.isInteger(daysMin) || daysMin < 0)) ||
      (daysMax !== null && (!Number.isInteger(daysMax) || daysMax < 0)) ||
      (daysMin !== null && daysMax !== null && daysMax < daysMin)
    ) {
      setErrorMessage('Enter a valid delivery area, fee range, and estimated delivery window.')
      return
    }

    setBusyAction('create-delivery-zone')
    setErrorMessage('')
    try {
      const { error } = await supabase.from('delivery_zones').insert({
        store_id: adminStore.id,
        name: zoneNameInput.trim(),
        region: zoneRegionInput.trim(),
        delivery_fee: fee,
        minimum_delivery_fee: minimumFee,
        maximum_delivery_fee: maximumFee,
        estimated_days_min: daysMin,
        estimated_days_max: daysMax,
      })
      if (error) throw error
      setZoneNameInput('')
      setZoneRegionInput('')
      setZoneFeeInput('0')
      setZoneMinimumFeeInput('0')
      setZoneMaximumFeeInput('0')
      setZoneDaysMinInput('')
      setZoneDaysMaxInput('')
      announce('Delivery zone added.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const toggleDeliveryZone = async (zone: DeliveryZone) => {
    if (!supabase || !adminStore) return
    setBusyAction(`zone-${zone.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('delivery_zones')
        .update({ is_active: !zone.is_active })
        .eq('id', zone.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      announce(`${zone.name} is now ${zone.is_active ? 'inactive' : 'active'}.`)
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const updateReviewApproval = async (review: ProductReview, isApproved: boolean) => {
    if (!supabase || !adminStore) return
    setBusyAction(`review-${review.id}`)
    setErrorMessage('')
    try {
      const { error } = await supabase
        .from('product_reviews')
        .update({ is_approved: isApproved })
        .eq('id', review.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      announce(isApproved ? 'Review published.' : 'Review hidden from the storefront.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const orderItemsByOrder = useMemo(() => {
    const grouped = new Map<string, OrderItem[]>()
    for (const item of orderItems) {
      const current = grouped.get(item.order_id) ?? []
      current.push(item)
      grouped.set(item.order_id, current)
    }
    return grouped
  }, [orderItems])

  const paymentSummaryByOrder = useMemo(() => {
    const summaries = new Map<string, { received: number; status: string }>()
    for (const order of orders) {
      const orderPayments = payments.filter((payment) => payment.order_id === order.id)
      const received = orderPayments
        .filter((payment) => payment.status === 'received')
        .reduce((sum, payment) => sum + Number(payment.amount), 0)
      let status = 'Awaiting payment'
      if (order.status === 'cancelled') {
        status = received > 0 ? 'Refund due' : 'Cancelled'
      } else if (order.total_amount > 0 && received >= Number(order.total_amount)) {
        status = 'Received'
      } else if (received > 0) {
        status = 'Partially received'
      } else if (orderPayments.some((payment) => payment.status === 'pending')) {
        status = 'Pending payment'
      } else if (orderPayments.some((payment) => payment.status === 'failed')) {
        status = 'Payment failed'
      } else if (order.payment_method === 'cash_on_delivery') {
        status = 'Pay on delivery'
      }
      summaries.set(order.id, { received, status })
    }
    return summaries
  }, [orders, payments])

  const ordersToday = useMemo(() => {
    const timezone = adminStore?.timezone || 'Africa/Nairobi'
    const today = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date())
    return orders.filter((order) =>
      order.status !== 'draft' &&
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(order.created_at)) === today,
    )
  }, [adminStore?.timezone, orders])

  const draftOrders = useMemo(
    () => orders
      .filter((order) => order.status === 'draft')
      .sort((first, second) =>
        new Date(second.updated_at).getTime() - new Date(first.updated_at).getTime()),
    [orders],
  )
  const activeSavedCarts = useMemo(
    () => savedCarts.filter((cart) => cart.status === 'active' && getCartLineItems(cart).length > 0),
    [savedCarts],
  )

  const filteredSavedCarts = useMemo(() => {
    const query = ordersPageSearch.trim().toLowerCase()
    return activeSavedCarts.filter((cart) => {
      if (!query) return true
      const productNames = getCartLineItems(cart).map(
        (item) => products.find((product) => product.id === item.productId)?.name ?? '',
      )
      return [
        cart.cart_token,
        cart.customer_name,
        cart.customer_email,
        cart.customer_phone,
        ...productNames,
      ].some((value) => value?.toLowerCase().includes(query))
    })
  }, [activeSavedCarts, ordersPageSearch, products])

  const filteredOrdersPage = useMemo(() => {
    const query = ordersPageSearch.trim().toLowerCase()
    return orders
      .filter((order) => {
        if (ordersPageView === 'carts') return order.status === 'draft'
        if (order.status === 'draft') return false
        if (ordersDateMode === 'all') return true
        if (ordersDateMode === 'today') {
          return isInPeriod(order.created_at, 'today', adminStore?.timezone || 'Africa/Nairobi')
        }
        const orderDay = new Intl.DateTimeFormat('en-CA', {
          timeZone: adminStore?.timezone || 'Africa/Nairobi',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date(order.created_at))
        return (!ordersDateFrom || orderDay >= ordersDateFrom) &&
          (!ordersDateTo || orderDay <= ordersDateTo)
      })
      .filter((order) => {
        if (!query) return true
        const items = orderItemsByOrder.get(order.id) ?? []
        return [
          order.id,
          order.order_number,
          order.customer_name,
          order.customer_email,
          order.customer_phone,
          order.customer_whatsapp,
          ...items.map((item) => item.product_name_snapshot),
        ].some((value) => value?.toLowerCase().includes(query))
      })
      .sort((first, second) =>
        new Date(second.created_at).getTime() - new Date(first.created_at).getTime())
  }, [
    adminStore?.timezone,
    orderItemsByOrder,
    orders,
    ordersDateFrom,
    ordersDateMode,
    ordersDateTo,
    ordersPageSearch,
    ordersPageView,
  ])

  const ordersNeedingAction = useMemo(
    () =>
      orders
        .filter(
          (order) =>
            order.status !== 'cancelled' &&
            order.status !== 'draft' &&
            order.delivery_status !== 'out_for_delivery' &&
            order.delivery_status !== 'delivered' &&
            order.delivery_status !== 'returned',
        )
        .sort(
          (first, second) =>
            new Date(first.created_at).getTime() - new Date(second.created_at).getTime(),
        ),
    [orders],
  )

  const ordersWithBalance = useMemo(
    () =>
      orders.filter((order) => {
        const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
        return order.status !== 'cancelled' && order.status !== 'draft' && Number(order.total_amount) > received
      }),
    [orders, paymentSummaryByOrder],
  )

  const customerSummaries = useMemo(() => {
    const byContact = new Map<
      string,
      {
        key: string
        name: string
        phone: string
        email: string
        orderCount: number
        totalSpent: number
        lastOrderAt: string
        lastOrderId: string
        username: string
      }
    >()
    for (const order of orders) {
      if (order.status === 'draft') continue
      const phone = order.customer_whatsapp || order.customer_phone || ''
      const email = order.customer_email || ''
      const key = phone.replace(/\D/g, '') || email.trim().toLowerCase() || order.customer_name.trim().toLowerCase()
      const summary = byContact.get(key) ?? {
        key,
        name: order.customer_name,
        phone,
        email,
        orderCount: 0,
        totalSpent: 0,
        lastOrderAt: order.created_at,
        lastOrderId: order.id,
        username: '',
      }
      summary.orderCount += 1
      summary.totalSpent += paymentSummaryByOrder.get(order.id)?.received ?? 0
      if (new Date(order.created_at).getTime() > new Date(summary.lastOrderAt).getTime()) {
        summary.lastOrderAt = order.created_at
        summary.lastOrderId = order.id
        summary.name = order.customer_name
        summary.phone = phone || summary.phone
        summary.email = email || summary.email
      }
      byContact.set(key, summary)
    }
    for (const account of customerAccounts) {
      const linked = orders.find((order) => order.customer_id === account.id && order.status !== 'draft')
      const phone = linked?.customer_whatsapp || linked?.customer_phone || account.phone || ''
      const key = phone.replace(/\D/g, '') || account.id
      const username = account.username ? `@${account.username}` : 'Has an account'
      const summary = byContact.get(key)
      if (summary) summary.username = username
      else byContact.set(key, {
        key,
        name: account.full_name,
        phone,
        email: account.email ?? '',
        orderCount: 0,
        totalSpent: 0,
        lastOrderAt: account.created_at,
        lastOrderId: '',
        username,
      })
    }
    return [...byContact.values()].sort(
      (first, second) =>
        new Date(second.lastOrderAt).getTime() - new Date(first.lastOrderAt).getTime(),
    )
  }, [customerAccounts, orders, paymentSummaryByOrder])

  const filteredReviews = useMemo(
    () =>
      reviews.filter((review) =>
        reviewFilter === 'all'
          ? true
          : reviewFilter === 'published'
            ? review.is_approved
            : !review.is_approved,
      ),
    [reviewFilter, reviews],
  )

  const filteredInventoryProducts = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase()
    const threshold = Number(restockThreshold)
    return products.filter((product) => {
      if (!product.is_active) return false
      if (inventoryView === 'low-stock' && product.stock_count > threshold) return false
      if (inventoryView === 'available' && product.stock_count <= 0) return false
      if (inventoryView === 'requests' || inventoryView === 'movements') return false
      return !query || [
        product.name,
        product.product_type,
        product.id,
        product.base_price,
        product.final_price,
        product.stock_count,
      ].join(' ').toLowerCase().includes(query)
    })
  }, [inventorySearch, inventoryView, products, restockThreshold])

  const filteredInventoryMovements = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase()
    return inventoryMovements.filter((movement) => {
      const productName = products.find((product) => product.id === movement.product_id)?.name ?? ''
      return !query || `${productName} ${movement.reason} ${movement.note ?? ''}`.toLowerCase().includes(query)
    })
  }, [inventoryMovements, inventorySearch, products])

  const filteredProductRequests = useMemo(() => {
    const query = inventorySearch.trim().toLowerCase()
    return productRequests.filter((request) =>
      !query || `${request.product_name} ${request.customer_name} ${request.customer_email ?? ''} ${request.customer_phone ?? ''} ${request.source}`.toLowerCase().includes(query),
    )
  }, [inventorySearch, productRequests])

  const filteredRestockProducts = useMemo(() => {
    const threshold = Number(restockThreshold)
    const query = restockSearch.trim().toLowerCase()
    return products.filter(
      (product) =>
        product.is_active &&
        (product.stock_count <= (Number.isFinite(threshold) ? threshold : 0) ||
          Boolean(query && product.name.toLowerCase().includes(query))) &&
        (!query || `${product.name} ${product.product_type}`.toLowerCase().includes(query)),
    )
  }, [products, restockSearch, restockThreshold])

  const metrics = useMemo(() => {
    const receivedPayments = payments
      .filter((p) => p.status === 'received')
      .reduce((sum, p) => sum + Number(p.amount), 0)
    return {
      receivedPayments,
      outstandingBalance: ordersWithBalance.reduce((total, order) => {
        const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
        return total + Math.max(Number(order.total_amount) - received, 0)
      }, 0),
      receivedPaymentCount: payments.filter((payment) => payment.status === 'received').length,
    }
  }, [ordersWithBalance, paymentSummaryByOrder, payments])

  const activeProducts = useMemo(
    () => products.filter((product) => product.is_active),
    [products],
  )
  const filteredProductsPage = useMemo(() => {
    const query = productSearch.trim().toLowerCase()
    return products
      .filter((product) =>
        productPageFilter === 'all'
          ? true
          : productPageFilter === 'active'
            ? product.is_active
            : productPageFilter === 'low'
              ? product.is_active && product.stock_count <= Number(restockThreshold)
              : !product.is_active,
      )
      .filter((product) =>
        !query || [
          product.name,
          product.product_type,
          product.description,
          product.final_price,
          product.base_price,
          product.stock_count,
          product.supplier_phone,
          product.supplier_email,
        ].join(' ').toLowerCase()
          .includes(query),
      )
      .sort((first, second) =>
        Number(second.is_active) - Number(first.is_active) || first.name.localeCompare(second.name))
  }, [productPageFilter, productSearch, products, restockThreshold])
  const lowStockProducts = useMemo(
    () => activeProducts
      .filter((product) => product.stock_count <= Number(restockThreshold))
      .sort((first, second) => first.stock_count - second.stock_count || first.name.localeCompare(second.name)),
    [activeProducts, restockThreshold],
  )
  const totalUnitsInStock = useMemo(
    () => activeProducts.reduce((total, product) => total + product.stock_count, 0),
    [activeProducts],
  )
  const openProductRequests = useMemo(
    () => productRequests.filter((request) => request.status === 'open'),
    [productRequests],
  )
  const storeTimeZone = adminStore?.timezone || 'Africa/Nairobi'
  // Daily totals for the last 14 days, for the overview cards' trend lines.
  const overviewTrends = useMemo(() => {
    const days = getRecentDayKeys(14, storeTimeZone)
    const index = new Map(days.map((day, position) => [day, position]))
    const sales = days.map(() => 0)
    const orderCounts = days.map(() => 0)
    const newCustomers = days.map(() => 0)
    for (const payment of payments) {
      if (payment.status !== 'received') continue
      const position = index.get(getDayKey(payment.received_at || payment.created_at, storeTimeZone))
      if (position !== undefined) sales[position] += Number(payment.amount)
    }
    const firstOrderByCustomer = new Map<string, string>()
    for (const order of orders) {
      if (order.status === 'draft') continue
      const position = index.get(getDayKey(order.created_at, storeTimeZone))
      if (position !== undefined && order.status !== 'cancelled') orderCounts[position] += 1
      const key = (order.customer_whatsapp || order.customer_phone || '').replace(/\D/g, '') ||
        order.customer_email?.trim().toLowerCase() || order.customer_name.trim().toLowerCase()
      const first = firstOrderByCustomer.get(key)
      if (!first || new Date(order.created_at) < new Date(first)) firstOrderByCustomer.set(key, order.created_at)
    }
    for (const firstOrderAt of firstOrderByCustomer.values()) {
      const position = index.get(getDayKey(firstOrderAt, storeTimeZone))
      if (position !== undefined) newCustomers[position] += 1
    }
    const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
    const summarize = (values: number[]) => ({
      values,
      current: sum(values.slice(7)),
      trend: getTrend(sum(values.slice(7)), sum(values.slice(0, 7))),
    })
    return { sales: summarize(sales), orders: summarize(orderCounts), customers: summarize(newCustomers) }
  }, [orders, payments, storeTimeZone])

  const paymentsToCheck = useMemo(
    () => payments.filter((payment) => payment.status === 'pending'),
    [payments],
  )
  const reviewsWaiting = useMemo(() => reviews.filter((review) => !review.is_approved), [reviews])

  const latestOrders = useMemo(
    () => orders
      .filter((order) => order.status !== 'draft')
      .slice()
      .sort((first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime())
      .slice(0, 8),
    [orders],
  )
  const latestPayments = useMemo(
    () => payments
      .slice()
      .sort((first, second) =>
        new Date(second.received_at || second.created_at).getTime() - new Date(first.received_at || first.created_at).getTime())
      .slice(0, 5),
    [payments],
  )

  const recentActivity = useMemo(() => {
    const items = [
      ...orders.map((order) => ({
        id: `order-${order.id}`,
        kind: 'order' as const,
        title: order.status === 'draft' ? 'Cart saved' : 'New order',
        detail: `${order.customer_name} · #${getOrderRef(order)} · ${formatCurrency(Number(order.total_amount), order.currency_code)}`,
        createdAt: order.created_at,
        orderId: order.id,
      })),
      // The order and payment records already say when an order or an M-Pesa code came in.
      ...orderEvents.filter((event) => !['order_placed', 'payment_code_submitted'].includes(event.event_type)).map((event) => {
        const order = orders.find((candidate) => candidate.id === event.order_id)
        return {
          id: `event-${event.id}`,
          kind: 'order' as const,
          title: getEventTitle(event),
          detail: `${order?.customer_name ?? 'Order'} · #${order ? getOrderRef(order) : event.order_id.slice(0, 8).toUpperCase()}`,
          createdAt: event.created_at,
          orderId: event.order_id,
        }
      }),
      ...payments.map((payment) => {
        const order = orders.find((candidate) => candidate.id === payment.order_id)
        return {
          id: `payment-${payment.id}`,
          kind: 'payment' as const,
          title: payment.status === 'received' ? 'Payment received' : payment.status === 'pending' ? 'M-Pesa code to check' : `Payment ${payment.status}`,
          detail: `${order?.customer_name ?? 'Order'} · ${formatCurrency(Number(payment.amount), payment.currency_code)} · #${order ? getOrderRef(order) : payment.order_id.slice(0, 8).toUpperCase()}`,
          createdAt: payment.received_at || payment.created_at,
          orderId: payment.order_id,
        }
      }),
      ...reviews.map((review) => ({
        id: `review-${review.id}`,
        kind: 'review' as const,
        title: `New ${review.rating}-star review`,
        detail: `${review.display_name} · ${products.find((product) => product.id === review.product_id)?.name ?? 'Product'}${review.is_approved ? '' : ' · waiting for you to publish'}`,
        createdAt: review.created_at,
        orderId: undefined,
      })),
      ...customerAccounts.map((account) => ({
        id: `account-${account.id}`,
        kind: 'account' as const,
        title: 'New customer account',
        detail: [account.full_name, account.phone, account.location].filter(Boolean).join(' · '),
        createdAt: account.created_at,
        orderId: undefined,
      })),
      ...inventoryMovements.map((movement) => ({
        id: `stock-${movement.id}`,
        kind: 'inventory' as const,
        title: movement.quantity_change > 0 ? 'Stock added' : 'Stock used',
        detail: `${products.find((product) => product.id === movement.product_id)?.name ?? 'Product'} · ${movement.quantity_change > 0 ? '+' : ''}${movement.quantity_change} · ${movement.reason.replace(/_/g, ' ')}`,
        createdAt: movement.created_at,
        orderId: undefined,
      })),
    ]
    return items
      .filter((item) => isInPeriod(item.createdAt, activityPeriod, storeTimeZone))
      .sort((first, second) =>
        new Date(second.createdAt).getTime() - new Date(first.createdAt).getTime())
      .slice(0, 6)
  }, [
    activityPeriod,
    customerAccounts,
    inventoryMovements,
    orderEvents,
    orders,
    payments,
    products,
    reviews,
    storeTimeZone,
  ])


  if (supabaseConfigurationError || !supabase) {
    return (
      <section className="section admin-page">
        <div className="container admin-container admin-auth-wrap">
          <div className="admin-card">
            <h1 className="h2">Admin Portal</h1>
            <p className="admin-error">{supabaseConfigurationError || 'Supabase is not configured.'}</p>
          </div>
        </div>
      </section>
    )
  }

  if (authLoading) {
    return (
      <section className="section admin-page">
        <div className="container admin-container admin-auth-wrap">
          <div className="admin-card">
            <p>Checking session...</p>
          </div>
        </div>
      </section>
    )
  }

  if (!session) {
    return (
      <section className="section admin-page" aria-labelledby="admin-signin-title">
        <div className="container admin-container admin-auth-wrap">
          <div className="admin-card">
            <p className="section-kicker">Sayara Admin</p>
            <h1 className="h2" id="admin-signin-title">
              Sign in to manage your store
            </h1>
            <p className="admin-subtitle">
              Use your Supabase Auth store owner or admin credentials.
            </p>
            <form className="admin-form" onSubmit={handleSignIn}>
              <label className="admin-field">
                <span>Email</span>
                <input
                  type="email"
                  name="email"
                  required
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="you@example.com"
                />
              </label>
              <label className="admin-field">
                <span>Password</span>
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                />
              </label>
              {authError && <p className="admin-error">{authError}</p>}
              <div className="admin-actions-row">
                <button className="btn btn-primary" type="submit" disabled={signingIn}>
                  {signingIn ? 'Signing in...' : 'Sign in'}
                </button>
                <a className="btn btn-secondary" href="/" onClick={onNavigate}>
                  Back to storefront
                </a>
              </div>
            </form>
          </div>
        </div>
      </section>
    )
  }

  if (accessChecked && !membership) {
    return (
      <section className="section admin-page">
        <div className="container admin-container admin-auth-wrap">
          <div className="admin-card">
            <p className="section-kicker">Access Restricted</p>
            <h1 className="h2">Admin membership required</h1>
            <p className="admin-subtitle">
              Signed in as <strong>{session.user.email}</strong>, which is not an active owner/admin
              member for store <code>{storeSlug || '(unset)'}</code>.
            </p>
            {errorMessage && <p className="admin-error">{errorMessage}</p>}
            <div className="admin-actions-row">
              <button className="btn btn-primary" type="button" onClick={handleSignOut}>
                Sign out
              </button>
              <a className="btn btn-secondary" href="/" onClick={onNavigate}>
                Back to storefront
              </a>
            </div>
          </div>
        </div>
      </section>
    )
  }

  const currency = adminStore?.currency_code ?? 'KES'
  const fullName = session.user.user_metadata?.full_name
  const adminFirstName = typeof fullName === 'string' ? fullName.trim().split(/\s+/)[0] : ''
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: storeTimeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
  const outOfStockCount = activeProducts.filter((product) => product.stock_count === 0).length
  const openOrdersPage = (dateMode: OrderDateMode) => {
    setOrdersPageView('orders')
    setOrdersDateMode(dateMode)
    setActiveTab('orders')
  }
  const emailName = session.user.email?.split('@')[0]?.replace(/[._-]+/g, ' ').trim() ?? ''
  const adminDisplayName = adminFirstName ||
    (emailName ? emailName.replace(/\b\w/g, (letter) => letter.toUpperCase()) : 'there')
  const liveOrders = orders
    .filter((order) => order.status !== 'draft')
    .slice()
    .sort((first, second) => new Date(second.created_at).getTime() - new Date(first.created_at).getTime())
    .slice(0, 6)
  const renderDestination = (order: Order) => {
    const place = [order.delivery_town, order.delivery_county].filter(Boolean).join(', ')
    const how = order.pickup_provider ? `Pickup · ${order.pickup_provider}` : order.delivery_method
    return (
      <span className="admin-destination">
        <strong>{place || how || 'Not given'}</strong>
        {place && how && <small>{how}</small>}
      </span>
    )
  }
  const deliveryOptions: Array<[Order['delivery_status'], string]> = [
    ['awaiting_fulfillment', 'Awaiting'],
    ['preparing', 'Packing'],
    ['awaiting_delivery', 'Ready to send'],
    ['out_for_delivery', 'On the way'],
    ['delivered', 'Delivered'],
    ['failed_delivery', 'Failed delivery'],
    ['returned', 'Returned'],
  ]
  const renderDeliveryControl = (order: Order) => {
    if (order.status === 'cancelled') return <span className="admin-pill is-cancelled">Cancelled</span>
    const tone = order.delivery_status === 'delivered' ? 'is-delivered'
      : order.delivery_status === 'out_for_delivery' ? 'is-shipped'
        : ['failed_delivery', 'returned'].includes(order.delivery_status) ? 'is-cancelled'
          : 'is-pending'
    return (
      <select
        className={`admin-status-select ${tone}`}
        aria-label={`Delivery status for order ${getOrderRef(order)}`}
        value={order.delivery_status}
        disabled={busyAction === `order-${order.id}`}
        onChange={(event) => void updateOrderStatus(order, {
          ...(order.status === 'pending_confirmation' && event.target.value !== 'awaiting_fulfillment' ? { status: 'confirmed' } : {}),
          delivery_status: event.target.value as Order['delivery_status'],
        })}
      >
        {deliveryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    )
  }
  const handleDeleteOrder = async (order: Order) => {
    if (!supabase || !adminStore) return
    const ref = getOrderRef(order)
    const alreadySent = ['out_for_delivery', 'delivered'].includes(order.delivery_status) || order.status === 'fulfilled'
    const returnsStock = !alreadySent && !['cancelled', 'draft'].includes(order.status)
    const confirmed = await confirmAction({
      title: `Delete order ${ref}?`,
      body: `${order.customer_name}’s order, its items and its payment records are removed for good. ${
        returnsStock ? 'Its items go back into stock first.' : alreadySent ? 'It was already sent, so stock stays as it is.' : ''
      }`,
      confirmLabel: 'Delete order',
      cancelLabel: 'Keep order',
      danger: true,
    })
    if (!confirmed) return
    setBusyAction(`order-${order.id}`)
    setErrorMessage('')
    try {
      if (returnsStock) {
        // Cancelling first returns the stock through the database's cancellation rule.
        const { error: cancelError } = await supabase
          .from('orders')
          .update({ status: 'cancelled' })
          .eq('id', order.id)
          .eq('store_id', adminStore.id)
        if (cancelError) throw cancelError
      }
      const { data, error } = await supabase
        .from('orders')
        .delete()
        .eq('id', order.id)
        .eq('store_id', adminStore.id)
        .select('id')
      if (error) throw error
      if (!data?.length) {
        throw new Error(returnsStock
          ? `Order ${ref} was cancelled and its stock returned, but the database does not allow deleting orders yet. Run supabase/apply_pending_2026-12-22.sql in the Supabase SQL Editor, then try again.`
          : 'The database does not allow deleting orders yet. Run supabase/apply_pending_2026-12-22.sql in the Supabase SQL Editor, then try again.')
      }
      if (viewingOrder?.id === order.id) setViewingOrder(null)
      announce(`Order ${ref} deleted.`)
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
      await loadAdminData()
    }
  }
  const getOrderThumb = (order: Order) => {
    const item = (orderItemsByOrder.get(order.id) ?? [])[0]
    if (!item) return ''
    return item.product_image_snapshot || products.find((product) => product.id === item.product_id)?.image_url || ''
  }
  const cancelShopIdentityEdit = () => {
    setShopIdentityEditing(false)
    setLogoFile(null)
    if (!adminStore) return
    const savedSettings = typeof adminStore.settings === 'object' && adminStore.settings !== null && !Array.isArray(adminStore.settings) ? adminStore.settings : {}
    setStoreNameInput(adminStore.name)
    setLogoTextInput(adminStore.logo_text)
    setLogoSubtextInput(adminStore.logo_subtext)
    setLogoUrlInput(adminStore.logo_url ?? '')
    setWhatsappInput(adminStore.whatsapp_phone ?? '')
    setEmailInputSettings(adminStore.contact_email ?? '')
    setOwnerPhoneInput(typeof savedSettings.owner_phone === 'string' ? savedSettings.owner_phone : adminStore.phone ?? '')
    setOwnerEmailInput(typeof savedSettings.owner_email === 'string' ? savedSettings.owner_email : '')
    setInstagramInput(adminStore.instagram_url ?? '')
    setTiktokInput(adminStore.tiktok_url ?? '')
    setFacebookInput(adminStore.facebook_url ?? '')
    setPinterestInput(adminStore.pinterest_url ?? '')
    resetPaymentSettings(savedSettings)
    setCurrencyCodeInput(adminStore.currency_code)
    setLogoMainFontInput(savedSettings.logo_main_font === 'Inter' ? 'Inter' : 'Sora')
    setLogoSubtextFontInput(savedSettings.logo_subtext_font === 'Sora' ? 'Sora' : 'Inter')
  }
  const savedPalette = (() => {
    const settings = typeof adminStore?.settings === 'object' && adminStore.settings !== null && !Array.isArray(adminStore.settings)
      ? adminStore.settings
      : {}
    return isThemeId(settings.theme_palette) ? settings.theme_palette : defaultThemeId
  })()
  const appearanceChanged = paletteInput !== savedPalette
  const shopSettingsNavigation = (
    <div className="admin-section-tabs" role="tablist" aria-label="Shop settings sections">
      <button
        className={activeTab === 'website' ? 'is-active' : ''}
        type="button"
        role="tab"
        aria-selected={activeTab === 'website'}
        onClick={() => setActiveTab('website')}
      >Shop identity</button>
      <button
        className={activeTab === 'settings' ? 'is-active' : ''}
        type="button"
        role="tab"
        aria-selected={activeTab === 'settings'}
        onClick={() => setActiveTab('settings')}
      >Fulfilments and delivery rules</button>
    </div>
  )
  const productInventoryNavigation = (
    <div className="admin-section-tabs" role="tablist" aria-label="Products and inventory">
      <button
        className={activeTab === 'products' ? 'is-active' : ''}
        type="button"
        role="tab"
        aria-selected={activeTab === 'products'}
        onClick={() => setActiveTab('products')}
      >
        Products
      </button>
      <button
        className={activeTab === 'inventory' ? 'is-active' : ''}
        type="button"
        role="tab"
        aria-selected={activeTab === 'inventory'}
        onClick={() => setActiveTab('inventory')}
      >
        Inventory
      </button>
    </div>
  )

  return (
    <section className={`section admin-page${darkMode ? ' admin-theme-dark' : ''}`} aria-labelledby="admin-dashboard-title">
      <div className={`container admin-container${sidebarOpen ? '' : ' admin-shell-sidebar-collapsed'}`}>
        <div className="admin-header">
          <div className="admin-topbar-left">
            <button
              className="admin-menu-toggle"
              type="button"
              aria-label={sidebarOpen ? 'Close admin navigation' : 'Open admin navigation'}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              {sidebarOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
            </button>
            <label className="admin-global-search">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                placeholder="Search orders, products, customers..."
                value={adminSearch}
                onFocus={() => setSearchOpen(true)}
                onChange={(event) => {
                  setAdminSearch(event.target.value)
                  setSearchOpen(true)
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setSearchOpen(false)
                  if (event.key === 'Enter' && adminSearchResults[0]) {
                    event.preventDefault()
                    selectAdminSearchResult(adminSearchResults[0])
                  }
                }}
                aria-label="Search admin records"
                aria-expanded={searchOpen && Boolean(adminSearch.trim())}
              />
              {searchOpen && adminSearch.trim() && (
                <div className="admin-search-results">
                  {adminSearchResults.length ? adminSearchResults.map((result) => (
                    <button
                      type="button"
                      key={`${result.tab}-${result.id}`}
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => selectAdminSearchResult(result)}
                    >
                      <span>{result.label}</span>
                      <small>{result.detail}</small>
                    </button>
                  )) : <p>No matching orders or products.</p>}
                </div>
              )}
            </label>
          </div>
          <div className="admin-topbar-actions">
            {adminStore && <AdminAddAdmin storeId={adminStore.id} onAdded={announce} />}
            <a className="admin-view-shop" href="/" target="_blank" rel="noreferrer">
              <FiExternalLink aria-hidden="true" /> <span>View shop</span>
            </a>
            <button
              className="admin-icon-button"
              type="button"
              aria-label="Refresh admin data"
              title="Refresh admin data"
              onClick={() => void loadAdminData()}
              disabled={loadingData}
            >
              <FiRefreshCw aria-hidden="true" />
            </button>
            <button
              className="admin-icon-button"
              type="button"
              aria-label={`${ordersNeedingAction.length} orders need attention`}
              title="Orders needing attention"
              onClick={() => setActiveTab('orders')}
            >
              <FiBell aria-hidden="true" />
              {ordersNeedingAction.length > 0 && <span className="admin-notification-dot" />}
            </button>
            <button
              className="admin-icon-button"
              type="button"
              onClick={toggleAdminTheme}
              aria-label={`Switch to ${darkMode ? 'light' : 'dark'} theme`}
              title={`Switch to ${darkMode ? 'light' : 'dark'} theme`}
            >
              {darkMode ? <FiSun aria-hidden="true" /> : <FiMoon aria-hidden="true" />}
            </button>
            <button className="admin-profile-button" type="button" onClick={handleSignOut} title="Sign out">
              <span className="admin-avatar" aria-hidden="true">
                {(session?.user.email ?? 'A').slice(0, 1).toUpperCase()}
              </span>
              <span className="admin-profile-copy">
                <strong>
                  {typeof session?.user.user_metadata?.full_name === 'string'
                    ? session.user.user_metadata.full_name
                    : session?.user.email?.split('@')[0] ?? 'Admin'}
                </strong>
                <small>{membership?.role ?? 'Admin'} · Sign out</small>
              </span>
              <FiLogOut aria-hidden="true" />
            </button>
          </div>
        </div>

        {toastElement}
        {confirmDialog}
        <Celebration burst={celebrationBurst} />
        {errorMessage && (
          <p className="admin-error admin-error-float" role="alert">
            <span>{errorMessage}</span>
            <button type="button" aria-label="Dismiss message" onClick={() => setErrorMessage('')}><FiX aria-hidden="true" /></button>
          </p>
        )}

        <div className={`admin-workspace${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
          <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ' is-collapsed'}`}>
            <div className="admin-sidebar-brand">
              <button className="admin-sidebar-logo" type="button" onClick={() => setActiveTab('overview')} aria-label={`${adminStore?.name || 'Sayara'} admin home`}>
                <span className="chic-logo blooms">
                  <span className="chic-emblem">
                    <img src={`${chicAssets}/logo-s.svg`} alt="" width="275" height="260" />
                    <img className="chic-emblem-flower" src={`${chicAssets}/logo-flower.svg`} alt="" width="275" height="260" />
                  </span>
                </span>
              </button>
            </div>
            <nav className="admin-sidebar-nav" aria-label="Admin sections">
              {(
                [
                  ['Sell', [
                    ['overview', 'Overview', FiHome],
                    ['orders', 'Orders', FiShoppingBag],
                    ['customers', 'Customers', FiUsers],
                    ['messages', 'Messages', FiMessageCircle],
                    ['reviews', 'Reviews', FiStar],
                  ]],
                  ['Stock & money', [
                    ['products', 'Products', FiPackage],
                    ['restocking', 'Restocking', FiTruck],
                    ['payments', 'Payments', FiCreditCard],
                    ['expenses', 'Expenses', FiDollarSign],
                  ]],
                  ['Shop settings', [
                    ['website', 'Shop & identity', FiSettings],
                    ['appearance', 'Appearance', FiSun],
                    ['integrations', 'Socials', FiExternalLink],
                  ]],
                ] as const
              ).map(([group, links]) => (
                <div className="admin-sidebar-group" key={group}>
                  <span className="admin-sidebar-group-title">{group}</span>
                  {links.map(([key, label, Icon]) => {
                    const badge = key === 'orders' ? ordersNeedingAction.length
                      : key === 'reviews' ? reviewsWaiting.length
                        : key === 'payments' ? paymentsToCheck.length
                          : 0
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-current={isSidebarTabActive(key) ? 'page' : undefined}
                        className={`admin-sidebar-link${isSidebarTabActive(key) ? ' is-active' : ''}`}
                        onClick={() => {
                          setActiveTab(key)
                          if (window.innerWidth <= 900) setSidebarOpen(false)
                        }}
                      >
                        <Icon aria-hidden="true" />
                        <span>{label}</span>
                        {badge > 0 && <span className="admin-sidebar-count" aria-label={`${badge} need attention`}>{badge}</span>}
                      </button>
                    )
                  })}
                </div>
              ))}
            </nav>
          </aside>

          <div className="admin-main-content">
          {loadingData && orders.length === 0 && products.length === 0 ? <AdminSkeleton /> : (
          <div className="admin-tab-panel" key={activeTab}>
          {pushState !== 'on' && pushState !== 'unsupported' && (
            <div className="admin-push-prompt">
              <FiBell aria-hidden="true" />
              <p>
                {pushState === 'needs-install'
                  ? 'To get order alerts on iPhone: tap Share, choose Add to Home Screen, then open Sayara from the new icon.'
                  : pushState === 'blocked'
                    ? 'Order alerts are blocked on this device. Allow notifications for this site in your browser settings, then refresh.'
                    : 'Get an alert on this device whenever a customer orders, even when this page is closed.'}
              </p>
              {pushState === 'off' && (
                <button className="btn btn-primary" type="button" disabled={busyAction === 'enable-push'} onClick={() => void handleEnablePush()}>
                  Turn on order alerts
                </button>
              )}
            </div>
          )}

        {activeTab === 'overview' && (
          <div className="admin-section-stack">
            <header className="admin-welcome">
              <div className="admin-welcome-copy">
                <p className="admin-welcome-date">
                  {new Date().toLocaleDateString('en-KE', { timeZone: storeTimeZone, weekday: 'long', day: 'numeric', month: 'long' })}
                  {adminStore?.is_test_store ? ' · Test store' : ''}
                </p>
                <h1 className="admin-welcome-title" id="admin-dashboard-title">
                  {greeting}, <span>{adminDisplayName}</span>
                </h1>
              </div>
              <nav className="admin-welcome-pills" aria-label="Quick links">
                <button type="button" className="admin-nav-pill" onClick={() => setActiveTab('customers')}>
                  <FiUsers aria-hidden="true" />
                  <span>New customers</span>
                  <strong>{overviewTrends.customers.current}</strong>
                  <small>this week</small>
                </button>
                <button type="button" className={`admin-nav-pill is-ship${ordersNeedingAction.length > 0 ? ' has-work' : ''}`} onClick={() => openOrdersPage('all')}>
                  <FiTruck aria-hidden="true" />
                  <span>Waiting to ship</span>
                  <strong>{ordersNeedingAction.length}</strong>
                </button>
              </nav>
            </header>

            <div className="admin-dash-grid">
              <section className="admin-card admin-live-card" aria-labelledby="admin-live-title">
                <div className="admin-live-stats">
                  <div className="admin-live-stat is-sales">
                    <span>Sales this week</span>
                    <strong>{formatCurrency(overviewTrends.sales.current, currency)}</strong>
                    <span className={`admin-kpi-trend ${overviewTrends.sales.trend > 0 ? 'is-up' : overviewTrends.sales.trend < 0 ? 'is-down' : 'is-flat'}`}>
                      {overviewTrends.sales.trend >= 0 ? <FiArrowUpRight aria-hidden="true" /> : <FiArrowDownRight aria-hidden="true" />}
                      {Math.abs(overviewTrends.sales.trend)}% vs last week
                    </span>
                  </div>
                  <div className="admin-live-stat">
                    <span>Orders today</span>
                    <strong>{ordersToday.length}</strong>
                    <span className="admin-live-stat-note">{formatCurrency(ordersToday.filter((order) => order.status !== 'cancelled').reduce((sum, order) => sum + Number(order.total_amount), 0), currency)} ordered</span>
                  </div>
                  <Sparkline values={overviewTrends.sales.values} label="Sales over the last 14 days" />
                </div>

                <div className="admin-live-heading">
                  <h2 id="admin-live-title"><span className="admin-live-dot" aria-hidden="true" /> Latest orders</h2>
                  <button className="admin-compact-link" type="button" onClick={() => openOrdersPage('all')}>All orders <FiArrowRight aria-hidden="true" /></button>
                </div>
                {liveOrders.length === 0 ? (
                  <EmptyState icon={FiShoppingBag} title="No orders yet" text="When someone orders on the website it appears here straight away." />
                ) : (
                  <ul className="admin-live-list">
                    {liveOrders.map((order) => {
                      const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
                      const due = order.status === 'cancelled' ? 0 : Math.max(Number(order.total_amount) - received, 0)
                      const sent = ['out_for_delivery', 'delivered'].includes(order.delivery_status) || order.status === 'fulfilled'
                      const pill = getOrderPill(order, due)
                      const items = orderItemsByOrder.get(order.id) ?? []
                      const thumb = getOrderThumb(order)
                      const isFresh = Date.now() - new Date(order.created_at).getTime() < 15 * 60 * 1000
                      return (
                        <li className={`admin-live-row${sent || order.status === 'cancelled' ? ' is-done' : ''}${isFresh ? ' is-fresh' : ''}`} key={order.id}>
                          {thumb
                            ? <img className="admin-row-thumb" src={thumb} alt="" loading="lazy" />
                            : <span className="admin-row-avatar" aria-hidden="true">{getInitials(order.customer_name)}</span>}
                          <button type="button" className="admin-live-main" onClick={() => { setActiveTab('orders'); setViewingOrder(order) }}>
                            <strong>#{getOrderRef(order)} · {order.customer_name}</strong>
                            <small>{items.map((item) => `${item.quantity} × ${item.product_name_snapshot}`).join(', ') || `${order.order_source} order`}</small>
                          </button>
                          <span className={`admin-pill is-${pill.tone}`}>{sent ? 'Sent' : pill.label}</span>
                          <span className="admin-latest-amount">
                            <strong>{formatCurrency(Number(order.total_amount), order.currency_code)}</strong>
                            <small>{formatRelativeTime(order.created_at)}</small>
                          </span>
                          <span className="admin-live-actions">
                            <button
                              type="button"
                              className="admin-compact-icon"
                              aria-label={`Dispatch order ${getOrderRef(order)}`}
                              title="Dispatch"
                              disabled={sent || order.status === 'cancelled' || busyAction === `order-${order.id}`}
                              onClick={() => void updateOrderStatus(order, {
                                ...(order.status === 'pending_confirmation' ? { status: 'confirmed' } : {}),
                                delivery_status: 'out_for_delivery',
                              })}
                            ><FiTruck aria-hidden="true" /></button>
                            <button
                              type="button"
                              className="admin-compact-icon"
                              aria-label={`Record payment for order ${getOrderRef(order)}`}
                              title="Record payment"
                              disabled={due <= 0}
                              onClick={() => openPaymentFormForOrder(order)}
                            ><FiDollarSign aria-hidden="true" /></button>
                            <button
                              type="button"
                              className="admin-compact-icon"
                              aria-label={`View order ${getOrderRef(order)}`}
                              title="View"
                              onClick={() => { setActiveTab('orders'); setViewingOrder(order) }}
                            ><FiEye aria-hidden="true" /></button>
                          </span>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </section>

              <section className="admin-card admin-stock-card" aria-labelledby="admin-stock-title">
                <div className="admin-stock-head">
                  <h2 id="admin-stock-title"><FiPackage aria-hidden="true" /> Stock</h2>
                  <button className="admin-compact-link" type="button" onClick={() => setActiveTab('inventory')}>Inventory <FiArrowRight aria-hidden="true" /></button>
                </div>
                <div className="admin-stock-pills">
                  <span className="admin-pill is-neutral">{totalUnitsInStock.toLocaleString('en-KE')} units</span>
                  <span className={`admin-pill ${lowStockProducts.length ? 'is-pending' : 'is-delivered'}`}>{lowStockProducts.length} low</span>
                  <span className={`admin-pill ${outOfStockCount ? 'is-cancelled' : 'is-delivered'}`}>{outOfStockCount} out</span>
                  {openProductRequests.length > 0 && <span className="admin-pill is-new">{openProductRequests.length} requested</span>}
                </div>
                {lowStockProducts.length === 0 ? (
                  <EmptyState icon={FiCheckCircle} title="Everything is stocked" text={`No product is at ${restockThreshold} or fewer.`} />
                ) : (
                  <ul className="admin-stock-list">
                    {lowStockProducts.slice(0, 5).map((product) => {
                      const level = Math.min(product.stock_count / Math.max(Number(restockThreshold) * 2, 1), 1)
                      return (
                        <li key={product.id} className={product.stock_count === 0 ? 'is-out' : ''}>
                          {product.image_url
                            ? <img className="admin-row-thumb" src={product.image_url} alt="" loading="lazy" />
                            : <span className="admin-row-avatar" aria-hidden="true"><FiImage /></span>}
                          <span className="admin-stock-info">
                            <strong>{product.name}</strong>
                            <span className="admin-stock-meter" aria-hidden="true"><span style={{ width: `${Math.max(level * 100, 4)}%` }} /></span>
                            <small>{product.stock_count === 0 ? 'Sold out' : `${product.stock_count} left`}</small>
                          </span>
                          <button
                            type="button"
                            className="admin-stock-add"
                            onClick={() => {
                              setActiveTab('inventory')
                              setAdjustingStockProduct(product)
                              setStockAdjustment(String(Math.max(Number(restockThreshold) * 2 - product.stock_count, 1)))
                              setStockReason('purchase')
                              setStockNote('Restocked')
                            }}
                          >+ Add stock</button>
                        </li>
                      )
                    })}
                  </ul>
                )}
                {lowStockProducts.length > 5 && (
                  <button className="admin-compact-link" type="button" onClick={() => setActiveTab('restocking')}>
                    {lowStockProducts.length - 5} more in the restocking queue <FiArrowRight aria-hidden="true" />
                  </button>
                )}
              </section>

              <section className="admin-overview-card admin-activity-card" aria-labelledby="recent-activity-title">
                <div className="admin-overview-card-heading">
                  <span className="admin-overview-card-label"><FiBell aria-hidden="true" /> Recent activity</span>
                  <select value={activityPeriod} onChange={(event) => setActivityPeriod(event.target.value as OverviewPeriod)} aria-label="Recent activity time period">
                    <option value="7days">7 days</option>
                    <option value="today">Today</option>
                    <option value="30days">30 days</option>
                    <option value="all">All</option>
                  </select>
                </div>
                <h2 className="visually-hidden" id="recent-activity-title">Recent activity</h2>
                {recentActivity.length === 0 ? (
                  <p className="admin-compact-empty">Nothing has happened in this period yet.</p>
                ) : (
                  <div className="admin-activity-list">
                    {recentActivity.map((item) => {
                      const Icon = item.kind === 'order'
                        ? FiShoppingBag
                        : item.kind === 'payment'
                          ? FiDollarSign
                          : item.kind === 'inventory'
                            ? FiPackage
                            : item.kind === 'account' ? FiUsers : FiStar
                      const activityContent = (
                        <>
                          <span className="admin-activity-icon"><Icon aria-hidden="true" /></span>
                          <span className="admin-activity-copy">
                            <strong>{item.title}</strong>
                            <small>{item.detail}</small>
                          </span>
                          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleString('en-KE', { timeZone: storeTimeZone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>
                        </>
                      )
                      return item.orderId ? (
                        <button
                          className="admin-activity-row"
                          type="button"
                          key={item.id}
                          onClick={() => {
                            const order = orders.find((candidate) => candidate.id === item.orderId)
                            if (order) { setActiveTab('orders'); setViewingOrder(order) }
                          }}
                        >{activityContent}</button>
                      ) : <div className="admin-activity-row" key={item.id}>{activityContent}</div>
                    })}
                  </div>
                )}
              </section>
            </div>

            <section className="admin-card admin-records-card" aria-label="Orders, payments and customers">
              <div className="admin-latest-toolbar">
                <div className="admin-overview-tabs" role="tablist" aria-label="Records">
                  {([
                    ['orders', 'Orders', orders.filter((order) => order.status !== 'draft').length],
                    ['payments', 'Payments', payments.length],
                    ['customers', 'Customers', customerSummaries.length],
                  ] as const).map(([key, label, count]) => (
                    <button
                      className={overviewTable === key ? 'is-active' : ''}
                      type="button"
                      role="tab"
                      aria-selected={overviewTable === key}
                      key={key}
                      onClick={() => setOverviewTable(key)}
                    >
                      {label}
                      {count > 0 && <span>{count}</span>}
                    </button>
                  ))}
                </div>
                <button
                  className="admin-compact-link"
                  type="button"
                  onClick={() => {
                    if (overviewTable === 'orders') openOrdersPage('all')
                    else if (overviewTable === 'payments') { setPaymentView('history'); setActiveTab('payments') }
                    else setActiveTab('customers')
                  }}
                >
                  See all {overviewTable} <FiArrowRight aria-hidden="true" />
                </button>
              </div>

              {overviewTable === 'orders' && (latestOrders.length === 0 ? (
                <EmptyState icon={FiShoppingBag} title="No orders yet" />
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-records-table">
                    <thead><tr><th>Order</th><th>Customer</th><th>Items</th><th>Going to</th><th>Delivery</th><th>Amount</th><th>Actions</th></tr></thead>
                    <tbody>
                      {latestOrders.map((order) => {
                        const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
                        const due = order.status === 'cancelled' ? 0 : Math.max(Number(order.total_amount) - received, 0)
                        const pill = getOrderPill(order, due)
                        const items = orderItemsByOrder.get(order.id) ?? []
                        const thumb = getOrderThumb(order)
                        return (
                          <tr key={order.id}>
                            <td data-label="Order">
                              <strong>#{getOrderRef(order)}</strong>
                              <span className={`admin-pill is-${pill.tone}`}>{pill.label}</span>
                            </td>
                            <td data-label="Customer">
                              <div className="admin-customer-identity">
                                <span className="admin-row-avatar" aria-hidden="true">{getInitials(order.customer_name)}</span>
                                <span><strong>{order.customer_name}</strong><small>{order.customer_whatsapp || order.customer_phone || order.customer_email || 'No contact'}</small></span>
                              </div>
                            </td>
                            <td data-label="Items">
                              <div className="admin-order-items has-thumb">
                                {thumb && <img className="admin-row-thumb" src={thumb} alt="" loading="lazy" />}
                                <span className="admin-order-item-names">
                                  {items.length ? items.map((item) => <span key={item.id}>{item.quantity} × {item.product_name_snapshot}</span>) : <span>{order.order_source} order</span>}
                                </span>
                              </div>
                            </td>
                            <td data-label="Going to">{renderDestination(order)}</td>
                            <td data-label="Delivery">{renderDeliveryControl(order)}</td>
                            <td data-label="Amount">
                              <strong>{formatCurrency(Number(order.total_amount), order.currency_code)}</strong>
                              <small>{due > 0 ? `${formatCurrency(due, order.currency_code)} due` : order.status === 'cancelled' ? 'Cancelled' : 'Paid'}</small>
                            </td>
                            <td data-label="Actions">
                              <div className="admin-order-actions">
                                <button className="admin-icon-button admin-tooltip" type="button" data-tooltip="Record payment" aria-label={`Record payment for order ${getOrderRef(order)}`} disabled={due <= 0} onClick={() => openPaymentFormForOrder(order)}><FiDollarSign aria-hidden="true" /></button>
                                <button className="admin-icon-button admin-tooltip" type="button" data-tooltip="View" aria-label={`View order ${getOrderRef(order)}`} onClick={() => { setActiveTab('orders'); setViewingOrder(order) }}><FiEye aria-hidden="true" /></button>
                                <button className="admin-icon-button admin-tooltip is-danger" type="button" data-tooltip="Delete order" aria-label={`Delete order ${getOrderRef(order)}`} disabled={busyAction === `order-${order.id}`} onClick={() => void handleDeleteOrder(order)}><FiTrash2 aria-hidden="true" /></button>
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ))}

              {overviewTable === 'payments' && (latestPayments.length === 0 ? (
                <EmptyState icon={FiCreditCard} title="No payments yet" />
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-records-table">
                    <thead><tr><th>Order</th><th>Customer</th><th>Method</th><th>Amount</th><th>Status</th><th>When</th><th>Actions</th></tr></thead>
                    <tbody>
                      {latestPayments.map((payment) => {
                        const order = orders.find((candidate) => candidate.id === payment.order_id)
                        const tone = payment.status === 'received' ? 'paid' : payment.status === 'pending' ? 'pending' : 'cancelled'
                        return (
                          <tr key={payment.id}>
                            <td data-label="Order"><strong>{order ? `#${getOrderRef(order)}` : '—'}</strong></td>
                            <td data-label="Customer">
                              <div className="admin-customer-identity">
                                <span className="admin-row-avatar is-money" aria-hidden="true"><FiDollarSign /></span>
                                <span><strong>{order?.customer_name ?? 'Unknown'}</strong><small>{order?.customer_phone || order?.customer_email || ''}</small></span>
                              </div>
                            </td>
                            <td data-label="Method">{payment.method === 'mpesa' ? 'M-Pesa' : payment.method.replace(/_/g, ' ')}<small>{payment.provider_reference || 'No code'}</small></td>
                            <td data-label="Amount"><strong>{formatCurrency(Number(payment.amount), payment.currency_code)}</strong></td>
                            <td data-label="Status"><span className={`admin-pill is-${tone}`}>{payment.status === 'received' ? 'Received' : payment.status === 'pending' ? 'To check' : payment.status.replace(/_/g, ' ')}</span></td>
                            <td data-label="When">{formatRelativeTime(payment.received_at || payment.created_at)}</td>
                            <td data-label="Actions">
                              <div className="admin-order-actions">
                                {payment.status === 'pending' && (
                                  <>
                                    <button className="admin-icon-button admin-tooltip" type="button" data-tooltip="Money received" aria-label="Mark money received" disabled={busyAction === `payment-${payment.id}`} onClick={() => void resolveSubmittedPayment(payment, 'received')}><FiCheck aria-hidden="true" /></button>
                                    <button className="admin-icon-button admin-tooltip is-danger" type="button" data-tooltip="Reject code" aria-label="Reject payment code" disabled={busyAction === `payment-${payment.id}`} onClick={() => void resolveSubmittedPayment(payment, 'failed')}><FiX aria-hidden="true" /></button>
                                  </>
                                )}
                                {order && <button className="admin-icon-button admin-tooltip" type="button" data-tooltip="View order" aria-label="View order" onClick={() => { setActiveTab('orders'); setViewingOrder(order) }}><FiEye aria-hidden="true" /></button>}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ))}

              {overviewTable === 'customers' && (customerSummaries.length === 0 ? (
                <EmptyState icon={FiUsers} title="No customers yet" />
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table admin-records-table">
                    <thead><tr><th>Customer</th><th>Phone</th><th>Email</th><th>Orders</th><th>Spent</th><th>Last order</th><th>Actions</th></tr></thead>
                    <tbody>
                      {customerSummaries.slice(0, 8).map((customer) => {
                        const whatsapp = getWhatsAppHref(customer.phone, `Hello ${customer.name}, this is ${adminStore?.name || 'Sayara'}.`)
                        return (
                          <tr key={customer.key}>
                            <td data-label="Customer">
                              <div className="admin-customer-identity">
                                <span className="admin-row-avatar" aria-hidden="true">{getInitials(customer.name)}</span>
                                <span><strong>{customer.name}</strong>{customer.username && <small>{customer.username}</small>}</span>
                              </div>
                            </td>
                            <td data-label="Phone">{customer.phone ? <a href={`tel:${customer.phone}`}>{customer.phone}</a> : '—'}</td>
                            <td data-label="Email">{customer.email ? <a href={`mailto:${customer.email}`}>{customer.email}</a> : '—'}</td>
                            <td data-label="Orders">{customer.orderCount}</td>
                            <td data-label="Spent"><strong>{formatCurrency(customer.totalSpent, currency)}</strong></td>
                            <td data-label="Last order">{customer.orderCount ? formatRelativeTime(customer.lastOrderAt) : 'No orders yet'}</td>
                            <td data-label="Actions">
                              <div className="admin-order-actions">
                                {whatsapp && <a className="admin-icon-button admin-tooltip" href={whatsapp} target="_blank" rel="noreferrer" data-tooltip="WhatsApp" aria-label={`WhatsApp ${customer.name}`}><FaWhatsapp aria-hidden="true" /></a>}
                                {customer.phone && <a className="admin-icon-button admin-tooltip" href={`tel:${customer.phone}`} data-tooltip="Call" aria-label={`Call ${customer.name}`}><FiPhone aria-hidden="true" /></a>}
                                {customer.email && <a className="admin-icon-button admin-tooltip" href={`mailto:${encodeURIComponent(customer.email)}`} data-tooltip="Email" aria-label={`Email ${customer.name}`}><FiMail aria-hidden="true" /></a>}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          </div>
        )}

        {activeTab === 'products' && (
          <div className="admin-section-stack">
            {productInventoryNavigation}
            <div className="admin-page-heading admin-products-heading">
              <div>
                <p className="section-kicker">Catalog management</p>
                <h2 className="h3">Products</h2>
                <p>Manage live listings, pricing, and product details.</p>
              </div>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => setCategoryManagerOpen(true)}
              >
                <FiSettings aria-hidden="true" />
                Manage categories
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => setAddProductOpen(true)}
              >
                <FiPackage aria-hidden="true" />
                Add Product
              </button>
            </div>
            <div className="admin-products-toolbar">
              <div className="admin-filter-pills" role="group" aria-label="Show products">
                {([
                  ['all', 'All', products.length],
                  ['active', 'In the shop', activeProducts.length],
                  ['low', 'Low stock', lowStockProducts.length],
                  ['archived', 'Archived', products.length - activeProducts.length],
                ] as const).map(([key, label, count]) => (
                  <button
                    key={key}
                    type="button"
                    className={`admin-filter-pill${productPageFilter === key ? ' is-active' : ''}${key === 'low' && count > 0 ? ' is-warning' : ''}`}
                    aria-pressed={productPageFilter === key}
                    onClick={() => setProductPageFilter(key)}
                  >
                    {label} <span>{count}</span>
                  </button>
                ))}
              </div>
              <label className="admin-search-field">
                <FiSearch aria-hidden="true" />
                <input
                  type="search"
                  value={productSearch}
                  onChange={(event) => setProductSearch(event.target.value)}
                  placeholder="Search products and categories"
                  aria-label="Search products"
                />
              </label>
            </div>

            <div className="admin-card admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Image</th>
                    <th>Product name</th>
                    <th>Price</th>
                    <th>Stock status</th>
                    <th>Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredProductsPage.length === 0 ? (
                    <tr>
                      <td className="admin-empty-cell" colSpan={6}>
                        {products.length === 0
                          ? <EmptyState icon={FiImage} title="No products yet" text="Add your first product and it appears in the shop right away." action={{ label: 'Add product', onClick: () => setAddProductOpen(true) }} />
                          : <EmptyState icon={FiSearch} title="Nothing matches" text="Try another word, or show all products." action={{ label: 'Clear search', onClick: () => { setProductSearch(''); setProductPageFilter('all') } }} />}
                      </td>
                    </tr>
                  ) : filteredProductsPage.map((product) => (
                    <tr key={product.id} className={!product.is_active ? 'is-archived' : ''}>
                      <td data-label="Photo">
                        <button className="admin-product-open" type="button" onClick={() => openProductEditor(product)} aria-label={`Open ${product.name}`}>
                          {product.image_url ? (
                            <img
                              className="admin-product-thumb"
                              src={product.image_url}
                              alt={product.name}
                              loading="lazy"
                            />
                          ) : <span className="admin-product-no-image">No image</span>}
                        </button>
                      </td>
                      <td data-label="Product">
                        <button className="admin-product-name-link" type="button" onClick={() => openProductEditor(product)}>
                          <strong>{product.name}</strong>
                        </button>
                        <div className="admin-muted">{product.product_type}</div>
                        {!product.is_active && <span className="admin-archived-label">Removed</span>}
                      </td>
                      <td data-label="Price">
                        {product.base_price > product.final_price && <del>{formatCurrency(product.base_price, currency)}</del>}
                        <strong>{formatCurrency(product.final_price, currency)}</strong>
                      </td>
                      <td data-label="Stock">
                        <strong>{product.stock_count}</strong>
                        <span className={`admin-pill ${!product.is_active ? 'is-neutral' : product.stock_count === 0 ? 'is-cancelled' : product.stock_count <= Number(restockThreshold) ? 'is-pending' : 'is-delivered'}`}>
                          {!product.is_active
                            ? 'Archived'
                            : product.stock_count === 0
                              ? 'Out of stock'
                              : product.stock_count <= Number(restockThreshold)
                                ? 'Low stock'
                                : 'In stock'}
                        </span>
                      </td>
                      <td data-label="Description">
                        {product.description || '—'}
                      </td>
                      <td data-label="Actions">
                        <div className="admin-icon-actions">
                          <button
                            type="button"
                            className="admin-icon-button admin-tooltip"
                            aria-label={`Edit product ${product.name}`}
                            data-tooltip="Edit product"
                            title="Edit Product"
                            onClick={() => openProductEditor(product)}
                          >
                            <FiEdit2 aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button admin-tooltip"
                            aria-label={`${product.is_active ? 'Archive' : 'Restore'} product ${product.name}`}
                            data-tooltip={product.is_active ? 'Archive product' : 'Restore product'}
                            title={product.is_active ? 'Archive product' : 'Restore product'}
                            disabled={busyAction === `archive-${product.id}` || busyAction === `restore-${product.id}`}
                            onClick={() => void (product.is_active ? handleArchiveProduct(product) : handleRestoreProduct(product))}
                          >
                            {product.is_active ? <FiArchive aria-hidden="true" /> : <FiRefreshCw aria-hidden="true" />}
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button admin-tooltip is-danger"
                            aria-label={`Delete product ${product.name}`}
                            data-tooltip="Delete permanently"
                            title="Delete permanently"
                            disabled={busyAction === `delete-${product.id}`}
                            onClick={() => void handleDeleteProduct(product)}
                          >
                            <FiTrash2 aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {addProductOpen && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form" onSubmit={handleCreateProduct}>
                  <div className="admin-dialog-header">
                    <h2 className="h3">Add Product</h2>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close add product form"
                      onClick={() => setAddProductOpen(false)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Product name</span>
                      <input
                        required
                        value={newProductName}
                        onChange={(event) => setNewProductName(event.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Category</span>
                      <select
                        required
                        value={newProductCategoryId}
                        onChange={(event) => setNewProductCategoryId(event.target.value)}
                      >
                        <option value="">Select a category</option>
                        {productCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Price ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={newProductPrice}
                        onChange={(event) => setNewProductPrice(event.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Initial stock</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={newProductStock}
                        onChange={(event) => setNewProductStock(event.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Discount (%)</span>
                      <input type="number" min={newProductMinimumDiscount} max={newProductMaximumDiscount} step="0.01" value={newProductDiscount} onChange={(event) => setNewProductDiscount(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Minimum discount (%)</span>
                      <input type="number" min="0" max={newProductMaximumDiscount} step="0.01" value={newProductMinimumDiscount} onChange={(event) => setNewProductMinimumDiscount(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Maximum discount (%)</span>
                      <input type="number" min={newProductMinimumDiscount} max="100" step="0.01" value={newProductMaximumDiscount} onChange={(event) => setNewProductMaximumDiscount(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Supplier phone</span>
                      <input type="tel" value={newSupplierPhone} onChange={(event) => setNewSupplierPhone(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Supplier email</span>
                      <input type="email" value={newSupplierEmail} onChange={(event) => setNewSupplierEmail(event.target.value)} />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Product images (1–5, up to 5 MB each)</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        multiple
                        required
                        onChange={(event) => {
                          const files = Array.from(event.currentTarget.files ?? [])
                          if (files.length > 5) {
                            setErrorMessage('Choose no more than five product images.')
                            event.currentTarget.value = ''
                            setNewProductFiles([])
                            return
                          }
                          setErrorMessage('')
                          setNewProductFiles(files)
                        }}
                      />
                      <small>{newProductFiles.map((file) => file.name).join(' · ') || 'Choose the main image first, followed by up to four gallery images.'}</small>
                    </label>
                    <div className="admin-field-full admin-odin">
                      <button className="btn btn-secondary admin-odin-button" type="button" disabled={odinBusy !== ''} onClick={() => void writeWithOdin('new')}>
                        <FiZap aria-hidden="true" />
                        {odinBusy === 'new' ? 'Odin is writing…' : 'Write with Odin AI'}
                      </button>
                      <small>Odin looks at the photo and drafts the name, description and category. Check it before saving.</small>
                    </div>
                    <label className="admin-field admin-field-full">
                      <span>Description</span>
                      <textarea rows={4} value={newProductDesc} onChange={(event) => setNewProductDesc(event.target.value)} />
                    </label>
                  </div>
                  {productCategories.length === 0 && (
                    <div className="admin-info-note">
                      Add a product category before saving. Categories are loaded from this store’s database.
                      <button className="admin-text-button" type="button" onClick={() => setCategoryManagerOpen(true)}>Manage categories</button>
                    </div>
                  )}
                  <div className="admin-dialog-actions">
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => setAddProductOpen(false)}
                    >
                      Cancel
                    </button>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busyAction === 'create-product'}
                    >
                      {busyAction === 'create-product' ? 'Saving...' : 'Add Product'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {editingProduct && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form admin-product-page" onSubmit={handleUpdateProduct}>
                  <div className="admin-dialog-header">
                    <div>
                      <p className="section-kicker">{editingProduct.product_type || 'Product'}</p>
                      <h2 className="h3">{editingProduct.name || 'Untitled product'}</h2>
                      <div className="admin-product-page-pills">
                        <span className={`admin-pill ${editingProduct.is_active ? 'is-delivered' : 'is-neutral'}`}>{editingProduct.is_active ? 'In the shop' : 'Archived'}</span>
                        <span className={`admin-pill ${editingProduct.stock_count === 0 ? 'is-cancelled' : editingProduct.stock_count <= Number(restockThreshold) ? 'is-pending' : 'is-paid'}`}>{editingProduct.stock_count} in stock</span>
                        <span className="admin-pill is-neutral">{formatCurrency(editingProduct.final_price, currency)}</span>
                      </div>
                    </div>
                    <div className="admin-inline-group">
                      <a className="admin-view-shop" href={`/products/${editingProduct.id}`} target="_blank" rel="noreferrer">
                        <FiExternalLink aria-hidden="true" /> <span>See in shop</span>
                      </a>
                      <button
                        className="admin-icon-button"
                        type="button"
                        aria-label="Close product"
                        onClick={() => setEditingProduct(null)}
                      >
                        <FiX aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <div className="admin-product-page-body">
                  <aside className="admin-product-gallery">
                    {(() => {
                      const gallery = [editingProduct.image_url, ...productImages.filter((image) => image.product_id === editingProduct.id).map((image) => image.image_url)].filter(Boolean)
                      return gallery.length ? (
                        <>
                          <img className="admin-product-hero" src={gallery[0]} alt={editingProduct.name} />
                          {gallery.length > 1 && (
                            <div className="admin-product-image-previews">
                              {gallery.slice(1).map((url) => <img key={url} src={url} alt="" />)}
                            </div>
                          )}
                        </>
                      ) : <div className="admin-product-hero is-empty"><FiImage aria-hidden="true" /> No photo yet</div>
                    })()}
                    <label className="admin-field admin-upload-field">
                      <span>Change photos</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        multiple
                        onChange={(event) => {
                          const files = Array.from(event.currentTarget.files ?? [])
                          if (files.length > 5) {
                            setErrorMessage('Choose no more than five product images.')
                            event.currentTarget.value = ''
                            setEditingProductFiles([])
                            return
                          }
                          setErrorMessage('')
                          setEditingProductFiles(files)
                        }}
                      />
                      <small className="admin-field-hint">{editingProductFiles.map((file) => file.name).join(' · ') || 'Up to 5 photos. They replace the current ones. Leave empty to keep them.'}</small>
                    </label>
                  </aside>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Product name</span>
                      <input
                        required
                        value={editingProduct.name}
                        onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Category</span>
                      <select
                        required
                        value={editingProduct.category_id ?? ''}
                        onChange={(event) => {
                          const category = productCategories.find((item) => item.id === event.target.value)
                          if (category) setEditingProduct({ ...editingProduct, category_id: category.id, product_type: category.name })
                        }}
                      >
                        <option value="">Select a category</option>
                        {productCategories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Price ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        required
                        value={editingProduct.base_price}
                        onChange={(event) => setEditingProduct({
                          ...editingProduct,
                          base_price: Number(event.target.value),
                        })}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Discount (%)</span>
                      <input type="number" min={editingProduct.minimum_discount_percent} max={editingProduct.maximum_discount_percent} step="0.01" value={editingProductDiscount} onChange={(event) => setEditingProductDiscount(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Minimum discount (%)</span>
                      <input type="number" min="0" max={editingProduct.maximum_discount_percent} step="0.01" value={editingProduct.minimum_discount_percent} onChange={(event) => setEditingProduct({ ...editingProduct, minimum_discount_percent: Number(event.target.value) })} />
                    </label>
                    <label className="admin-field">
                      <span>Maximum discount (%)</span>
                      <input type="number" min={editingProduct.minimum_discount_percent} max="100" step="0.01" value={editingProduct.maximum_discount_percent} onChange={(event) => setEditingProduct({ ...editingProduct, maximum_discount_percent: Number(event.target.value) })} />
                    </label>
                    <label className="admin-field">
                      <span>Supplier phone</span>
                      <input type="tel" value={editingProduct.supplier_phone ?? ''} onChange={(event) => setEditingProduct({ ...editingProduct, supplier_phone: event.target.value || null })} />
                    </label>
                    <label className="admin-field">
                      <span>Supplier email</span>
                      <input type="email" value={editingProduct.supplier_email ?? ''} onChange={(event) => setEditingProduct({ ...editingProduct, supplier_email: event.target.value || null })} />
                    </label>
                    <div className="admin-field-full admin-odin">
                      <button className="btn btn-secondary admin-odin-button" type="button" disabled={odinBusy !== ''} onClick={() => void writeWithOdin('edit')}>
                        <FiZap aria-hidden="true" />
                        {odinBusy === 'edit' ? 'Odin is writing…' : 'Write with Odin AI'}
                      </button>
                      <small>Odin looks at the photo and drafts the name, description and category. Check it before saving.</small>
                    </div>
                    <label className="admin-field admin-field-full">
                      <span>Description</span>
                      <textarea
                        rows={4}
                        value={editingProduct.description}
                        onChange={(event) => setEditingProduct({ ...editingProduct, description: event.target.value })}
                      />
                    </label>
                  </div>
                  </div>
                  <div className="admin-dialog-actions">
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => setEditingProduct(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busyAction === `edit-${editingProduct.id}`}
                    >
                      {busyAction === `edit-${editingProduct.id}` ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {categoryManagerOpen && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form admin-category-dialog" onSubmit={handleCreateCategory}>
                  <div className="admin-dialog-header">
                    <div>
                      <p className="section-kicker">Product catalog</p>
                      <h2 className="h3">Manage categories</h2>
                    </div>
                    <button className="admin-icon-button" type="button" aria-label="Close category manager" onClick={() => setCategoryManagerOpen(false)}>
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  {(() => {
                    const counts = new Map<string, number>()
                    for (const product of products) {
                      const key = product.category_id ?? `type:${product.product_type.trim().toLowerCase()}`
                      counts.set(key, (counts.get(key) ?? 0) + 1)
                    }
                    const known = new Set(productCategories.map((category) => category.name.trim().toLowerCase()))
                    const untracked = [...new Set(products.map((product) => product.product_type.trim()).filter(Boolean))]
                      .filter((type) => !known.has(type.toLowerCase()))
                    return productCategories.length || untracked.length ? (
                      <ul className="admin-category-list">
                        {productCategories.map((category) => {
                          const count = (counts.get(category.id) ?? 0) + (counts.get(`type:${category.name.trim().toLowerCase()}`) ?? 0)
                          return (
                            <li key={category.id}>
                              <strong>{category.name}</strong>
                              <span className="admin-pill is-neutral">{count} {count === 1 ? 'product' : 'products'}</span>
                              <button
                                className="admin-icon-button admin-tooltip"
                                type="button"
                                aria-label={`Delete category ${category.name}`}
                                data-tooltip={count ? 'Move its products first' : 'Delete category'}
                                title={count ? 'Move its products first' : 'Delete category'}
                                disabled={busyAction === `delete-category-${category.id}`}
                                onClick={() => void handleDeleteCategory(category, count)}
                              ><FiTrash2 aria-hidden="true" /></button>
                            </li>
                          )
                        })}
                        {untracked.map((type) => {
                          const count = counts.get(`type:${type.toLowerCase()}`) ?? 0
                          return <li key={type}><strong>{type}</strong><span className="admin-pill is-pending" title="Used by products but not saved as a category. Save it below to manage it.">{count} {count === 1 ? 'product' : 'products'} · not saved</span></li>
                        })}
                      </ul>
                    ) : <p className="admin-muted">No categories are set up for this store yet.</p>
                  })()}
                  <label className="admin-field">
                    <span>New category name</span>
                    <input required value={categoryNameInput} onChange={(event) => setCategoryNameInput(event.target.value)} />
                  </label>
                  <div className="admin-dialog-actions">
                    <button className="btn btn-secondary" type="button" onClick={() => setCategoryManagerOpen(false)}>Close</button>
                    <button className="btn btn-primary" type="submit" disabled={busyAction === 'create-product-category'}>
                      {busyAction === 'create-product-category' ? 'Saving...' : 'Save category'}
                    </button>
                  </div>
                </form>
              </div>
            )}

            {adjustingStockProduct && (
              <div className="admin-dialog-backdrop">
                <form
                  className="admin-dialog admin-form admin-stock-dialog"
                  onSubmit={(event) => {
                    event.preventDefault()
                    void adjustProductStock(
                      adjustingStockProduct,
                      stockAdjustment,
                      stockReason,
                      stockNote,
                    )
                  }}
                >
                  <div className="admin-dialog-header">
                    <h2 className="h3">Adjust Stock</h2>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close stock adjustment"
                      onClick={() => setAdjustingStockProduct(null)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  <p>{adjustingStockProduct.name} · Current stock: {adjustingStockProduct.stock_count}</p>
                  <label className="admin-field">
                    <span>Change quantity (use a negative number to reduce stock)</span>
                    <input
                      type="number"
                      step="1"
                      required
                      value={stockAdjustment}
                      onChange={(e) => setStockAdjustment(e.target.value)}
                    />
                  </label>
                  <label className="admin-field">
                    <span>Movement type</span>
                    <select
                      value={stockReason}
                      onChange={(e) => setStockReason(e.target.value as 'adjustment' | 'purchase')}
                    >
                      <option value="adjustment">Stock correction</option>
                      <option value="purchase">Received supplier stock</option>
                    </select>
                  </label>
                  <label className="admin-field">
                    <span>Note</span>
                    <input value={stockNote} onChange={(e) => setStockNote(e.target.value)} />
                  </label>
                  <div className="admin-dialog-actions">
                    <button
                      className="btn btn-secondary"
                      type="button"
                      onClick={() => setAdjustingStockProduct(null)}
                    >
                      Cancel
                    </button>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busyAction === `stock-${adjustingStockProduct.id}`}
                    >
                      Save Stock
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'inventory' && (
          <div className="admin-section-stack">
            {productInventoryNavigation}
            <section className="admin-card">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Stock control</p>
                  <h2 className="h3">
                    {inventoryView === 'movements'
                      ? 'Inventory movements'
                      : inventoryView === 'requests'
                        ? 'Customer product requests'
                        : 'Inventory'}
                  </h2>
                  <p className="admin-muted">
                    {totalUnitsInStock.toLocaleString('en-KE')} units · {lowStockProducts.length} low stock · {openProductRequests.length} open customer requests
                  </p>
                </div>
              </div>
              <div className="admin-section-tabs admin-inventory-tabs" role="tablist" aria-label="Inventory views">
                {([
                  ['all', 'All stock'],
                  ['low-stock', 'Low stock'],
                  ['available', 'Available'],
                  ['requests', 'Customer requests'],
                  ['movements', 'Inventory movements'],
                ] as const).map(([view, label]) => (
                  <button
                    key={view}
                    className={inventoryView === view ? 'is-active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={inventoryView === view}
                    onClick={() => setInventoryView(view)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <div className="admin-products-toolbar">
                <label className="admin-search-field">
                  <FiSearch aria-hidden="true" />
                  <input
                    type="search"
                    value={inventorySearch}
                    onChange={(event) => setInventorySearch(event.target.value)}
                    placeholder="Search inventory"
                    aria-label="Search inventory"
                  />
                </label>
                {inventoryView !== 'requests' && inventoryView !== 'movements' && (
                  <label className="admin-threshold-field">
                    <span>Low at</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={restockThreshold}
                      onChange={(event) => setRestockThreshold(event.target.value)}
                      aria-label="Low stock threshold"
                    />
                  </label>
                )}
                {inventoryView === 'all' && (
                  <button className="btn btn-primary admin-action-button" type="button" onClick={() => setActiveTab('restocking')}>
                    View restocking queue
                  </button>
                )}
                {inventoryView === 'requests' && (
                  <button className="btn btn-primary admin-action-button" type="button" onClick={() => setProductRequestFormOpen(true)}>
                    Log customer request
                  </button>
                )}
              </div>
              <div className="admin-table-wrap">
                {inventoryView === 'movements' ? (
                  <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Product</th>
                      <th>Stock change</th>
                      <th>Reason</th>
                      <th>Recorded by</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInventoryMovements.map((movement) => (
                      <tr key={movement.id}>
                        <td>{new Date(movement.created_at).toLocaleString('en-KE', { timeZone: storeTimeZone })}</td>
                        <td>{products.find((product) => product.id === movement.product_id)?.name ?? 'Archived product'}</td>
                        <td className={movement.quantity_change > 0 ? 'admin-positive' : 'admin-negative'}>
                          {movement.quantity_change > 0 ? '+' : ''}{movement.quantity_change}
                        </td>
                        <td>{movement.reason.replace(/_/g, ' ')}</td>
                        <td>{movement.created_by === session?.user.id ? 'You' : movement.created_by ? 'Store team' : 'System'}</td>
                        <td>{movement.note || '—'}</td>
                      </tr>
                    ))}
                    {filteredInventoryMovements.length === 0 && (
                      <tr><td className="admin-empty-cell" colSpan={6}>{inventoryMovements.length === 0 ? 'No inventory movements have been recorded.' : 'No movements match this search.'}</td></tr>
                    )}
                  </tbody>
                  </table>
                ) : inventoryView === 'requests' ? (
                  <table className="admin-table">
                    <thead><tr><th>Requested item</th><th>Customer</th><th>Source / date</th><th>Qty</th><th>Status</th><th>Contact</th></tr></thead>
                    <tbody>
                      {filteredProductRequests.map((request) => (
                      <tr key={request.id}>
                        <td><strong>{request.product_name}</strong>{request.notes && <small>{request.notes}</small>}</td>
                        <td><strong>{request.customer_name}</strong><small>{request.customer_email || request.customer_phone || 'No contact provided'}</small></td>
                        <td>{request.source}<small>{new Date(request.created_at).toLocaleDateString('en-KE', { timeZone: storeTimeZone })}</small></td>
                        <td>{request.quantity}</td>
                        <td>
                          <select
                            aria-label={`Update request status for ${request.product_name}`}
                            value={request.status}
                            disabled={busyAction === `request-${request.id}`}
                            onChange={(event) => void updateProductRequestStatus(request, event.target.value as ProductRequest['status'])}
                          >
                            <option value="open">Open</option>
                            <option value="ordered">Stock ordered</option>
                            <option value="closed">Closed</option>
                          </select>
                        </td>
                        <td>
                          <div className="admin-order-actions">
                            {request.customer_email && <a className="admin-icon-button" href={`mailto:${encodeURIComponent(request.customer_email)}`} aria-label={`Email ${request.customer_name}`}><FiMail aria-hidden="true" /></a>}
                            {request.customer_phone && <a className="admin-icon-button" href={`sms:${request.customer_phone}`} aria-label={`Text ${request.customer_name}`}><FiMessageCircle aria-hidden="true" /></a>}
                            {request.customer_phone && <a className="admin-icon-button" href={getWhatsAppHref(request.customer_phone, `Hello ${request.customer_name}, following up on your request for ${request.product_name}.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${request.customer_name}`}><FiExternalLink aria-hidden="true" /></a>}
                          </div>
                        </td>
                      </tr>
                        ))}
                      {filteredProductRequests.length === 0 && (
                        <tr><td className="admin-empty-cell" colSpan={6}>{productRequests.length === 0 ? 'No customer product requests have been recorded.' : 'No requests match this search.'}</td></tr>
                      )}
                    </tbody>
                  </table>
                ) : (
                  <table className="admin-table admin-inventory-table">
                    <thead>
                      <tr>
                        <th>Product</th>
                        <th>Category</th>
                        <th>Available stock</th>
                        <th>Full price</th>
                        <th>Selling price</th>
                        <th>Discount</th>
                        <th>Last movement</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredInventoryProducts.length === 0 ? (
                        <tr><td className="admin-empty-cell" colSpan={8}>No matching active products.</td></tr>
                      ) : filteredInventoryProducts.map((product) => {
                        const latestMovement = inventoryMovements.find((movement) => movement.product_id === product.id)
                        const currentDiscount = product.base_price > product.final_price
                          ? Math.round((1 - product.final_price / product.base_price) * 10000) / 100
                          : 0
                        return (
                          <tr key={product.id}>
                            <td><strong>{product.name}</strong></td>
                            <td>{product.product_type}</td>
                            <td>
                              <strong>{product.stock_count}</strong>
                              <span className={`admin-stock-badge${product.stock_count <= Number(restockThreshold) ? ' is-low' : ''}`}>
                                {product.stock_count === 0 ? 'Out of stock' : product.stock_count <= Number(restockThreshold) ? 'Low stock' : 'Available'}
                              </span>
                            </td>
                            <td>{formatCurrency(product.base_price, currency)}</td>
                            <td>{formatCurrency(product.final_price, currency)}</td>
                            <td>{currentDiscount}%</td>
                            <td>
                              {latestMovement ? (
                                <>
                                  <strong>{latestMovement.quantity_change > 0 ? '+' : ''}{latestMovement.quantity_change}</strong>
                                  <small>{latestMovement.reason.replace(/_/g, ' ')} · {new Date(latestMovement.created_at).toLocaleDateString('en-KE', { timeZone: storeTimeZone })}</small>
                                  <small>{latestMovement.created_by === session?.user.id ? 'You' : latestMovement.created_by ? 'Store team' : 'System'}</small>
                                </>
                              ) : 'No movement recorded'}
                            </td>
                            <td>
                              <div className="admin-order-actions">
                                <button
                                  className="admin-icon-button admin-tooltip"
                                  type="button"
                                  aria-label={`Adjust stock for ${product.name}`}
                                  data-tooltip="Adjust stock"
                                  title="Adjust stock"
                                  onClick={() => {
                                    setAdjustingStockProduct(product)
                                    setStockAdjustment('1')
                                    setStockReason('adjustment')
                                    setStockNote('Inventory correction')
                                  }}
                                ><FiEdit2 aria-hidden="true" /></button>
                                {product.supplier_email && (
                                  <a className="admin-icon-button admin-tooltip" href={`mailto:${encodeURIComponent(product.supplier_email)}`} aria-label={`Email supplier for ${product.name}`} data-tooltip="Email supplier" title="Email supplier">
                                    <FiMail aria-hidden="true" />
                                  </a>
                                )}
                                {product.restock_url && (
                                  <a className="admin-icon-button admin-tooltip" href={product.restock_url} target="_blank" rel="noreferrer" aria-label={`Visit order page for ${product.name}`} data-tooltip="Visit order page" title="Visit order page">
                                    <FiExternalLink aria-hidden="true" />
                                  </a>
                                )}
                              </div>
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </div>
              {inventoryView === 'requests' && productRequests.length === 0 && (
                <p className="admin-empty-state">No customer requests have been recorded.</p>
              )}
            </section>

            {productRequestFormOpen && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form" onSubmit={handleCreateProductRequest}>
                  <div className="admin-dialog-header">
                    <div><p className="section-kicker">Customer demand</p><h2 className="h3">Log an unavailable item request</h2></div>
                    <button className="admin-icon-button" type="button" aria-label="Close request form" onClick={() => setProductRequestFormOpen(false)}><FiX aria-hidden="true" /></button>
                  </div>
                  <div className="admin-form-grid">
                    <label className="admin-field"><span>Product requested</span><input required value={requestProductName} onChange={(event) => setRequestProductName(event.target.value)} /></label>
                    <label className="admin-field"><span>Customer name</span><input required value={requestCustomerName} onChange={(event) => setRequestCustomerName(event.target.value)} /></label>
                    <label className="admin-field"><span>Customer email</span><input type="email" value={requestCustomerEmail} onChange={(event) => setRequestCustomerEmail(event.target.value)} /></label>
                    <label className="admin-field"><span>Customer phone</span><input type="tel" value={requestCustomerPhone} onChange={(event) => setRequestCustomerPhone(event.target.value)} /></label>
                    <label className="admin-field"><span>Quantity requested</span><input type="number" min="1" step="1" required value={requestQuantity} onChange={(event) => setRequestQuantity(event.target.value)} /></label>
                    <label className="admin-field"><span>Request came from</span><select value={requestSource} onChange={(event) => setRequestSource(event.target.value as ProductRequest['source'])}><option value="website">Website</option><option value="whatsapp">WhatsApp</option><option value="phone">Phone</option><option value="social">Social media</option><option value="other">Other</option></select></label>
                    <label className="admin-field admin-field-full"><span>Notes</span><textarea rows={3} value={requestNotes} onChange={(event) => setRequestNotes(event.target.value)} /></label>
                  </div>
                  {errorMessage && <p className="admin-error" role="alert">{errorMessage}</p>}
                  <div className="admin-dialog-actions">
                    <button className="btn btn-secondary" type="button" onClick={() => setProductRequestFormOpen(false)}>Cancel</button>
                    <button className="btn btn-primary" type="submit" disabled={busyAction === 'create-product-request'}>{busyAction === 'create-product-request' ? 'Saving...' : 'Save customer request'}</button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'restocking' && (
          <div className="admin-section-stack">
            <section className="admin-card">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Purchasing</p>
                  <h2 className="h3">Restocking queue</h2>
                  <p className="admin-muted">
                    Receive stock here to create a purchase movement and update on-hand quantities.
                  </p>
                </div>
                <div className="admin-inline-group">
                  <label className="admin-search-field">
                    <FiSearch aria-hidden="true" />
                    <input
                      type="search"
                      value={restockSearch}
                      onChange={(event) => setRestockSearch(event.target.value)}
                      placeholder="Search products"
                      aria-label="Search restocking products"
                    />
                  </label>
                  <label className="admin-threshold-field">
                    <span>Low stock at</span>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={restockThreshold}
                      onChange={(event) => setRestockThreshold(event.target.value)}
                      aria-label="Low stock threshold"
                    />
                  </label>
                </div>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Stock now</th>
                      <th>Restock source / supplier</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRestockProducts.length === 0 ? (
                      <tr><td className="admin-empty-cell" colSpan={4}>No products match this restocking queue.</td></tr>
                    ) : filteredRestockProducts.map((product) => (
                      <tr key={product.id}>
                        <td>
                          <strong>{product.name}</strong>
                          <div className="admin-muted">{product.product_type}</div>
                        </td>
                        <td>
                          <span className={`admin-stock-badge${product.stock_count <= Number(restockThreshold) ? ' is-low' : ''}`}>
                            {product.stock_count} left
                          </span>
                        </td>
                        <td>
                          {product.supplier_email && <a href={`mailto:${encodeURIComponent(product.supplier_email)}`}>{product.supplier_email}</a>}
                          {product.supplier_phone && <small><a href={`tel:${product.supplier_phone}`}>{product.supplier_phone}</a></small>}
                          {product.restock_url && <small><a href={product.restock_url} target="_blank" rel="noreferrer">Supplier order link <FiExternalLink aria-hidden="true" /></a></small>}
                          {!product.restock_url && !product.supplier_email && !product.supplier_phone && (
                            <button className="admin-text-button" type="button" onClick={() => { setActiveTab('products'); openProductEditor(product) }}>
                              Add supplier details
                            </button>
                          )}
                        </td>
                        <td>
                          <div className="admin-order-actions">
                            <button
                              className="btn btn-primary admin-action-button"
                              type="button"
                              onClick={() => {
                                setAdjustingStockProduct(product)
                                setStockAdjustment('1')
                                setStockReason('purchase')
                                setStockNote('Supplier restock received')
                              }}
                            ><FiTruck aria-hidden="true" /> Receive stock</button>
                            <a className="btn btn-secondary admin-action-button" href={product.restock_url || 'https://www.shein.com/'} target="_blank" rel="noreferrer">
                              <FiExternalLink aria-hidden="true" /> Visit order page
                            </a>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
            <section className="admin-card admin-table-wrap">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Restock history</p>
                  <h2 className="h3">Received stock</h2>
                </div>
              </div>
              {inventoryMovements.filter((movement) => ['purchase', 'restock'].includes(movement.reason)).length === 0 ? (
                <p className="admin-muted">Received stock entries will appear here after stock is recorded.</p>
              ) : (
                <table className="admin-table">
                  <thead><tr><th>Date</th><th>Product</th><th>Received</th><th>Restock source</th><th>Supplier order</th></tr></thead>
                  <tbody>{inventoryMovements.filter((movement) => ['purchase', 'restock'].includes(movement.reason)).map((movement) => {
                    const product = products.find((candidate) => candidate.id === movement.product_id)
                    return (
                      <tr key={movement.id}>
                        <td>{new Date(movement.created_at).toLocaleString('en-KE', { timeZone: storeTimeZone })}</td>
                        <td>{product?.name ?? 'Archived product'}</td>
                        <td className="admin-positive">+{movement.quantity_change}</td>
                        <td>{movement.note || product?.supplier_email || product?.supplier_phone || 'Supplier restock'}</td>
                        <td>{product?.restock_url ? <a href={product.restock_url} target="_blank" rel="noreferrer">Open order page <FiExternalLink aria-hidden="true" /></a> : <a href="https://www.shein.com/" target="_blank" rel="noreferrer">Open Shein <FiExternalLink aria-hidden="true" /></a>}</td>
                      </tr>
                    )
                  })}</tbody>
                </table>
              )}
            </section>
          </div>
        )}

        {activeTab === 'customers' && (
          <div className="admin-section-stack">
            <section className="admin-card admin-table-wrap">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Customer relationships</p>
                  <h2 className="h3">Customers</h2>
                  <p className="admin-muted">Everyone who ordered or created an account. A name with @ has an account.</p>
                </div>
                <label className="admin-search-field">
                  <FiSearch aria-hidden="true" />
                  <input
                    type="search"
                    value={customerSearch}
                    onChange={(event) => setCustomerSearch(event.target.value)}
                    placeholder="Name, phone, or email"
                    aria-label="Search customers"
                  />
                </label>
              </div>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Recent order</th>
                    <th>Total spent</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {customerSummaries
                    .filter((customer) =>
                      `${customer.name} ${customer.phone} ${customer.email} ${customer.username}`
                        .toLowerCase()
                        .includes(customerSearch.trim().toLowerCase()),
                    )
                    .map((customer) => {
                      const contactUrl = getWhatsAppHref(
                        customer.phone,
                        `Hello ${customer.name}, this is Sayara Aesthetics.`,
                      )
                      const recentOrder = orders.find((order) => order.id === customer.lastOrderId)
                      const recentItems = recentOrder
                        ? (orderItemsByOrder.get(recentOrder.id) ?? []).map((item) => `${item.quantity} × ${item.product_name_snapshot}`).join(', ')
                        : ''
                      return (
                        <tr key={customer.key}>
                          <td data-label="Customer">
                            <div className="admin-customer-identity">
                              <span className="admin-row-avatar" aria-hidden="true">{getInitials(customer.name)}</span>
                              <span>
                                <strong>{customer.name}{customer.username && <span className="admin-account-badge">{customer.username}</span>}</strong>
                                <small>{customer.phone || 'No phone number'}</small>
                                {customer.email && <small>{customer.email}</small>}
                              </span>
                            </div>
                          </td>
                          <td data-label="Recent order">
                            {recentOrder ? `#${getOrderRef(recentOrder)}` : '—'}
                            <small>{recentOrder ? recentItems || 'No item details' : 'New account'} · {new Date(customer.lastOrderAt).toLocaleDateString('en-KE', { timeZone: storeTimeZone })} · {customer.orderCount} {customer.orderCount === 1 ? 'order' : 'orders'}</small>
                          </td>
                          <td data-label="Total spent">{formatCurrency(customer.totalSpent, currency)}</td>
                          <td data-label="Contact">
                            <div className="admin-order-actions">
                              {contactUrl && <a className="admin-icon-button admin-tooltip" href={contactUrl} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${customer.name}`} data-tooltip="WhatsApp" title="WhatsApp"><FaWhatsapp aria-hidden="true" /></a>}
                              {customer.email && <a className="admin-icon-button admin-tooltip" href={`mailto:${encodeURIComponent(customer.email)}`} aria-label={`Email ${customer.name}`} data-tooltip="Email" title="Email"><FiMail aria-hidden="true" /></a>}
                              <button className="admin-icon-button admin-tooltip" type="button" disabled={!recentOrder || !customer.email} aria-label={`Email receipt to ${customer.name}`} data-tooltip="Send receipt" title={customer.email ? 'Send receipt' : 'Customer has no email'} onClick={() => recentOrder && handleEmailReceipt(recentOrder)}><FiPrinter aria-hidden="true" /></button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  {customerSummaries.length > 0 && customerSummaries.filter((customer) =>
                    `${customer.name} ${customer.phone} ${customer.email} ${customer.username}`
                      .toLowerCase()
                      .includes(customerSearch.trim().toLowerCase()),
                  ).length === 0 && (
                    <tr><td className="admin-empty-cell" colSpan={4}><EmptyState icon={FiSearch} title="No customers match" action={{ label: 'Clear search', onClick: () => setCustomerSearch('') }} /></td></tr>
                  )}
                  {customerSummaries.length === 0 && (
                    <tr><td className="admin-empty-cell" colSpan={4}><EmptyState icon={FiUsers} title="No customers yet" text="Customers appear here after their first order or when they create an account." /></td></tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {activeTab === 'messages' && adminStore && <AdminMessages storeId={adminStore.id} />}

        {activeTab === 'reviews' && (
          <div className="admin-section-stack">
            <section className="admin-card admin-table-wrap">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Customer feedback</p>
                  <h2 className="h3">Product reviews</h2>
                </div>
                <label className="admin-field admin-review-filter">
                  <span>Show</span>
                  <select value={reviewFilter} onChange={(event) => setReviewFilter(event.target.value as typeof reviewFilter)}>
                    <option value="pending">Awaiting review</option>
                    <option value="published">Published</option>
                    <option value="all">All reviews</option>
                  </select>
                </label>
              </div>
              {filteredReviews.length === 0 ? (
                reviews.length === 0 ? (
                  <EmptyState icon={FiStar} title="No reviews yet" text="After an order is delivered, customers are asked to rate what they bought." action={{ label: 'View your shop', onClick: () => window.open('/', '_blank') }} />
                ) : (
                  <EmptyState icon={FiCheckCircle} title={reviewFilter === 'pending' ? 'No reviews waiting' : 'No reviews in this view'} text={reviewFilter === 'pending' ? 'You’ve handled every review. Nice!' : undefined} action={{ label: 'Show all reviews', onClick: () => setReviewFilter('all') }} />
                )
              ) : (
                <div className="admin-review-list">
                  {filteredReviews.map((review) => (
                    <article className="admin-review-card" key={review.id}>
                      {review.customer_photo_url && (
                        <img src={review.customer_photo_url} alt="" loading="lazy" />
                      )}
                      <div className="admin-review-content">
                        <div className="admin-review-heading">
                          <div>
                            <strong>{review.title || `Review by ${review.display_name}`}</strong>
                            <div className="admin-muted">
                              {products.find((product) => product.id === review.product_id)?.name ?? 'Product'} · {review.display_name}
                            </div>
                          </div>
                          <span className="admin-review-rating" aria-label={`${review.rating} out of 5 stars`}>
                            {review.rating}/5
                          </span>
                        </div>
                        <p>{review.body}</p>
                        <div className="admin-review-footer">
                          <small>{new Date(review.created_at).toLocaleDateString('en-KE')}</small>
                          <div className="admin-order-actions">
                            {review.is_approved ? (
                              <>
                                <span className="admin-stock-badge">Published</span>
                                <button
                                  className="btn btn-secondary admin-action-button"
                                  type="button"
                                  disabled={busyAction === `review-${review.id}`}
                                  onClick={() => void updateReviewApproval(review, false)}
                                >
                                  <FiArchive aria-hidden="true" /> Hide
                                </button>
                              </>
                            ) : (
                              <button
                                className="btn btn-primary admin-action-button"
                                type="button"
                                disabled={busyAction === `review-${review.id}`}
                                onClick={() => void updateReviewApproval(review, true)}
                              >
                                <FiCheck aria-hidden="true" /> Publish
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="admin-section-stack">
            <div className="admin-page-heading">
              <div>
                <p className="section-kicker">Store operations</p>
                <h2 className="h3">Orders and carts</h2>
                <p>Review saved carts, follow orders through delivery, and record verified payments.</p>
              </div>
            </div>
            <section className="admin-card admin-orders-page-table" aria-label="Orders and saved carts">
              <div className="admin-orders-toolbar">
                <div className="admin-orders-tabs" role="tablist" aria-label="Orders and carts">
                  <button
                    className={ordersPageView === 'orders' ? 'is-active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={ordersPageView === 'orders'}
                    onClick={() => setOrdersPageView('orders')}
                  >
                    Orders {orders.some((order) => order.status !== 'draft') && <span>{orders.filter((order) => order.status !== 'draft').length}</span>}
                  </button>
                  <button
                    className={ordersPageView === 'carts' ? 'is-active' : ''}
                    type="button"
                    role="tab"
                    aria-selected={ordersPageView === 'carts'}
                    onClick={() => setOrdersPageView('carts')}
                  >
                    Saved carts {draftOrders.length + activeSavedCarts.length > 0 && <span>{draftOrders.length + activeSavedCarts.length}</span>}
                  </button>
                </div>
                <div className="admin-orders-page-filters">
                  {ordersPageView === 'orders' && (
                    <>
                      <label className="admin-select-field">
                        <span className="visually-hidden">Orders date filter</span>
                        <select value={ordersDateMode} onChange={(event) => setOrdersDateMode(event.target.value as OrderDateMode)} aria-label="Filter orders by date">
                          <option value="today">Orders today</option>
                          <option value="all">All orders</option>
                          <option value="custom">Custom date range</option>
                        </select>
                      </label>
                      {ordersDateMode === 'custom' && (
                        <>
                          <label className="admin-date-control">
                            <span>From</span>
                            <input type="date" value={ordersDateFrom} onChange={(event) => setOrdersDateFrom(event.target.value)} aria-label="Orders from date" />
                          </label>
                          <label className="admin-date-control">
                            <span>To</span>
                            <input type="date" value={ordersDateTo} onChange={(event) => setOrdersDateTo(event.target.value)} aria-label="Orders to date" />
                          </label>
                        </>
                      )}
                    </>
                  )}
                  <label className="admin-search-field">
                    <FiSearch aria-hidden="true" />
                    <input
                      type="search"
                      value={ordersPageSearch}
                      onChange={(event) => setOrdersPageSearch(event.target.value)}
                      placeholder="Search order, customer, or item"
                      aria-label="Search orders and saved carts"
                    />
                  </label>
                </div>
              </div>
              {ordersPageView === 'carts' && (
                <p className="admin-cart-visibility-note">
                  Saved carts synced from the storefront appear here alongside draft orders. Estimates use current product prices.
                </p>
              )}
              <div className="admin-table-wrap">
                <table className="admin-table admin-orders-management-table">
                  <thead>
                    <tr>
                      <th>Order</th>
                      <th>Customer</th>
                      <th>Items and total</th>
                      <th>Going to</th>
                      <th>Payment and delivery</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrdersPage.length === 0 &&
                      (ordersPageView === 'orders' || filteredSavedCarts.length === 0) && (
                      <tr>
                        <td className="admin-empty-cell" colSpan={6}>
                          {ordersPageView === 'carts'
                            ? <EmptyState icon={FiInbox} title={activeSavedCarts.length === 0 ? 'No saved carts' : 'No carts match'} text={activeSavedCarts.length === 0 ? 'Carts customers leave behind show up here, so you can follow up.' : undefined} />
                            : orders.filter((order) => order.status !== 'draft').length === 0
                              ? <EmptyState icon={FiShoppingBag} title="No orders yet" text="Your first order will appear here the moment it’s placed." action={{ label: 'View your shop', onClick: () => window.open('/', '_blank') }} />
                              : ordersDateMode === 'today' && !ordersPageSearch
                                ? <EmptyState icon={FiShoppingBag} title="No orders today yet" text="Orders placed today land here first." action={{ label: 'Show all orders', onClick: () => setOrdersDateMode('all') }} />
                                : <EmptyState icon={FiSearch} title="No orders match" action={{ label: 'Clear filters', onClick: () => { setOrdersPageSearch(''); setOrdersDateMode('all') } }} />}
                        </td>
                      </tr>
                    )}
                    {filteredOrdersPage.map((order) => {
                      const customerPhone = order.customer_whatsapp || order.customer_phone
                      const items = orderItemsByOrder.get(order.id) ?? []
                      const payment = paymentSummaryByOrder.get(order.id)
                      const paymentDue = order.status === 'cancelled' ? 0 : Math.max(Number(order.total_amount) - (payment?.received ?? 0), 0)
                      const paymentValue = payment?.received && payment.received >= Number(order.total_amount)
                        ? order.payment_method === 'cash_on_delivery' ? 'cash_received' : order.payment_method === 'card' ? 'card_received' : 'mpesa_received'
                        : payment?.received
                          ? order.payment_method === 'cash_on_delivery' ? 'cash_partial' : order.payment_method === 'card' ? 'card_partial' : 'mpesa_partial'
                          : order.payment_method === 'cash_on_delivery' ? 'cash_on_delivery' : order.payment_method === 'card' ? 'card_pending' : 'mpesa_pending'
                      const paymentTone = paymentDue === 0 ? 'is-paid' : payment?.received ? 'is-partial' : 'is-unpaid'
                      const onlineKey = order.payment_method === 'card' ? 'card' : 'mpesa'
                      const onlineLabel = order.payment_method === 'card' ? 'Card' : 'M-Pesa'
                      const paymentMethodTone = order.payment_method === 'cash_on_delivery' ? 'is-cash' : 'is-mpesa'
                      const deliveryTone = order.delivery_status === 'out_for_delivery'
                        ? 'is-on-way'
                        : order.delivery_status === 'delivered'
                          ? 'is-complete'
                          : order.delivery_status === 'returned'
                            ? 'is-returned'
                            : order.delivery_status === 'failed_delivery' ? 'is-failed' : 'is-awaiting'
                      const orderTone = order.status === 'cancelled' ? 'is-neutral' : ['delivered', 'fulfilled'].some((status) =>
                        status === order.delivery_status || status === order.status)
                        ? 'is-complete'
                        : paymentDue === 0 && order.delivery_status === 'out_for_delivery'
                          ? 'is-on-way'
                          : order.status === 'confirmed' && paymentDue === 0 ? 'is-neutral' : 'is-attention'
                      const deliveryValue = order.delivery_status === 'awaiting_delivery'
                        ? 'preparing'
                        : order.delivery_status
                      const orderPill = getOrderPill(order, paymentDue)
                      const orderThumb = getOrderThumb(order)
                      const contactUrl = getWhatsAppHref(
                        customerPhone,
                        `Hello ${order.customer_name}, we are contacting you about your Sayara ${order.status === 'draft' ? 'saved cart' : 'order'} ${getOrderRef(order)}.`,
                      )

                      return (
                        <tr key={order.id}>
                          <td data-label="Order">
                            <strong className={`admin-order-number ${orderTone}`}>#{getOrderRef(order)}</strong>
                            <span className={`admin-pill is-${orderPill.tone}`}>{orderPill.label}</span>
                            <small>{new Date(order.created_at).toLocaleString('en-KE', { timeZone: storeTimeZone, dateStyle: 'medium', timeStyle: 'short' })}</small>
                          </td>
                          <td data-label="Customer">
                            <div className="admin-customer-identity">
                              <span className="admin-row-avatar" aria-hidden="true">{getInitials(order.customer_name)}</span>
                              <span>
                                <strong>{order.customer_name}</strong>
                                <small>{customerPhone || order.customer_email || 'No contact details'}</small>
                              </span>
                            </div>
                          </td>
                          <td data-label="Items">
                            <div className="admin-order-items has-thumb">
                              {orderThumb && <img className="admin-row-thumb" src={orderThumb} alt="" loading="lazy" />}
                              <span className="admin-order-item-names">
                                {items.length > 0
                                  ? items.map((item) => <span key={item.id}>{item.quantity} × {item.product_name_snapshot}</span>)
                                  : <span>{order.order_source} {order.status === 'draft' ? 'cart' : 'order'}</span>}
                              </span>
                            </div>
                            <strong className="admin-order-total">{formatCurrency(Number(order.total_amount), order.currency_code)}</strong>
                          </td>
                          <td data-label="Going to">{renderDestination(order)}</td>
                          <td data-label="Payment & delivery">
                            {order.status === 'draft' ? (
                              <span className="admin-order-state">Set after cart confirmation</span>
                            ) : order.status === 'cancelled' ? (
                              <span className="admin-order-state is-cancelled">
                                {payment?.received ? `Cancelled · refund ${formatCurrency(payment.received, order.currency_code)}` : 'Cancelled'}
                              </span>
                            ) : (
                              <div className="admin-order-status-selects">
                                <select
                                  className={`admin-payment-select ${paymentMethodTone} ${paymentTone}`}
                                  aria-label={`Payment status and method for ${order.id.slice(0, 8)}`}
                                  value={paymentValue}
                                  disabled={busyAction === `order-${order.id}`}
                                  onChange={(event) => {
                                    const value = event.target.value
                                    if (value === 'cash_on_delivery') {
                                      void updateOrderStatus(order, { payment_method: 'cash_on_delivery' })
                                    } else if (value === `${onlineKey}_pending`) {
                                      void updateOrderStatus(order, { payment_method: onlineKey })
                                    } else if (value.startsWith(`${onlineKey}_`)) {
                                      openPaymentFormForOrder(order, onlineKey)
                                    } else if (value.startsWith('cash_')) {
                                      openPaymentFormForOrder(order, 'cash_on_delivery')
                                    }
                                  }}
                                >
                                  <option value="cash_on_delivery">Cash on delivery</option>
                                  <option value={`${onlineKey}_pending`}>{onlineLabel} · not paid</option>
                                  <option value={`${onlineKey}_partial`}>{onlineLabel} · partly paid</option>
                                  <option value={`${onlineKey}_received`} disabled={paymentDue === 0}>{onlineLabel} · done</option>
                                  <option value="cash_partial">Cash on delivery · partly paid</option>
                                  <option value="cash_received" disabled={paymentDue === 0}>Cash on delivery · done</option>
                                </select>
                                <select
                                  className={`admin-delivery-select ${deliveryTone}`}
                                  aria-label={`Delivery status for ${order.id.slice(0, 8)}`}
                                  value={deliveryValue}
                                  disabled={busyAction === `order-${order.id}`}
                                  onChange={(event) => void updateOrderStatus(order, {
                                    // Working on an order means it has been accepted.
                                    ...(order.status === 'pending_confirmation' && event.target.value !== 'awaiting_fulfillment' ? { status: 'confirmed' } : {}),
                                    delivery_status: event.target.value as Order['delivery_status'],
                                  })}
                                >
                                  <option value="awaiting_fulfillment">Awaiting</option>
                                  <option value="preparing">Packaging</option>
                                  <option value="out_for_delivery">On the way</option>
                                  <option value="delivered">Delivered</option>
                                  <option value="failed_delivery">Failed delivery</option>
                                  <option value="returned">Returned</option>
                                </select>
                                <small className={`admin-payment-status ${paymentTone}`}>{payment?.status ?? 'Awaiting payment'}</small>
                              </div>
                            )}
                          </td>
                          <td data-label="Actions">
                            <div className="admin-order-actions">
                              {order.status === 'draft' ? (
                                <>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Convert cart ${order.id.slice(0, 8)} to order`}
                                    data-tooltip="Convert to order"
                                    title="Convert to order"
                                    disabled={busyAction === `order-${order.id}`}
                                    onClick={async () => {
                                      const confirmed = await confirmAction({
                                        title: 'Turn this cart into an order?',
                                        body: `${order.customer_name}’s saved cart becomes a new order waiting for your confirmation.`,
                                        confirmLabel: 'Create order',
                                      })
                                      if (confirmed) void updateOrderStatus(order, { status: 'pending_confirmation' })
                                    }}
                                  ><FiCheck aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Edit saved cart ${order.id.slice(0, 8)}`}
                                    data-tooltip="Edit"
                                    title="Edit"
                                    onClick={() => openOrderEditor(order)}
                                  ><FiEdit2 aria-hidden="true" /></button>
                                  {contactUrl && (
                                    <a className="admin-icon-button admin-tooltip" href={contactUrl} target="_blank" rel="noreferrer" aria-label={`Contact ${order.customer_name}`} data-tooltip="Contact" title="Contact">
                                      <FiMessageCircle aria-hidden="true" />
                                    </a>
                                  )}
                                </>
                              ) : (
                                <>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`View order ${getOrderRef(order)}`}
                                    data-tooltip="View"
                                    title="View"
                                    onClick={() => setViewingOrder(order)}
                                  ><FiEye aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Dispatch order ${order.id.slice(0, 8)}`}
                                    data-tooltip="Dispatch"
                                    title="Dispatch"
                                    disabled={busyAction === `order-${order.id}` || order.status === 'cancelled' || ['out_for_delivery', 'delivered'].includes(order.delivery_status)}
                                    onClick={() => void updateOrderStatus(order, {
                                      ...(order.status === 'pending_confirmation' ? { status: 'confirmed' } : {}),
                                      delivery_status: 'out_for_delivery',
                                    })}
                                  ><FiTruck aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Edit order ${order.id.slice(0, 8)}`}
                                    data-tooltip="Edit"
                                    title="Edit"
                                    onClick={() => openOrderEditor(order)}
                                  ><FiEdit2 aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Record payment for order ${order.id.slice(0, 8)}`}
                                    data-tooltip="Record payment"
                                    title="Record payment"
                                    disabled={paymentDue <= 0 || order.status === 'cancelled'}
                                    onClick={() => openPaymentFormForOrder(order)}
                                  ><FiDollarSign aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip"
                                    type="button"
                                    aria-label={`Show receipt for order ${order.id.slice(0, 8)}`}
                                    data-tooltip="Receipt"
                                    title="Receipt"
                                    onClick={() => handlePrintReceipt(order)}
                                  ><FiPrinter aria-hidden="true" /></button>
                                  <button
                                    className="admin-icon-button admin-tooltip is-danger"
                                    type="button"
                                    aria-label={`Delete order ${getOrderRef(order)}`}
                                    data-tooltip="Delete order"
                                    title="Delete order"
                                    disabled={busyAction === `order-${order.id}`}
                                    onClick={() => void handleDeleteOrder(order)}
                                  ><FiTrash2 aria-hidden="true" /></button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                    {ordersPageView === 'carts' && filteredSavedCarts.map((cart) => {
                      const lineItems = getCartLineItems(cart)
                      const estimate = lineItems.reduce((sum, item) => {
                        const product = products.find((candidate) => candidate.id === item.productId)
                        return sum + (product?.final_price ?? 0) * item.quantity
                      }, 0)
                      const contactPhone = cart.customer_phone
                      const whatsapp = getWhatsAppHref(
                        contactPhone,
                        `Hello ${cart.customer_name || 'there'}, you still have items in your Sayara cart. Would you like help completing your order?`,
                      )
                      return (
                        <tr key={cart.cart_token}>
                          <td data-label="Cart">
                            <strong className="admin-order-number is-neutral">Cart #{cart.cart_token.slice(0, 8).toUpperCase()}</strong>
                            <span className="admin-pill is-neutral">Saved cart</span>
                            <small>{new Date(cart.updated_at).toLocaleString('en-KE', { timeZone: storeTimeZone, dateStyle: 'medium', timeStyle: 'short' })}</small>
                          </td>
                          <td data-label="Shopper">
                            <div className="admin-customer-identity">
                              <span className="admin-row-avatar" aria-hidden="true">{cart.customer_name ? getInitials(cart.customer_name) : <FiUsers />}</span>
                              <span>
                                <strong>{cart.customer_name || 'Guest shopper'}</strong>
                                <small>{contactPhone || cart.customer_email || `Browsing since ${formatRelativeTime(cart.created_at)} · active ${formatRelativeTime(cart.updated_at)}`}</small>
                                {describeCartVisitor(cart) && <small className="admin-visitor-line">{describeCartVisitor(cart)}</small>}
                              </span>
                            </div>
                          </td>
                          <td data-label="Items">
                            <div className="admin-order-items">
                              {lineItems.map((item) => {
                                const product = products.find((candidate) => candidate.id === item.productId)
                                return <span key={item.productId}>{item.quantity} × {product?.name || 'Unavailable product'}</span>
                              })}
                            </div>
                            <strong className="admin-order-total">Current estimate: {formatCurrency(estimate, currency)}</strong>
                          </td>
                          <td data-label="Going to"><span className="admin-muted">Not chosen yet</span></td>
                          <td data-label="Status"><span className="admin-pill is-neutral">Not ordered yet</span></td>
                          <td data-label="Actions">
                            <div className="admin-order-actions">
                              {whatsapp && <a className="admin-icon-button admin-tooltip" href={whatsapp} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${cart.customer_name || 'customer'}`} data-tooltip="WhatsApp" title="WhatsApp"><FaWhatsapp aria-hidden="true" /></a>}
                              {cart.customer_email && <a className="admin-icon-button admin-tooltip" href={`mailto:${encodeURIComponent(cart.customer_email)}`} aria-label={`Email ${cart.customer_name || 'customer'}`} data-tooltip="Email" title="Email"><FiMail aria-hidden="true" /></a>}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>
            {viewingOrder && (
              <div className="admin-dialog-backdrop">
                <section
                  className="admin-dialog admin-order-detail"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="admin-order-detail-title"
                >
                  <div className="admin-dialog-header">
                    <div>
                      <p className="section-kicker">Order details</p>
                      <h2 className="h3" id="admin-order-detail-title">
                        #{getOrderRef(viewingOrder)}
                        {isDashboardDemoOrder(viewingOrder) && <span className="admin-demo-badge">DEMO</span>}
                      </h2>
                    </div>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close order details"
                      onClick={() => setViewingOrder(null)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  <div className="admin-order-detail-grid">
                    <div>
                      <span className="admin-muted">Customer</span>
                      <strong>{viewingOrder.customer_name}</strong>
                      <span>{viewingOrder.customer_phone || 'No phone number'}</span>
                      {viewingOrder.customer_email && <span>{viewingOrder.customer_email}</span>}
                    </div>
                    <div>
                      <span className="admin-muted">Order status</span>
                      <strong>{viewingOrder.status.replace(/_/g, ' ')}</strong>
                      <span>
                        Payment: {paymentSummaryByOrder.get(viewingOrder.id)?.status ?? 'Awaiting payment'}
                      </span>
                      <span>Delivery: {viewingOrder.delivery_status.replace(/_/g, ' ')}</span>
                    </div>
                    <div>
                      <span className="admin-muted">Delivery address</span>
                      <strong>{[viewingOrder.delivery_town, viewingOrder.delivery_county].filter(Boolean).join(', ') || viewingOrder.delivery_method || 'Not specified'}</strong>
                      {viewingOrder.pickup_provider && <span>Pickup: {viewingOrder.pickup_provider}</span>}
                      <span>{viewingOrder.delivery_address || 'No delivery address provided'}</span>
                      {viewingOrder.delivery_instructions && <span>{viewingOrder.delivery_instructions}</span>}
                    </div>
                    <div>
                      <span className="admin-muted">Order total</span>
                      <strong>{formatCurrency(Number(viewingOrder.total_amount), viewingOrder.currency_code)}</strong>
                      {Number(viewingOrder.delivery_fee) > 0 && (
                        <span>Includes delivery {formatCurrency(Number(viewingOrder.delivery_fee), viewingOrder.currency_code)}</span>
                      )}
                      <span>{new Date(viewingOrder.created_at).toLocaleString('en-KE')}</span>
                      <span>Source: {viewingOrder.order_source}</span>
                    </div>
                    {viewingOrder.recipient_name && (
                      <div>
                        <span className="admin-muted">Gift for</span>
                        <strong>{viewingOrder.recipient_name}</strong>
                        <span>{[viewingOrder.recipient_phone, viewingOrder.recipient_email].filter(Boolean).join(' · ')}</span>
                        {viewingOrder.recipient_note && <span>“{viewingOrder.recipient_note}”</span>}
                      </div>
                    )}
                  </div>
                  {payments.filter((payment) => payment.order_id === viewingOrder.id && payment.status === 'pending').map((payment) => (
                    <div className="admin-push-prompt" key={payment.id}>
                      <FiCreditCard aria-hidden="true" />
                      <p>
                        Customer sent {payment.method === 'mpesa' ? 'M-Pesa' : payment.method.replace(/_/g, ' ')} code <strong>{payment.provider_reference || '—'}</strong> for {formatCurrency(Number(payment.amount), payment.currency_code)}. Check it on your statement before confirming.
                      </p>
                      <button className="btn btn-primary" type="button" disabled={busyAction === `payment-${payment.id}`} onClick={() => void resolveSubmittedPayment(payment, 'received')}>Money received</button>
                      <button className="btn btn-secondary" type="button" disabled={busyAction === `payment-${payment.id}`} onClick={() => void resolveSubmittedPayment(payment, 'failed')}>Reject code</button>
                    </div>
                  ))}
                  <div className="admin-order-detail-items">
                    <h3 className="h3">Items</h3>
                    {(orderItemsByOrder.get(viewingOrder.id) ?? []).map((item) => {
                      const image =
                        item.product_image_snapshot ||
                        products.find((product) => product.id === item.product_id)?.image_url ||
                        '/assets/images/product-01.jpg'
                      return (
                        <article className="admin-order-detail-item" key={item.id}>
                          <img src={image} alt={item.product_name_snapshot} loading="lazy" />
                          <div>
                            <strong>{item.product_name_snapshot}{item.variant_label && ` (${item.variant_label})`}</strong>
                            <span>{item.quantity} × {formatCurrency(Number(item.unit_price), viewingOrder.currency_code)}</span>
                          </div>
                          <strong>{formatCurrency(Number(item.line_total), viewingOrder.currency_code)}</strong>
                        </article>
                      )
                    })}
                    {(orderItemsByOrder.get(viewingOrder.id) ?? []).length === 0 && (
                      <p className="admin-muted">No item details were saved for this order.</p>
                    )}
                  </div>
                  <div className="admin-dialog-actions">
                    {viewingOrder.status === 'pending_confirmation' && (
                      <button
                        className="btn btn-primary"
                        type="button"
                        onClick={() => {
                          void updateOrderStatus(viewingOrder, { status: 'confirmed' })
                          setViewingOrder(null)
                        }}
                      >
                        <FiCheck aria-hidden="true" /> Confirm order
                      </button>
                    )}
                    {!['draft', 'cancelled', 'fulfilled'].includes(viewingOrder.status) && (
                      <button
                        className="btn btn-secondary"
                        type="button"
                        onClick={async () => {
                          const order = viewingOrder
                          const confirmed = await confirmAction({
                            title: `Cancel order ${getOrderRef(order)}?`,
                            body: `${order.customer_name}’s items go back into stock. Remember to refund any money you already received.`,
                            confirmLabel: 'Cancel order',
                            cancelLabel: 'Keep order',
                            danger: true,
                          })
                          if (!confirmed) return
                          void updateOrderStatus(order, { status: 'cancelled' })
                          setViewingOrder(null)
                        }}
                      >
                        <FiX aria-hidden="true" /> Cancel order
                      </button>
                    )}
                    <button className="btn btn-secondary admin-btn-danger-outline" type="button" onClick={() => void handleDeleteOrder(viewingOrder)}>
                      <FiTrash2 aria-hidden="true" /> Delete order
                    </button>
                    <button className="btn btn-secondary" type="button" onClick={() => openOrderEditor(viewingOrder)}>
                      <FiEdit2 aria-hidden="true" /> Edit order
                    </button>
                    <button className="btn btn-secondary" type="button" onClick={() => handlePrintReceipt(viewingOrder)}>
                      <FiPrinter aria-hidden="true" /> Print receipt
                    </button>
                    <button className="btn btn-primary" type="button" onClick={() => setViewingOrder(null)}>
                      Close
                    </button>
                  </div>
                </section>
              </div>
            )}
            {editingOrder && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form admin-order-edit-dialog" onSubmit={handleSaveOrderEdits}>
                  <div className="admin-dialog-header">
                    <div>
                      <p className="section-kicker">Order #{getOrderRef(editingOrder)}</p>
                      <h2 className="h3">Edit customer and delivery details</h2>
                    </div>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close order editor"
                      onClick={() => setEditingOrder(null)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Customer name</span>
                      <input required value={editCustomerName} onChange={(event) => setEditCustomerName(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Customer phone / WhatsApp</span>
                      <input type="tel" value={editCustomerPhone} onChange={(event) => setEditCustomerPhone(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Customer email</span>
                      <input type="email" value={editCustomerEmail} onChange={(event) => setEditCustomerEmail(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Delivery town</span>
                      <input value={editDeliveryTown} onChange={(event) => setEditDeliveryTown(event.target.value)} />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Delivery fee (added to the order total)</span>
                      <input type="number" min="0" step="1" required value={editDeliveryFee} onChange={(event) => setEditDeliveryFee(event.target.value)} />
                    </label>
                    <label className="admin-field">
                      <span>Courier (customer sees this)</span>
                      <input placeholder="G4S, Fargo, Pickup Mtaani" value={editTracking.carrier} onChange={(event) => setEditTracking({ ...editTracking, carrier: event.target.value })} />
                    </label>
                    <label className="admin-field">
                      <span>Courier tracking number</span>
                      <input value={editTracking.number} onChange={(event) => setEditTracking({ ...editTracking, number: event.target.value })} />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Live location link from the rider or courier (optional)</span>
                      <input type="url" placeholder="https://maps.app.goo.gl/..." value={editTracking.url} onChange={(event) => setEditTracking({ ...editTracking, url: event.target.value })} />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Delivery address</span>
                      <input value={editDeliveryAddress} onChange={(event) => setEditDeliveryAddress(event.target.value)} />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Delivery instructions</span>
                      <textarea rows={3} value={editDeliveryInstructions} onChange={(event) => setEditDeliveryInstructions(event.target.value)} />
                    </label>
                  </div>
                  <div className="admin-dialog-actions">
                    <button className="btn btn-secondary" type="button" onClick={() => setEditingOrder(null)}>
                      Cancel
                    </button>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busyAction === `edit-order-${editingOrder.id}`}
                    >
                      {busyAction === `edit-order-${editingOrder.id}` ? 'Saving...' : 'Save order changes'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="admin-section-stack">
            <div className="admin-section-heading admin-page-heading">
              <div>
                <p className="section-kicker">Money in</p>
                <h2 className="h3">Payments</h2>
                <p>Track what customers still owe and what you have actually received.</p>
              </div>
              <button
                className="btn btn-primary admin-record-payment"
                type="button"
                onClick={() => openPaymentFormForOrder()}
              >
                <FiCreditCard aria-hidden="true" />
                Record payment
              </button>
            </div>
            <p className="admin-info-note">
              M-Pesa prompts and card payments made on the website appear here by themselves.
              Record cash, or money sent straight to your till, yourself.
              Mark a payment received only after you confirm the money arrived.
            </p>
            <div className="admin-filter-pills admin-payment-pills" role="group" aria-label="Payments view">
              <button
                type="button"
                className={`admin-filter-pill is-money${paymentView === 'outstanding' ? ' is-active' : ''}${metrics.outstandingBalance > 0 ? ' is-warning' : ''}`}
                aria-pressed={paymentView === 'outstanding'}
                onClick={() => setPaymentView('outstanding')}
              >
                Balances due <strong>{formatCurrency(metrics.outstandingBalance, currency)}</strong> <span>{ordersWithBalance.length} {ordersWithBalance.length === 1 ? 'order' : 'orders'}</span>
              </button>
              <button
                type="button"
                className={`admin-filter-pill is-money${paymentView === 'history' ? ' is-active' : ''}`}
                aria-pressed={paymentView === 'history'}
                onClick={() => setPaymentView('history')}
              >
                Received <strong>{formatCurrency(metrics.receivedPayments, currency)}</strong> <span>{metrics.receivedPaymentCount} {metrics.receivedPaymentCount === 1 ? 'payment' : 'payments'}</span>
              </button>
              {paymentsToCheck.length > 0 && (
                <span className="admin-pill is-pending">{paymentsToCheck.length} M-Pesa {paymentsToCheck.length === 1 ? 'code' : 'codes'} to check</span>
              )}
            </div>

            {paymentView === 'outstanding' ? (
              <section className="admin-card admin-table-wrap" aria-labelledby="payment-queue-title">
                <div className="admin-section-heading">
                  <div>
                    <p className="section-kicker">Collection queue</p>
                    <h3 className="h3" id="payment-queue-title">Orders with money still due</h3>
                    <p>Record a verified payment, or send a WhatsApp reminder when contact details are available.</p>
                  </div>
                </div>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Order / item</th>
                      <th>Customer</th>
                      <th>Order total</th>
                      <th>Received</th>
                      <th>Still due</th>
                      <th>Payment status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ordersWithBalance.length === 0 ? (
                      <tr>
                        <td className="admin-empty-cell" colSpan={7}>
                          {orders.length === 0 ? 'Orders will appear here after customers place them.' : 'No customer balances are outstanding.'}
                        </td>
                      </tr>
                    ) : ordersWithBalance.map((order) => {
                      const items = orderItemsByOrder.get(order.id) ?? []
                      const paymentSummary = paymentSummaryByOrder.get(order.id)
                      const amountDue = Math.max(Number(order.total_amount) - (paymentSummary?.received ?? 0), 0)
                      const customerPhone = order.customer_whatsapp || order.customer_phone
                      const reminderUrl = getWhatsAppHref(
                        customerPhone,
                        `Hello ${order.customer_name}, a friendly reminder that ${formatCurrency(amountDue, order.currency_code)} remains due for your Sayara order ${getOrderRef(order)}.`,
                      )

                      return (
                        <tr key={order.id}>
                          <td>
                            <strong>#{getOrderRef(order)}</strong>
                            <div className="admin-order-items">
                              {items.length > 0
                                ? items.map((item) => (
                                  <span key={item.id}>{item.quantity} × {item.product_name_snapshot}</span>
                                ))
                                : <span>{order.order_source} order</span>}
                            </div>
                          </td>
                          <td>
                            <strong>{order.customer_name}</strong>
                            <div className="admin-muted">{customerPhone || 'No phone number on this order'}</div>
                          </td>
                          <td>{formatCurrency(Number(order.total_amount), order.currency_code)}</td>
                          <td>{formatCurrency(paymentSummary?.received ?? 0, order.currency_code)}</td>
                          <td><strong>{formatCurrency(amountDue, order.currency_code)}</strong></td>
                          <td>
                            <span className="admin-payment-status">{paymentSummary?.status ?? 'Awaiting payment'}</span>
                          </td>
                          <td>
                            <div className="admin-order-actions">
                              <button
                                className="btn btn-primary admin-action-button"
                                type="button"
                                onClick={() => openPaymentFormForOrder(order)}
                              >
                                <FiCreditCard aria-hidden="true" /> Record payment
                              </button>
                              {reminderUrl && (
                                <a
                                  className="admin-icon-button"
                                  href={reminderUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  aria-label={`Send payment reminder to ${order.customer_name}`}
                                >
                                  <FiMessageCircle aria-hidden="true" />
                                </a>
                              )}
                              <button
                                className="admin-icon-button"
                                type="button"
                                aria-label={`View order ${order.id.slice(0, 8)}`}
                                onClick={() => setViewingOrder(order)}
                              >
                                <FiEye aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </section>
            ) : (
              <section className="admin-card admin-table-wrap" aria-labelledby="payment-history-title">
                <div className="admin-section-heading">
                  <div>
                    <p className="section-kicker">Payment ledger</p>
                    <h3 className="h3" id="payment-history-title">Recorded payments</h3>
                    <p>Every manual payment entry linked to its order and customer.</p>
                  </div>
                </div>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date / order</th>
                      <th>Customer</th>
                      <th>Method / reference</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {payments.length === 0 ? (
                      <tr><td className="admin-empty-cell" colSpan={6}>No payment records yet. Record one after confirming money was received.</td></tr>
                    ) : payments.map((payment) => {
                      const order = orders.find((candidate) => candidate.id === payment.order_id)
                      const customerPhone = order?.customer_whatsapp || order?.customer_phone
                      return (
                        <tr key={payment.id}>
                          <td>
                            {new Date(payment.received_at || payment.created_at).toLocaleDateString('en-KE')}
                            <div className="admin-muted">
                              Order #{order ? getOrderRef(order) : payment.order_id.slice(0, 8).toUpperCase()}
                              {order ? ` · ${orderItemsByOrder.get(order.id)?.map((item) => item.product_name_snapshot).join(', ') || 'Order'}` : ''}
                            </div>
                          </td>
                          <td>
                            {order?.customer_name ?? 'Order unavailable'}
                            {customerPhone && <div className="admin-muted">{customerPhone}</div>}
                          </td>
                          <td>
                            {payment.method.replace(/_/g, ' ')}
                            {payment.provider_reference && <div className="admin-muted">{payment.provider_reference}</div>}
                          </td>
                          <td>{formatCurrency(Number(payment.amount), payment.currency_code)}</td>
                          <td>
                            <span className={`admin-payment-status${payment.status === 'received' ? ' is-paid' : ''}`}>
                              {payment.status}
                            </span>
                          </td>
                          <td>{payment.notes || '—'}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </section>
            )}

            {paymentFormOpen && (
              <div className="admin-dialog-backdrop">
                <form className="admin-dialog admin-form" onSubmit={handleRecordPayment}>
                  <div className="admin-dialog-header">
                    <div>
                      <h2 className="h3">Record a payment</h2>
                      <p>Save a payment already made, or mark one as pending.</p>
                    </div>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close record payment form"
                      onClick={() => setPaymentFormOpen(false)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
                  <div className="admin-form-grid">
                    <label className="admin-field">
                      <span>Order</span>
                      <select
                        required
                        value={payOrderId}
                        onChange={(event) => {
                          const order = ordersWithBalance.find((candidate) => candidate.id === event.target.value)
                          setPayOrderId(event.target.value)
                          if (order) {
                            const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
                            setPayAmount(String(Math.max(Number(order.total_amount) - received, 0)))
                          }
                        }}
                      >
                        <option value="">Select order...</option>
                        {ordersWithBalance.map((order) => (
                          <option key={order.id} value={order.id}>
                            {order.id.slice(0, 8)} · {order.customer_name} · due {formatCurrency(
                              Math.max(Number(order.total_amount) - (paymentSummaryByOrder.get(order.id)?.received ?? 0), 0),
                              order.currency_code,
                            )}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Method</span>
                      <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as Payment['method'])}>
                        <option value="mpesa">M-Pesa</option>
                        <option value="card">Card</option>
                        <option value="cash_on_delivery">Cash on delivery</option>
                        <option value="bank_transfer">Bank transfer</option>
                        <option value="tiktok">TikTok</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Status</span>
                      <select value={payStatus} onChange={(e) => setPayStatus(e.target.value as Payment['status'])}>
                        <option value="received">Received</option>
                        <option value="pending">Pending</option>
                        <option value="failed">Failed</option>
                      </select>
                    </label>
                    <label className="admin-field">
                      <span>Amount received or expected ({currency})</span>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        required
                        value={payAmount}
                        onChange={(e) => setPayAmount(e.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Reference</span>
                      <input value={payRef} onChange={(e) => setPayRef(e.target.value)} placeholder="e.g. M-Pesa receipt code" />
                    </label>
                    <label className="admin-field">
                      <span>Notes</span>
                      <input value={payNotes} onChange={(e) => setPayNotes(e.target.value)} />
                    </label>
                  </div>
                  <p className="admin-form-note">
                    No charge is initiated here. Verify the M-Pesa message, bank transfer, or cash before choosing Received.
                  </p>
                  <div className="admin-dialog-actions">
                    <button className="btn btn-secondary" type="button" onClick={() => setPaymentFormOpen(false)}>
                      Cancel
                    </button>
                    <button
                      className="btn btn-primary"
                      type="submit"
                      disabled={busyAction === 'record-payment'}
                    >
                      {busyAction === 'record-payment' ? 'Saving...' : 'Save payment record'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}

        {activeTab === 'expenses' && (
          <div className="admin-section-stack">
            <div className="admin-section-tabs" role="tablist" aria-label="Expenses">
              <button className={expenseView === 'record' ? 'is-active' : ''} type="button" role="tab" aria-selected={expenseView === 'record'} onClick={() => setExpenseView('record')}>Record expense</button>
              <button className={expenseView === 'history' ? 'is-active' : ''} type="button" role="tab" aria-selected={expenseView === 'history'} onClick={() => setExpenseView('history')}>Expense history</button>
            </div>
            {expenseView === 'record' && <form className="admin-card admin-form" onSubmit={handleRecordExpense}>
              <h2 className="h3">Record Expense</h2>
              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Description</span>
                  <input
                    required
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    placeholder="Packaging & ribbons"
                  />
                </label>
                <label className="admin-field">
                  <span>Category</span>
                  <input
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    placeholder="inventory / delivery / marketing"
                  />
                </label>
                <label className="admin-field">
                  <span>Amount ({currency})</span>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={expAmount}
                    onChange={(e) => setExpAmount(e.target.value)}
                  />
                </label>
                <label className="admin-field">
                  <span>Date</span>
                  <input
                    type="date"
                    required
                    value={expDate}
                    onChange={(e) => setExpDate(e.target.value)}
                  />
                </label>
                <label className="admin-field">
                  <span>Reference</span>
                  <input value={expRef} onChange={(e) => setExpRef(e.target.value)} />
                </label>
              </div>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busyAction === 'record-expense'}
              >
                Record expense
              </button>
            </form>}

            {expenseView === 'history' && (
            <div className="admin-card admin-table-wrap">
              {expenses.length === 0 ? (
                <p>No expenses recorded yet.</p>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Category</th>
                      <th>Amount</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {expenses.map((exp) => (
                      <tr key={exp.id}>
                        <td>{exp.expense_date}</td>
                        <td>{exp.description}</td>
                        <td>{exp.category}</td>
                        <td>{formatCurrency(exp.amount, exp.currency_code)}</td>
                        <td>
                          {exp.is_voided ? (
                            <span className="admin-muted">Voided</span>
                          ) : (
                            <button
                              type="button"
                              className="btn btn-secondary"
                              onClick={() => void handleVoidExpense(exp)}
                            >
                              Void
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
            )}
          </div>
        )}

        {activeTab === 'integrations' && (
          <div className="admin-section-stack">
            <section className="admin-card">
              <header className="admin-settings-heading">
                <div>
                  <p className="section-kicker">Socials and integrations</p>
                  <h2 className="h3">What your shop is connected to</h2>
                  <p className="admin-muted">These links appear at the bottom of the website. Empty ones are hidden from customers.</p>
                </div>
                <button className="btn btn-primary" type="button" onClick={() => { setActiveTab('website'); setShopIdentityEditing(true) }}>
                  Edit links
                </button>
              </header>
              <div className="admin-table-wrap">
                <table className="admin-table admin-integrations-table">
                  <thead><tr><th>Connection</th><th>Now</th><th>What it does</th><th>Status</th></tr></thead>
                  <tbody>
                    {([
                      ['WhatsApp', adminStore?.whatsapp_phone || shop.brand.whatsappPhone, getWhatsAppHref(adminStore?.whatsapp_phone || shop.brand.whatsappPhone, 'Hello'), 'Customers message you about products and orders'],
                      ['Instagram', adminStore?.instagram_url || shop.social.instagram, adminStore?.instagram_url || shop.social.instagram, 'Link at the bottom of the website'],
                      ['TikTok', adminStore?.tiktok_url || shop.social.tiktok, adminStore?.tiktok_url || shop.social.tiktok, 'Link at the bottom of the website'],
                      ['Facebook', adminStore?.facebook_url || shop.social.facebook, adminStore?.facebook_url || shop.social.facebook, 'Link at the bottom of the website'],
                      ['Pinterest', adminStore?.pinterest_url || shop.social.pinterest, adminStore?.pinterest_url || shop.social.pinterest, 'Link at the bottom of the website'],
                      ['M-Pesa till or paybill', mpesaNumberInput, '', 'Shown to customers after they order'],
                      ['Order alerts on this device', pushState === 'on' ? 'Turned on' : '', '', 'A notification for every new order'],
                    ] as const).map(([name, value, href, purpose]) => (
                      <tr key={name}>
                        <td><strong>{name}</strong></td>
                        <td>{href ? <a className="admin-product-name-link" href={href} target="_blank" rel="noreferrer">{value}</a> : value || '—'}</td>
                        <td>{purpose}</td>
                        <td><span className={`admin-stock-badge${value ? '' : ' is-low'}`}>{value ? 'Working' : 'Not set'}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}

        {(activeTab === 'settings' || activeTab === 'website' || activeTab === 'appearance') && (
          <div className="admin-section-stack">
            {activeTab !== 'appearance' && shopSettingsNavigation}
            {activeTab === 'website' && (
              <form className="admin-card admin-form admin-shop-identity" onSubmit={handleSaveStoreSettings}>
                <header className="admin-settings-heading">
                  <div>
                    <p className="section-kicker">Shop and identity</p>
                    <h2 className="h3">Shop identity</h2>
                    <p className="admin-muted">Your current information stays read-only until you choose to edit it.</p>
                  </div>
                  {shopIdentityEditing ? (
                    <span className="admin-editing-badge">Editing</span>
                  ) : (
                    <button className="btn btn-primary" type="button" onClick={() => setShopIdentityEditing(true)}>
                      <FiEdit2 aria-hidden="true" /> Edit information
                    </button>
                  )}
                </header>

                <section className="admin-settings-group">
                <h3 className="admin-settings-subheading">Name and logo</h3>
                <div className="admin-form-grid">
                  <label className="admin-field">
                    <span>Shop / website name</span>
                    <input required readOnly={!shopIdentityEditing} value={shopIdentityEditing ? storeNameInput : storeNameInput || 'Not set'} onChange={(event) => setStoreNameInput(event.target.value)} />
                  </label>
                  <label className="admin-field">
                    <span>Logo main text</span>
                    <input required readOnly={!shopIdentityEditing} value={shopIdentityEditing ? logoTextInput : logoTextInput || 'Not set'} onChange={(event) => setLogoTextInput(event.target.value)} />
                  </label>
                  <label className="admin-field">
                    <span>Logo main font</span>
                    <select disabled={!shopIdentityEditing} value={logoMainFontInput} onChange={(event) => setLogoMainFontInput(event.target.value as 'Sora' | 'Inter')}>
                      <option value="Sora">Sora</option><option value="Inter">Inter</option>
                    </select>
                  </label>
                  <label className="admin-field">
                    <span>Logo subtext</span>
                    <input readOnly={!shopIdentityEditing} value={shopIdentityEditing ? logoSubtextInput : logoSubtextInput || 'Not set'} onChange={(event) => setLogoSubtextInput(event.target.value)} />
                    <small className="admin-field-hint">The small word under your shop name, like “Aesthetics”.</small>
                  </label>
                  <label className="admin-field">
                    <span>Subtext font</span>
                    <select disabled={!shopIdentityEditing} value={logoSubtextFontInput} onChange={(event) => setLogoSubtextFontInput(event.target.value as 'Sora' | 'Inter')}>
                      <option value="Sora">Sora</option><option value="Inter">Inter</option>
                    </select>
                  </label>
                  <div className="admin-field admin-field-full">
                    <span>Logo image</span>
                    {logoUrlInput ? <img className="admin-shop-logo-preview" src={logoUrlInput} alt="Current shop logo" /> : <p className="admin-muted">No logo image uploaded.</p>}
                    {shopIdentityEditing && (
                      <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => {
                        const file = event.currentTarget.files?.[0] ?? null
                        if (file && (file.size > 5 * 1024 * 1024 || !file.type.startsWith('image/'))) {
                          setErrorMessage('Choose an image file no larger than 5 MB.')
                          event.currentTarget.value = ''
                          return
                        }
                        setErrorMessage('')
                        setLogoFile(file)
                      }} />
                    )}
                    {logoFile && <small>{logoFile.name}</small>}
                  </div>
                </div>
                </section>

                {/* Announcement banner editing stays off until the storefront banner is enabled. */}

                <section className="admin-settings-group">
                <h3 className="admin-settings-subheading">Socials and contact details</h3>
                <p className="admin-muted">Paste the full link to each profile. Empty ones are hidden from the shop.</p>
                <div className="admin-form-grid">
                  <label className="admin-field"><span>Instagram URL</span><input type="url" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? instagramInput : instagramInput || 'Not set'} onChange={(event) => setInstagramInput(event.target.value)} /></label>
                  <label className="admin-field"><span>TikTok URL</span><input type="url" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? tiktokInput : tiktokInput || 'Not set'} onChange={(event) => setTiktokInput(event.target.value)} /></label>
                  <label className="admin-field"><span>Facebook URL</span><input type="url" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? facebookInput : facebookInput || 'Not set'} onChange={(event) => setFacebookInput(event.target.value)} /></label>
                  <label className="admin-field"><span>Pinterest URL</span><input type="url" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? pinterestInput : pinterestInput || 'Not set'} onChange={(event) => setPinterestInput(event.target.value)} /></label>
                  <label className="admin-field"><span>WhatsApp main phone number</span><input type="tel" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? whatsappInput : whatsappInput || 'Not set'} onChange={(event) => setWhatsappInput(event.target.value)} /><small className="admin-field-hint">Customers tap this to chat with you on WhatsApp.</small></label>
                  <label className="admin-field"><span>Owner phone number</span><input type="tel" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? ownerPhoneInput : ownerPhoneInput || 'Not set'} onChange={(event) => setOwnerPhoneInput(event.target.value)} /></label>
                  <label className="admin-field"><span>Store email</span><input type="email" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? emailInputSettings : emailInputSettings || 'Not set'} onChange={(event) => setEmailInputSettings(event.target.value)} /></label>
                  <label className="admin-field"><span>Owner email</span><input type="email" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? ownerEmailInput : ownerEmailInput || 'Not set'} onChange={(event) => setOwnerEmailInput(event.target.value)} /></label>
                  <label className="admin-field"><span>Currency</span><select disabled={!shopIdentityEditing} value={currencyCodeInput} onChange={(event) => setCurrencyCodeInput(event.target.value)}><option value="KES">KES — Kenyan shilling</option><option value="USD">USD — US dollar</option></select></label>
                </div>
                </section>
                <section className="admin-settings-group">
                <h3 className="admin-settings-subheading">Payments and free delivery</h3>
                <p className="admin-muted">Customers see this M-Pesa number after placing an order. M-Pesa prompts and cards work without it; fill it in only if you also have your own till.</p>
                <div className="admin-form-grid">
                  <label className="admin-field"><span>M-Pesa type</span><select disabled={!shopIdentityEditing} value={mpesaTypeInput} onChange={(event) => setMpesaTypeInput(event.target.value as 'till' | 'paybill')}><option value="till">Till (Buy Goods)</option><option value="paybill">Paybill</option></select></label>
                  <label className="admin-field"><span>Till or paybill number</span><input inputMode="numeric" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? mpesaNumberInput : mpesaNumberInput || 'Not set'} onChange={(event) => setMpesaNumberInput(event.target.value)} /></label>
                  <label className="admin-field"><span>Name shown on M-Pesa</span><input readOnly={!shopIdentityEditing} value={shopIdentityEditing ? mpesaNameInput : mpesaNameInput || 'Not set'} onChange={(event) => setMpesaNameInput(event.target.value)} /><small className="admin-field-hint">Customers see this name when paying, so they know it’s you.</small></label>
                  <label className="admin-field"><span>Free delivery from (order amount)</span><input inputMode="numeric" readOnly={!shopIdentityEditing} value={shopIdentityEditing ? freeDeliveryInput : freeDeliveryInput || 'Off'} onChange={(event) => setFreeDeliveryInput(event.target.value.replace(/[^\d]/g, ''))} /><small className="admin-field-hint">Orders at or above this amount ship free. Leave empty to turn it off.</small></label>
                </div>
                </section>
                {shopIdentityEditing && (
                  <div className="admin-savebar" role="region" aria-label="Unsaved shop details">
                    <span className="admin-savebar-text"><span className="admin-savebar-dot" aria-hidden="true" /> You’re editing your shop details</span>
                    <div className="admin-savebar-actions">
                      <button className="btn btn-secondary" type="button" onClick={cancelShopIdentityEdit}>Discard</button>
                      <button className="btn btn-primary" type="submit" disabled={busyAction === 'save-store-settings'}>
                        {busyAction === 'save-store-settings' ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}

            {activeTab === 'appearance' && (
              <form className="admin-card admin-form admin-storefront-appearance" onSubmit={handleSaveStoreAppearance}>
                <header className="admin-settings-heading">
                  <div>
                    <p className="section-kicker">Storefront design</p>
                    <h2 className="h3">Choose a storefront theme</h2>
                    <p className="admin-live-theme"><span className="admin-live-dot" aria-hidden="true" /> Live now: <strong>{themePresets[savedPalette].label}</strong></p>
                    <p className="admin-muted">This is the look every customer sees first. Products, prices, orders and checkout stay the same.</p>
                  </div>
                </header>
                <div className="admin-appearance-layout">
                <div className="theme-palette-list admin-theme-palette-list" role="radiogroup" aria-label="Storefront theme">
                  {themeIds.map((name) => {
                    const colors = themeColors[name]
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
                        className={`theme-palette-option${paletteInput === name ? ' is-selected' : ''}`}
                        type="button"
                        aria-pressed={paletteInput === name}
                        key={name}
                        onClick={() => setPaletteInput(name)}
                      >
                        <span className="theme-palette-swatches" aria-hidden="true">
                          {swatches.map((token) => (
                            <span key={token} style={{ backgroundColor: colors[token] }} />
                          ))}
                        </span>
                        <span className="theme-palette-copy">
                          <strong>{themePresets[name].label}</strong>
                          <small>{themePresets[name].description}</small>
                        </span>
                        {paletteInput === name && <FiCheck aria-hidden="true" />}
                        {savedPalette === name && <span className="admin-pill is-paid">Live</span>}
                      </button>
                    )
                  })}
                </div>
                <figure className="admin-theme-preview">
                  <div className="admin-theme-preview-bar" aria-hidden="true"><span /><span /><span /><em>{themePresets[paletteInput].label} preview</em></div>
                  <iframe
                    key={paletteInput}
                    src={`/?preview-theme=${paletteInput}`}
                    title={`Shop preview with the ${themePresets[paletteInput].label} theme`}
                    loading="lazy"
                    tabIndex={-1}
                  />
                  <figcaption>Live preview of your shop. Only you see this until you save.</figcaption>
                </figure>
                </div>
                {appearanceChanged && (
                  <div className="admin-savebar" role="region" aria-label="Unsaved appearance">
                    <span className="admin-savebar-text"><span className="admin-savebar-dot" aria-hidden="true" /> {themePresets[paletteInput].label} isn’t live yet</span>
                    <div className="admin-savebar-actions">
                      <button className="btn btn-secondary" type="button" onClick={() => setPaletteInput(savedPalette)}>Discard</button>
                      <button className="btn btn-primary" type="submit" disabled={busyAction === 'save-store-appearance'}>
                        {busyAction === 'save-store-appearance' ? 'Saving…' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}

            {activeTab === 'settings' && (
              <>
            <section className="admin-card admin-form">
              <div>
                <p className="section-kicker">Fulfilment configuration</p>
                <h2 className="h3">Fulfilments and delivery rules</h2>
              </div>
              <p className="admin-muted">This is how the shop works today, from checkout to delivery.</p>
              <div className="admin-table-wrap">
                <table className="admin-table admin-rules-table">
                  <thead><tr><th>When this happens</th><th>The shop does this</th><th>You do this</th></tr></thead>
                  <tbody>
                    <tr><td>A customer places an order</td><td>Takes the items out of stock and alerts you</td><td>Confirm the order</td></tr>
                    <tr><td>The customer picks M-Pesa or card</td><td>Sends an M-Pesa prompt to their phone, or opens Paystack's card page, and marks the order paid by itself</td><td>Nothing. If they used your own till instead, check the code and press Money received</td></tr>
                    <tr><td>The customer picks pay on delivery</td><td>Marks the order as unpaid</td><td>Record the payment when the money arrives</td></tr>
                    <tr><td>The county has a delivery fee below</td><td>Adds that fee to the total</td><td>Nothing</td></tr>
                    <tr><td>The county has no fee, or the fee is 0</td><td>Says the fee will be confirmed</td><td>Edit the order and add the fee</td></tr>
                    <tr><td>The bag reaches the free delivery amount</td><td>{Number(freeDeliveryInput) > 0 ? `Delivery is free from ${formatCurrency(Number(freeDeliveryInput), currency)}` : 'Off. Set the amount in Shop identity'}</td><td>Nothing</td></tr>
                    <tr><td>You dispatch or deliver an order</td><td>Updates the customer’s tracking page</td><td>Change the delivery status</td></tr>
                    <tr><td>An order is delivered</td><td>Asks the customer to rate each product</td><td>Publish the rating in Reviews</td></tr>
                    <tr><td>You cancel an order</td><td>Puts the items back in stock</td><td>Refund any money received</td></tr>
                  </tbody>
                </table>
              </div>
            </section>

            <form className="admin-card admin-form" onSubmit={handleCreateDeliveryZone}>
              <div>
                <p className="section-kicker">Service areas</p>
                <h2 className="h3">Delivery zones</h2>
              </div>
              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Zone name</span>
                  <input required value={zoneNameInput} onChange={(event) => setZoneNameInput(event.target.value)} placeholder="Nairobi" />
                </label>
                <label className="admin-field">
                  <span>Region / county</span>
                  <input required value={zoneRegionInput} onChange={(event) => setZoneRegionInput(event.target.value)} placeholder="Nairobi County" />
                </label>
                <label className="admin-field">
                  <span>Delivery fee ({currency})</span>
                  <input type="number" min="0" step="1" required value={zoneFeeInput} onChange={(event) => setZoneFeeInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Minimum delivery fee ({currency})</span>
                  <input type="number" min="0" step="1" required value={zoneMinimumFeeInput} onChange={(event) => setZoneMinimumFeeInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Maximum delivery fee ({currency})</span>
                  <input type="number" min={zoneMinimumFeeInput} step="1" required value={zoneMaximumFeeInput} onChange={(event) => setZoneMaximumFeeInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Minimum delivery days</span>
                  <input type="number" min="0" step="1" value={zoneDaysMinInput} onChange={(event) => setZoneDaysMinInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Maximum delivery days</span>
                  <input type="number" min="0" step="1" value={zoneDaysMaxInput} onChange={(event) => setZoneDaysMaxInput(event.target.value)} />
                </label>
              </div>
              <button className="btn btn-primary" type="submit" disabled={busyAction === 'create-delivery-zone'}>
                {busyAction === 'create-delivery-zone' ? 'Adding...' : 'Add delivery zone'}
              </button>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr><th>Zone</th><th>Region</th><th>Fee</th><th>Min fee</th><th>Max fee</th><th>Estimated time</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {deliveryZones.length === 0 ? (
                      <tr><td className="admin-empty-cell" colSpan={8}>No delivery zones configured.</td></tr>
                    ) : deliveryZones.map((zone) => (
                      <tr key={zone.id}>
                        <td>{zone.name}</td>
                        <td>{zone.region}</td>
                        <td>{formatCurrency(Number(zone.delivery_fee), currency)}</td>
                        <td>{formatCurrency(Number(zone.minimum_delivery_fee), currency)}</td>
                        <td>{formatCurrency(Number(zone.maximum_delivery_fee), currency)}</td>
                        <td>
                          {zone.estimated_days_min ?? '—'}
                          {zone.estimated_days_max !== null ? `–${zone.estimated_days_max} days` : ' days'}
                        </td>
                        <td>{zone.is_active ? 'Active' : 'Inactive'}</td>
                        <td>
                          <button
                            className="btn btn-secondary admin-action-button"
                            type="button"
                            disabled={busyAction === `zone-${zone.id}`}
                            onClick={() => void toggleDeliveryZone(zone)}
                          >
                            {zone.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </form>

            <section className="admin-card admin-table-wrap">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Order methods</p>
                  <h2 className="h3">Delivery methods</h2>
                </div>
              </div>
              {deliveryMethods.length === 0 ? (
                <p className="admin-muted">No delivery methods are configured for this shop.</p>
              ) : (
                <table className="admin-table">
                  <thead><tr><th>Method</th><th>Coverage</th><th>Status</th></tr></thead>
                  <tbody>{deliveryMethods.map((method) => (
                    <tr key={method.id}>
                      <td><strong>{method.name}</strong></td>
                      <td>{method.coverage || 'Coverage to be confirmed'}</td>
                      <td>Active</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </section>

            <form className="admin-card admin-form" onSubmit={handleSavePolicy}>
              <div>
                <p className="section-kicker">Customer information</p>
                <h2 className="h3">Store policies</h2>
              </div>
              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Policy Type</span>
                  <select
                    value={policyType}
                    onChange={(e) =>
                      setPolicyType(e.target.value as StorePolicy['policy_type'])
                    }
                  >
                    <option value="privacy">privacy</option>
                    <option value="delivery">delivery</option>
                    <option value="returns">returns</option>
                    <option value="terms">terms</option>
                  </select>
                </label>
                <label className="admin-field">
                  <span>Locale</span>
                  <select
                    value={policyLocale}
                    onChange={(e) => setPolicyLocale(e.target.value as 'en' | 'sw')}
                  >
                    <option value="en">English (en)</option>
                    <option value="sw">Swahili (sw)</option>
                  </select>
                </label>
                <label className="admin-field">
                  <span>Title</span>
                  <input
                    required
                    value={policyTitle}
                    onChange={(e) => setPolicyTitle(e.target.value)}
                    placeholder="Privacy Policy"
                  />
                </label>
                <label className="admin-field admin-checkbox-field">
                  <input
                    type="checkbox"
                    checked={policyPublished}
                    onChange={(e) => setPolicyPublished(e.target.checked)}
                  />
                  <span>Published on storefront</span>
                </label>
              </div>
              <label className="admin-field">
                <span>Body</span>
                <textarea
                  rows={8}
                  required
                  value={policyBody}
                  onChange={(e) => setPolicyBody(e.target.value)}
                  placeholder="Write policy content..."
                />
              </label>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={busyAction === 'save-policy'}
              >
                {busyAction === 'save-policy' ? 'Saving...' : 'Save policy'}
              </button>
            </form>

            <div className="admin-card admin-table-wrap">
              <h2 className="h3">
                Newsletter Subscribers ({subscribers.filter((s) => s.is_subscribed).length} active)
              </h2>
              {subscribers.length === 0 ? (
                <p>No subscribers yet.</p>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Email</th>
                      <th>Status</th>
                      <th>Source</th>
                      <th>Subscribed</th>
                    </tr>
                  </thead>
                  <tbody>
                    {subscribers.map((sub) => (
                      <tr key={sub.id}>
                        <td>{sub.email}</td>
                        <td>{sub.is_subscribed ? 'Subscribed' : 'Unsubscribed'}</td>
                        <td>{sub.source}</td>
                        <td>{new Date(sub.subscribed_at).toLocaleDateString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
              </>
            )}
          </div>
        )}
          </div>
          )}
          </div>
        </div>
      </div>
    </section>
  )
}
