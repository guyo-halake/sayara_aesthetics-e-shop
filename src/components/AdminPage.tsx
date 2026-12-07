import { useCallback, useEffect, useMemo, useState, type FormEvent, type MouseEvent } from 'react'
import type { Session } from '@supabase/supabase-js'
import {
  FiArrowRight,
  FiArchive,
  FiBox,
  FiCheck,
  FiCheckCircle,
  FiCreditCard,
  FiDollarSign,
  FiEdit2,
  FiEye,
  FiExternalLink,
  FiHome,
  FiMessageCircle,
  FiMessageSquare,
  FiMenu,
  FiPackage,
  FiPrinter,
  FiSearch,
  FiSettings,
  FiStar,
  FiShoppingBag,
  FiTrash2,
  FiTruck,
  FiUsers,
  FiX,
} from 'react-icons/fi'
import { supabase, supabaseConfigurationError } from '../lib/supabase'
import type {
  DeliveryZone,
  InventoryMovement,
  Json,
  NewsletterSubscriber,
  Order,
  OrderItem,
  Payment,
  Product,
  ProductReview,
  Store,
  StoreExpense,
  StoreMember,
  StorePolicy,
  WhatsAppConversation,
  WhatsAppMessage,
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

type DashboardFilter = 'confirm' | 'dispatch' | 'payment'
type PaymentView = 'outstanding' | 'history'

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

const getErrorText = (err: unknown) => {
  if (err instanceof Error) return err.message
  if (typeof err === 'object' && err !== null && 'message' in err) {
    return String((err as { message: unknown }).message)
  }
  return 'An unexpected error occurred.'
}

const getWhatsAppHref = (phone: string | null | undefined, message: string) => {
  const digits = phone?.replace(/\D/g, '') ?? ''
  const internationalNumber = digits.startsWith('0') ? `254${digits.slice(1)}` : digits
  return internationalNumber
    ? `https://wa.me/${internationalNumber}?text=${encodeURIComponent(message)}`
    : ''
}

const isDashboardDemoOrder = (order: Order) =>
  order.source_reference?.startsWith('sayara-dashboard-demo-v1/') ?? false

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
  const configuredAdminEmail = (import.meta.env.VITE_SARAH_ADMIN_EMAIL ?? '').trim().toLowerCase()

  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [authError, setAuthError] = useState('')
  const [emailInput, setEmailInput] = useState(configuredAdminEmail)
  const [passwordInput, setPasswordInput] = useState('')
  const [signingIn, setSigningIn] = useState(false)

  const [adminStore, setAdminStore] = useState<Store | null>(publicStore)
  const [membership, setMembership] = useState<StoreMember | null>(null)
  const [accessChecked, setAccessChecked] = useState(false)

  const [activeTab, setActiveTab] = useState<AdminTab>('overview')
  const [dashboardFilter, setDashboardFilter] = useState<DashboardFilter>('confirm')
  const [paymentView, setPaymentView] = useState<PaymentView>('outstanding')
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window === 'undefined' || window.innerWidth > 900,
  )
  const [loadingData, setLoadingData] = useState(false)
  const [statusMessage, setStatusMessage] = useState('')
  const [errorMessage, setErrorMessage] = useState('')

  const [products, setProducts] = useState<Product[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [orderItems, setOrderItems] = useState<OrderItem[]>([])
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [expenses, setExpenses] = useState<StoreExpense[]>([])
  const [policies, setPolicies] = useState<StorePolicy[]>([])
  const [subscribers, setSubscribers] = useState<NewsletterSubscriber[]>([])
  const [deliveryZones, setDeliveryZones] = useState<DeliveryZone[]>([])
  const [conversations, setConversations] = useState<WhatsAppConversation[]>([])
  const [messages, setMessages] = useState<WhatsAppMessage[]>([])
  const [reviews, setReviews] = useState<ProductReview[]>([])
  const [activeConversationId, setActiveConversationId] = useState('')
  const [conversationPhone, setConversationPhone] = useState('')
  const [reviewFilter, setReviewFilter] = useState<'pending' | 'published' | 'all'>('pending')
  const [inventorySearch, setInventorySearch] = useState('')
  const [restockSearch, setRestockSearch] = useState('')
  const [customerSearch, setCustomerSearch] = useState('')
  const [restockThreshold, setRestockThreshold] = useState('5')

  // Product create and edit forms
  const [addProductOpen, setAddProductOpen] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)
  const [adjustingStockProduct, setAdjustingStockProduct] = useState<Product | null>(null)
  const [stockAdjustment, setStockAdjustment] = useState('1')
  const [newProductName, setNewProductName] = useState('')
  const [newProductType, setNewProductType] = useState('skincare-beauty')
  const [newProductPrice, setNewProductPrice] = useState('')
  const [newProductStock, setNewProductStock] = useState('10')
  const [newProductImage, setNewProductImage] = useState('/assets/images/product-01.jpg')
  const [newProductDesc, setNewProductDesc] = useState('')
  const [newProductRestockUrl, setNewProductRestockUrl] = useState('')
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
  const [viewingOrder, setViewingOrder] = useState<Order | null>(null)
  const [editingOrder, setEditingOrder] = useState<Order | null>(null)
  const [editCustomerName, setEditCustomerName] = useState('')
  const [editCustomerPhone, setEditCustomerPhone] = useState('')
  const [editCustomerEmail, setEditCustomerEmail] = useState('')
  const [editDeliveryTown, setEditDeliveryTown] = useState('')
  const [editDeliveryAddress, setEditDeliveryAddress] = useState('')
  const [editDeliveryInstructions, setEditDeliveryInstructions] = useState('')

  // Expense create form
  const [expDesc, setExpDesc] = useState('')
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
  const [logoSubtextInput, setLogoSubtextInput] = useState('')
  const [logoUrlInput, setLogoUrlInput] = useState('')
  const [phoneInput, setPhoneInput] = useState('')
  const [whatsappInput, setWhatsappInput] = useState('')
  const [emailInputSettings, setEmailInputSettings] = useState('')
  const [locationInput, setLocationInput] = useState('')
  const [announcementInput, setAnnouncementInput] = useState('')
  const [instagramInput, setInstagramInput] = useState('')
  const [tiktokInput, setTiktokInput] = useState('')
  const [facebookInput, setFacebookInput] = useState('')
  const [pinterestInput, setPinterestInput] = useState('')
  const [paletteInput, setPaletteInput] = useState<'pink' | 'beige'>('pink')
  const [freeDeliveryInput, setFreeDeliveryInput] = useState('')
  const [zoneNameInput, setZoneNameInput] = useState('')
  const [zoneRegionInput, setZoneRegionInput] = useState('')
  const [zoneFeeInput, setZoneFeeInput] = useState('0')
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

  const loadAdminData = useCallback(async () => {
    const client = supabase
    if (!client || !adminStore || !membership) return

    setLoadingData(true)
    setErrorMessage('')
    try {
      const [
        prodRes,
        ordRes,
        itemRes,
        inventoryRes,
        payRes,
        expRes,
        polRes,
        subRes,
        zoneRes,
        conversationRes,
        messageRes,
        reviewRes,
      ] = await Promise.all([
        client
          .from('products')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('sort_order', { ascending: true })
          .order('name', { ascending: true }),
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
          .from('whatsapp_conversations')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('last_message_at', { ascending: false, nullsFirst: false })
          .limit(200),
        client
          .from('whatsapp_messages')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(500),
        client
          .from('product_reviews')
          .select('*')
          .eq('store_id', adminStore.id)
          .order('created_at', { ascending: false })
          .limit(300),
      ])

      if (prodRes.error) throw prodRes.error
      if (ordRes.error) throw ordRes.error
      if (itemRes.error) throw itemRes.error
      if (polRes.error) throw polRes.error

      setProducts(prodRes.data ?? [])
      setOrders(ordRes.data ?? [])
      setOrderItems(itemRes.data ?? [])
      setPolicies(polRes.data ?? [])

      const missingMigrationErrors: string[] = []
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

      if (conversationRes.error) {
        missingMigrationErrors.push(`whatsapp_conversations: ${conversationRes.error.message}`)
        setConversations([])
      } else {
        setConversations(conversationRes.data ?? [])
      }

      if (messageRes.error) {
        missingMigrationErrors.push(`whatsapp_messages: ${messageRes.error.message}`)
        setMessages([])
      } else {
        setMessages(messageRes.data ?? [])
      }

      if (reviewRes.error) {
        missingMigrationErrors.push(`product_reviews: ${reviewRes.error.message}`)
        setReviews([])
      } else {
        setReviews(reviewRes.data ?? [])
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
  }, [adminStore, membership])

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
    const freeDeliveryThreshold = settings.free_delivery_threshold
    const themePalette = settings.theme_palette
    setStoreNameInput(adminStore.name)
    setLogoTextInput(adminStore.logo_text)
    setLogoSubtextInput(adminStore.logo_subtext)
    setLogoUrlInput(adminStore.logo_url ?? '')
    setPhoneInput(adminStore.phone ?? '')
    setWhatsappInput(adminStore.whatsapp_phone ?? '')
    setEmailInputSettings(adminStore.contact_email ?? '')
    setLocationInput(adminStore.location_text ?? '')
    setAnnouncementInput(adminStore.announcement_text ?? '')
    setInstagramInput(adminStore.instagram_url ?? '')
    setTiktokInput(adminStore.tiktok_url ?? '')
    setFacebookInput(adminStore.facebook_url ?? '')
    setPinterestInput(adminStore.pinterest_url ?? '')
    setPaletteInput(themePalette === 'beige' ? 'beige' : 'pink')
    setFreeDeliveryInput(
      typeof freeDeliveryThreshold === 'number' ? String(freeDeliveryThreshold) : '',
    )
  }, [adminStore])

  const handleSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) return
    setAuthError('')
    setSigningIn(true)
    try {
      const normalized = emailInput.trim().toLowerCase()
      if (configuredAdminEmail && normalized !== configuredAdminEmail) {
        throw new Error(`Sign in with the configured admin email (${configuredAdminEmail}).`)
      }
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
    await supabase.auth.signOut()
    setMembership(null)
    setStatusMessage('')
    setErrorMessage('')
  }

  const handleCreateProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user) return
    const price = Number(newProductPrice)
    const initialStock = Number.parseInt(newProductStock, 10)
    if (
      !newProductName.trim() ||
      !Number.isFinite(price) ||
      price < 0 ||
      !Number.isInteger(initialStock) ||
      initialStock < 0
    ) {
      setErrorMessage('Enter a product name, non-negative price, and whole-number initial stock.')
      return
    }
    setBusyAction('create-product')
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { data: created, error: insertErr } = await supabase
        .from('products')
        .insert({
          store_id: adminStore.id,
          name: newProductName.trim(),
          product_type: newProductType.trim() || 'skincare-beauty',
          description: newProductDesc.trim(),
          base_price: price,
          final_price: price,
          stock_count: 0,
          image_url: newProductImage.trim() || '/assets/images/product-01.jpg',
          restock_url: newProductRestockUrl.trim() || null,
          is_active: true,
          is_featured: false,
          is_test_data: adminStore.is_test_store,
          sort_order: products.length + 1,
        })
        .select('*')
        .single()

      if (insertErr) throw insertErr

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
      setNewProductStock('10')
      setNewProductDesc('')
      setNewProductRestockUrl('')
      setAddProductOpen(false)
      setStatusMessage(`Added "${created.name}".`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(getErrorText(err))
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
    setStatusMessage('')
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
      setStatusMessage(`Updated stock for "${product.name}".`)
      await loadAdminData()
      onCatalogChanged()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleUpdateProduct = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !editingProduct) return
    if (!editingProduct.name.trim() || !Number.isFinite(editingProduct.final_price) || editingProduct.final_price < 0) {
      setErrorMessage('Enter a product name and a valid non-negative price.')
      return
    }

    setBusyAction(`edit-${editingProduct.id}`)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { error } = await supabase
        .from('products')
        .update({
          name: editingProduct.name.trim(),
          product_type: editingProduct.product_type.trim(),
          description: editingProduct.description.trim(),
          base_price: editingProduct.final_price,
          final_price: editingProduct.final_price,
          image_url: editingProduct.image_url.trim(),
          restock_url: editingProduct.restock_url?.trim() || null,
        })
        .eq('id', editingProduct.id)
        .eq('store_id', adminStore.id)
      if (error) throw error

      setStatusMessage(`Updated "${editingProduct.name}".`)
      setEditingProduct(null)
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
    const confirmed = window.confirm(
      `Delete "${product.name}" from the storefront? Its order and stock history will be retained.`,
    )
    if (!confirmed) return

    setBusyAction(`delete-${product.id}`)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { error } = await supabase
        .from('products')
        .update({ is_active: false, is_featured: false })
        .eq('id', product.id)
        .eq('store_id', adminStore.id)
      if (error) throw error

      setStatusMessage(`Removed "${product.name}" from the storefront; its history is retained.`)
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
    updates: Partial<Pick<Order, 'status' | 'delivery_status' | 'tracking_carrier' | 'tracking_number'>>,
  ) => {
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
      if (statusChanged || deliveryChanged) {
        const { error: eventError } = await supabase.from('order_events').insert({
          store_id: adminStore.id,
          order_id: order.id,
          event_type: statusChanged ? 'status_changed' : 'delivery_status_changed',
          previous_status: statusChanged ? order.status : order.delivery_status,
          new_status: statusChanged ? updates.status : updates.delivery_status,
          actor_type: 'admin',
          actor_user_id: session.user.id,
        })
        if (eventError) throw eventError
      }

      setStatusMessage(
        updates.delivery_status === 'out_for_delivery'
          ? `Order ${order.id.slice(0, 8)} marked as dispatched.`
          : `Updated order ${order.id.slice(0, 8)}.`,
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
  }

  const handleSaveOrderEdits = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore || !session?.user || !editingOrder) return
    if (!editCustomerName.trim()) {
      setErrorMessage('Customer name is required.')
      return
    }

    setBusyAction(`edit-order-${editingOrder.id}`)
    setErrorMessage('')
    setStatusMessage('')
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
      setStatusMessage(`Order ${editingOrder.id.slice(0, 8).toUpperCase()} updated.`)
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
      <p>Order: ${escapeHtml(order.id.slice(0, 8).toUpperCase())}</p>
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

  const openPaymentFormForOrder = (order?: Order) => {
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
    setPayMethod('mpesa')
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
    setStatusMessage('')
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
      setStatusMessage('Payment recorded.')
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
    setStatusMessage('')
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
      setStatusMessage('Expense recorded.')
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
    setStatusMessage('')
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
      setStatusMessage(`Saved ${policyType} (${policyLocale}) policy.`)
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
    const threshold = freeDeliveryInput.trim() ? Number(freeDeliveryInput) : null
    if (!storeNameInput.trim() || (threshold !== null && (!Number.isFinite(threshold) || threshold < 0))) {
      setErrorMessage('Enter a store name and a valid non-negative free-delivery threshold.')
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
    if (threshold === null || threshold === 0) {
      delete nextSettings.free_delivery_threshold
    } else {
      nextSettings.free_delivery_threshold = threshold
    }
    nextSettings.theme_palette = paletteInput

    setBusyAction('save-store-settings')
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { data, error } = await supabase
        .from('stores')
        .update({
          name: storeNameInput.trim(),
          logo_text: logoTextInput.trim(),
          logo_subtext: logoSubtextInput.trim(),
          logo_url: logoUrlInput.trim() || null,
          phone: phoneInput.trim() || null,
          whatsapp_phone: whatsappInput.trim() || null,
          contact_email: emailInputSettings.trim() || null,
          location_text: locationInput.trim() || null,
          announcement_text: announcementInput.trim() || null,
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
      setAdminStore(data)
      onStoreChanged(data)
      setStatusMessage('Storefront settings saved.')
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleCreateDeliveryZone = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    const fee = Number(zoneFeeInput)
    const daysMin = zoneDaysMinInput.trim() ? Number(zoneDaysMinInput) : null
    const daysMax = zoneDaysMaxInput.trim() ? Number(zoneDaysMaxInput) : null
    if (
      !zoneNameInput.trim() ||
      !zoneRegionInput.trim() ||
      !Number.isFinite(fee) ||
      fee < 0 ||
      (daysMin !== null && (!Number.isInteger(daysMin) || daysMin < 0)) ||
      (daysMax !== null && (!Number.isInteger(daysMax) || daysMax < 0)) ||
      (daysMin !== null && daysMax !== null && daysMax < daysMin)
    ) {
      setErrorMessage('Enter a valid delivery area, fee, and estimated delivery window.')
      return
    }

    setBusyAction('create-delivery-zone')
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { error } = await supabase.from('delivery_zones').insert({
        store_id: adminStore.id,
        name: zoneNameInput.trim(),
        region: zoneRegionInput.trim(),
        delivery_fee: fee,
        estimated_days_min: daysMin,
        estimated_days_max: daysMax,
      })
      if (error) throw error
      setZoneNameInput('')
      setZoneRegionInput('')
      setZoneFeeInput('0')
      setZoneDaysMinInput('')
      setZoneDaysMaxInput('')
      setStatusMessage('Delivery zone added.')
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
    setStatusMessage('')
    try {
      const { error } = await supabase
        .from('delivery_zones')
        .update({ is_active: !zone.is_active })
        .eq('id', zone.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      setStatusMessage(`${zone.name} is now ${zone.is_active ? 'inactive' : 'active'}.`)
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const handleCreateConversation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase || !adminStore) return
    const digits = conversationPhone.replace(/\D/g, '')
    const internationalNumber = digits.startsWith('0') ? `254${digits.slice(1)}` : digits
    if (internationalNumber.length < 9) {
      setErrorMessage('Enter a valid customer WhatsApp number.')
      return
    }
    setBusyAction('create-conversation')
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { data, error } = await supabase
        .from('whatsapp_conversations')
        .insert({
          store_id: adminStore.id,
          whatsapp_number: internationalNumber,
          status: 'open',
        })
        .select('*')
        .single()
      if (error) throw error
      setConversationPhone('')
      setActiveConversationId(data.id)
      setStatusMessage('Conversation created. Open WhatsApp to contact the customer.')
      await loadAdminData()
    } catch (err) {
      setErrorMessage(getErrorText(err))
    } finally {
      setBusyAction('')
    }
  }

  const updateConversationStatus = async (
    conversation: WhatsAppConversation,
    status: WhatsAppConversation['status'],
  ) => {
    if (!supabase || !adminStore) return
    setBusyAction(`conversation-${conversation.id}`)
    setErrorMessage('')
    setStatusMessage('')
    try {
      const { error } = await supabase
        .from('whatsapp_conversations')
        .update({ status })
        .eq('id', conversation.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      setStatusMessage('Conversation status updated.')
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
    setStatusMessage('')
    try {
      const { error } = await supabase
        .from('product_reviews')
        .update({ is_approved: isApproved })
        .eq('id', review.id)
        .eq('store_id', adminStore.id)
      if (error) throw error
      setStatusMessage(isApproved ? 'Review published.' : 'Review hidden from the storefront.')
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
      if (order.total_amount > 0 && received >= Number(order.total_amount)) {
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
      new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(order.created_at)) === today,
    )
  }, [adminStore?.timezone, orders])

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

  const ordersToConfirm = ordersNeedingAction.filter(
    (order) => order.status === 'pending_confirmation',
  )

  const awaitingDispatchOrders = ordersNeedingAction.filter(
    (order) =>
      order.status !== 'pending_confirmation' &&
      order.delivery_status !== 'failed_delivery',
  )

  const ordersWithBalance = useMemo(
    () =>
      orders.filter((order) => {
        const received = paymentSummaryByOrder.get(order.id)?.received ?? 0
        return order.status !== 'cancelled' && order.status !== 'draft' && Number(order.total_amount) > received
      }),
    [orders, paymentSummaryByOrder],
  )

  const dashboardOrders = useMemo(() => {
    if (dashboardFilter === 'payment') return ordersWithBalance
    if (dashboardFilter === 'dispatch') return awaitingDispatchOrders
    return ordersToConfirm
  }, [awaitingDispatchOrders, dashboardFilter, ordersToConfirm, ordersWithBalance])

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
      }
    >()
    for (const order of orders) {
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
      }
      summary.orderCount += 1
      summary.totalSpent += Number(order.total_amount)
      if (new Date(order.created_at).getTime() > new Date(summary.lastOrderAt).getTime()) {
        summary.lastOrderAt = order.created_at
        summary.name = order.customer_name
        summary.phone = phone || summary.phone
        summary.email = email || summary.email
      }
      byContact.set(key, summary)
    }
    return [...byContact.values()].sort(
      (first, second) =>
        new Date(second.lastOrderAt).getTime() - new Date(first.lastOrderAt).getTime(),
    )
  }, [orders])

  const activeConversation =
    conversations.find((conversation) => conversation.id === activeConversationId) ??
    conversations[0]
  const activeConversationMessages = useMemo(
    () =>
      messages
        .filter((message) => message.conversation_id === activeConversation?.id)
        .sort((first, second) => new Date(first.created_at).getTime() - new Date(second.created_at).getTime()),
    [activeConversation?.id, messages],
  )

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
    return products.filter(
      (product) =>
        product.is_active &&
        (!query || `${product.name} ${product.product_type}`.toLowerCase().includes(query)),
    )
  }, [inventorySearch, products])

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

  if (supabaseConfigurationError || !supabase) {
    return (
      <section className="section admin-page">
        <div className="container admin-container">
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
        <div className="container admin-container">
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
                  required
                  autoComplete="email"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="admin@sayara.co.ke"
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

  const emailMismatch =
    Boolean(configuredAdminEmail) &&
    (session.user.email ?? '').toLowerCase() !== configuredAdminEmail

  if (accessChecked && (!membership || emailMismatch)) {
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

  return (
    <section className="section admin-page" aria-labelledby="admin-dashboard-title">
      <div className="container admin-container">
        <div className="admin-header">
          <div>
            <p className="section-kicker">
              {adminStore?.name ?? 'Sayara Aesthetics'} · {membership?.role ?? 'admin'}
              {adminStore?.is_test_store ? ' · TEST STORE' : ''}
            </p>
            <h1 className="h2" id="admin-dashboard-title">
              Store Admin Dashboard
            </h1>
          </div>
          <div className="admin-actions-row">
            <button
              className="admin-menu-toggle"
              type="button"
              aria-label={sidebarOpen ? 'Close admin navigation' : 'Open admin navigation'}
              aria-expanded={sidebarOpen}
              onClick={() => setSidebarOpen((open) => !open)}
            >
              {sidebarOpen ? <FiX aria-hidden="true" /> : <FiMenu aria-hidden="true" />}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={() => void loadAdminData()}
              disabled={loadingData}
            >
              {loadingData ? 'Refreshing...' : 'Refresh'}
            </button>
            <a className="btn btn-secondary" href="/" onClick={onNavigate}>
              View Storefront
            </a>
            <button className="btn btn-primary" type="button" onClick={handleSignOut}>
              Sign out
            </button>
          </div>
        </div>

        {statusMessage && (
          <p className="admin-status" role="status">
            {statusMessage}
          </p>
        )}
        {errorMessage && (
          <p className="admin-error" role="alert">
            {errorMessage}
          </p>
        )}

        <div className={`admin-workspace${sidebarOpen ? '' : ' sidebar-collapsed'}`}>
          <aside className={`admin-sidebar${sidebarOpen ? ' is-open' : ' is-collapsed'}`}>
            <nav className="admin-sidebar-nav" aria-label="Admin sections" role="tablist">
              {(
                [
                  ['overview', 'Overview', FiHome],
                  ['orders', 'Orders', FiShoppingBag],
                  ['products', 'Products', FiPackage],
                  ['inventory', 'Inventory', FiBox],
                  ['restocking', 'Restocking', FiTruck],
                  ['payments', 'Payments', FiCreditCard],
                  ['expenses', 'Expenses', FiDollarSign],
                  ['customers', 'Customers', FiUsers],
                  ['messages', 'Messages', FiMessageSquare],
                  ['reviews', 'Reviews', FiStar],
                  ['settings', 'Storefront settings', FiSettings],
                ] as const
              ).map(([key, label, Icon]) => (
                <button
                  key={key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === key}
                  className={`admin-sidebar-link${activeTab === key ? ' is-active' : ''}`}
                  onClick={() => {
                    setActiveTab(key)
                    if (window.innerWidth <= 900) setSidebarOpen(false)
                  }}
                >
                  <Icon aria-hidden="true" />
                  <span>{label}</span>
                  {key === 'orders' && ordersNeedingAction.length > 0 && (
                    <span className="admin-sidebar-count">{ordersNeedingAction.length}</span>
                  )}
                  {key === 'products' && products.length > 0 && (
                    <span className="admin-sidebar-count">{products.length}</span>
                  )}
                  {key === 'messages' &&
                    conversations.filter((conversation) => conversation.status !== 'closed').length > 0 && (
                      <span className="admin-sidebar-count">
                        {conversations.filter((conversation) => conversation.status !== 'closed').length}
                      </span>
                    )}
                </button>
              ))}
            </nav>
          </aside>

          <div className="admin-main-content">

        {activeTab === 'overview' && (
          <div className="admin-section-stack">
            <div className="admin-kpi-grid">
              <button
                className={`admin-kpi-card admin-kpi-action${dashboardFilter === 'confirm' ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={dashboardFilter === 'confirm'}
                onClick={() => setDashboardFilter('confirm')}
              >
                <span className="admin-kpi-icon"><FiCheckCircle aria-hidden="true" /></span>
                <span className="admin-kpi-copy">
                  <span>Orders to confirm</span>
                  <strong>{ordersToConfirm.length}</strong>
                  <small>New orders waiting for your decision</small>
                </span>
                <span className="admin-kpi-action-label">Review and confirm <FiArrowRight aria-hidden="true" /></span>
              </button>
              <button
                className={`admin-kpi-card admin-kpi-action${dashboardFilter === 'dispatch' ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={dashboardFilter === 'dispatch'}
                onClick={() => setDashboardFilter('dispatch')}
              >
                <span className="admin-kpi-icon"><FiTruck aria-hidden="true" /></span>
                <span className="admin-kpi-copy">
                  <span>Ready to dispatch</span>
                  <strong>{awaitingDispatchOrders.length}</strong>
                  <small>Confirmed orders not yet sent out</small>
                </span>
                <span className="admin-kpi-action-label">Open dispatch queue <FiArrowRight aria-hidden="true" /></span>
              </button>
              <button
                className={`admin-kpi-card admin-kpi-action${dashboardFilter === 'payment' ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={dashboardFilter === 'payment'}
                onClick={() => setDashboardFilter('payment')}
              >
                <span className="admin-kpi-icon"><FiDollarSign aria-hidden="true" /></span>
                <span className="admin-kpi-copy">
                  <span>Payments to collect</span>
                  <strong>{formatCurrency(metrics.outstandingBalance, currency)}</strong>
                  <small>{ordersWithBalance.length} orders with a remaining balance</small>
                </span>
                <span className="admin-kpi-action-label">Review balances <FiArrowRight aria-hidden="true" /></span>
              </button>
            </div>
            <section className="admin-card admin-table-wrap" aria-labelledby="orders-needing-action-title">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">
                    {dashboardFilter === 'confirm'
                      ? 'Needs your decision'
                      : dashboardFilter === 'payment'
                        ? 'Collection queue'
                        : 'Fulfilment queue'}
                  </p>
                  <h2 className="h3" id="orders-needing-action-title">
                    {dashboardFilter === 'confirm'
                      ? 'Orders to confirm'
                      : dashboardFilter === 'payment'
                        ? 'Orders with a balance due'
                        : 'Orders ready to dispatch'}
                  </h2>
                  <p>
                    {dashboardFilter === 'confirm'
                      ? 'Confirm an order before preparing it.'
                      : dashboardFilter === 'payment'
                        ? 'Record money only after you have verified it was received.'
                        : 'Mark an order as dispatched when it leaves your store.'}
                  </p>
                </div>
                <button className="btn btn-secondary" type="button" onClick={() => setActiveTab('orders')}>
                  View all orders
                </button>
              </div>
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Order #</th>
                    <th>Customer</th>
                    <th>Item(s)</th>
                    <th>Total</th>
                    <th>Payment</th>
                    <th>Delivery</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {dashboardOrders.length === 0 ? (
                    <tr>
                      <td className="admin-empty-cell" colSpan={7}>
                        No orders in this queue.
                      </td>
                    </tr>
                  ) : dashboardOrders.map((order) => {
                    const items = orderItemsByOrder.get(order.id) ?? []
                    const phone = order.customer_whatsapp || order.customer_phone
                    const paymentStatus = paymentSummaryByOrder.get(order.id)?.status ?? 'Awaiting payment'
                    const amountDue = Math.max(
                      Number(order.total_amount) - (paymentSummaryByOrder.get(order.id)?.received ?? 0),
                      0,
                    )
                    const contactUrl = getWhatsAppHref(
                      phone,
                      dashboardFilter === 'payment'
                        ? `Hello ${order.customer_name}, a friendly reminder that ${formatCurrency(amountDue, order.currency_code)} remains due for your Sayara order ${order.id.slice(0, 8).toUpperCase()}.`
                        : `Hello ${order.customer_name}, we are contacting you about your Sayara order ${order.id.slice(0, 8).toUpperCase()}.`,
                    )
                    return (
                      <tr key={order.id}>
                        <td>
                          <strong>#{order.id.slice(0, 8).toUpperCase()}</strong>
                          {isDashboardDemoOrder(order) && <span className="admin-demo-badge">DEMO</span>}
                          <div className="admin-muted">
                            {new Date(order.created_at).toLocaleDateString('en-KE')}
                          </div>
                        </td>
                        <td>
                          <strong>{order.customer_name}</strong>
                          <div className="admin-muted">{phone || 'No phone number'}</div>
                        </td>
                        <td>
                          <div className="admin-order-items">
                            {items.length > 0
                              ? items.map((item) => (
                                <span key={item.id}>{item.quantity} × {item.product_name_snapshot}</span>
                              ))
                              : <span>{order.order_source} order</span>}
                          </div>
                        </td>
                        <td>{formatCurrency(Number(order.total_amount), order.currency_code)}</td>
                        <td>
                          <span className={`admin-payment-status ${paymentStatus === 'Received' ? 'is-paid' : ''}`}>
                            {paymentStatus}
                          </span>
                        </td>
                        <td>{order.delivery_status.replace(/_/g, ' ')}</td>
                        <td>
                          <div className="admin-order-actions">
                            {dashboardFilter === 'payment' ? (
                              <button
                                className="btn btn-primary admin-action-button"
                                type="button"
                                onClick={() => openPaymentFormForOrder(order)}
                              >
                                <FiCreditCard aria-hidden="true" /> Record payment
                              </button>
                            ) : order.status === 'pending_confirmation' ? (
                              <button
                                className="btn btn-primary admin-action-button"
                                type="button"
                                disabled={busyAction === `order-${order.id}`}
                                onClick={() => void updateOrderStatus(order, { status: 'confirmed' })}
                              >
                                <FiCheck aria-hidden="true" /> Confirm
                              </button>
                            ) : (
                              <button
                                className="btn btn-primary admin-action-button"
                                type="button"
                                disabled={busyAction === `order-${order.id}`}
                                onClick={() => void updateOrderStatus(order, { delivery_status: 'out_for_delivery' })}
                              >
                                <FiTruck aria-hidden="true" /> Dispatch
                              </button>
                            )}
                            <button
                              className="admin-icon-button"
                              type="button"
                              aria-label={`Edit order ${order.id.slice(0, 8)}`}
                              onClick={() => openOrderEditor(order)}
                            >
                              <FiEdit2 aria-hidden="true" />
                            </button>
                            <button
                              className="admin-icon-button"
                              type="button"
                              aria-label={`Check order ${order.id.slice(0, 8)}`}
                              onClick={() => setViewingOrder(order)}
                            >
                              <FiEye aria-hidden="true" />
                            </button>
                            {contactUrl && (
                              <a className="admin-icon-button" href={contactUrl} target="_blank" rel="noreferrer" aria-label={dashboardFilter === 'payment' ? `Send payment reminder to ${order.customer_name}` : `Contact ${order.customer_name}`}>
                                <FiMessageCircle aria-hidden="true" />
                              </a>
                            )}
                            <button
                              className="admin-icon-button"
                              type="button"
                              aria-label={`Print receipt for order ${order.id.slice(0, 8)}`}
                              onClick={() => handlePrintReceipt(order)}
                            >
                              <FiPrinter aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {activeTab === 'products' && (
          <div className="admin-section-stack">
            <div className="admin-products-toolbar">
              <p>{products.length} products in your store</p>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => setAddProductOpen(true)}
              >
                <FiPackage aria-hidden="true" />
                Add Product
              </button>
            </div>

            <div className="admin-card admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Image</th>
                    <th>Product name</th>
                    <th>Price</th>
                    <th>Stock</th>
                    <th>Description</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {products.map((product) => (
                    <tr key={product.id} className={!product.is_active ? 'is-archived' : ''}>
                      <td>
                        <img
                          className="admin-product-thumb"
                          src={product.image_url}
                          alt={product.name}
                          loading="lazy"
                        />
                      </td>
                      <td>
                        <strong>{product.name}</strong>
                        <div className="admin-muted">{product.product_type}</div>
                        {!product.is_active && <span className="admin-archived-label">Removed</span>}
                      </td>
                      <td>{formatCurrency(product.final_price, currency)}</td>
                      <td>{product.stock_count}</td>
                      <td>
                        {product.description || '—'}
                      </td>
                      <td>
                        <div className="admin-icon-actions">
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`Adjust stock for ${product.name}`}
                            title="Adjust Stock"
                            onClick={() => {
                              setAdjustingStockProduct(product)
                              setStockAdjustment('1')
                              setStockReason('adjustment')
                              setStockNote('Admin stock adjustment')
                            }}
                          >
                            <FiTruck aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button"
                            aria-label={`Edit product ${product.name}`}
                            title="Edit Product"
                            onClick={() => setEditingProduct(product)}
                          >
                            <FiEdit2 aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            className="admin-icon-button is-danger"
                            aria-label={`Delete product ${product.name}`}
                            title="Delete Product"
                            disabled={!product.is_active || busyAction === `delete-${product.id}`}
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
                        onChange={(e) => setNewProductName(e.target.value)}
                        placeholder="Glow Serum"
                      />
                    </label>
                    <label className="admin-field">
                      <span>Category / type</span>
                      <input
                        required
                        value={newProductType}
                        onChange={(e) => setNewProductType(e.target.value)}
                        placeholder="skincare-beauty"
                      />
                    </label>
                    <label className="admin-field">
                      <span>Price ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={newProductPrice}
                        onChange={(e) => setNewProductPrice(e.target.value)}
                        placeholder="1500"
                      />
                    </label>
                    <label className="admin-field">
                      <span>Initial stock</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={newProductStock}
                        onChange={(e) => setNewProductStock(e.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Image URL / path</span>
                      <input
                        required
                        value={newProductImage}
                        onChange={(e) => setNewProductImage(e.target.value)}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Supplier / restock URL</span>
                      <input
                        type="url"
                        value={newProductRestockUrl}
                        onChange={(e) => setNewProductRestockUrl(e.target.value)}
                        placeholder="https://supplier.example"
                      />
                    </label>
                    <label className="admin-field">
                      <span>Description</span>
                      <textarea
                        rows={3}
                        value={newProductDesc}
                        onChange={(e) => setNewProductDesc(e.target.value)}
                        placeholder="Short product description"
                      />
                    </label>
                  </div>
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
                <form className="admin-dialog admin-form" onSubmit={handleUpdateProduct}>
                  <div className="admin-dialog-header">
                    <h2 className="h3">Edit Product</h2>
                    <button
                      className="admin-icon-button"
                      type="button"
                      aria-label="Close edit product form"
                      onClick={() => setEditingProduct(null)}
                    >
                      <FiX aria-hidden="true" />
                    </button>
                  </div>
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
                      <span>Category / type</span>
                      <input
                        required
                        value={editingProduct.product_type}
                        onChange={(e) => setEditingProduct({ ...editingProduct, product_type: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Price ({currency})</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        required
                        value={editingProduct.final_price}
                        onChange={(e) => setEditingProduct({
                          ...editingProduct,
                          final_price: Number(e.target.value),
                        })}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Image URL / path</span>
                      <input
                        required
                        value={editingProduct.image_url}
                        onChange={(e) => setEditingProduct({ ...editingProduct, image_url: e.target.value })}
                      />
                    </label>
                    <label className="admin-field">
                      <span>Supplier / restock URL</span>
                      <input
                        type="url"
                        value={editingProduct.restock_url ?? ''}
                        onChange={(e) => setEditingProduct({
                          ...editingProduct,
                          restock_url: e.target.value || null,
                        })}
                        placeholder="https://supplier.example"
                      />
                    </label>
                    <label className="admin-field admin-field-full">
                      <span>Description</span>
                      <textarea
                        rows={4}
                        value={editingProduct.description}
                        onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })}
                      />
                    </label>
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
                      Save Product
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
            <section className="admin-card">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Stock control</p>
                  <h2 className="h3">Inventory</h2>
                </div>
                <label className="admin-search-field">
                  <FiSearch aria-hidden="true" />
                  <input
                    type="search"
                    value={inventorySearch}
                    onChange={(event) => setInventorySearch(event.target.value)}
                    placeholder="Search products"
                    aria-label="Search inventory"
                  />
                </label>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Available stock</th>
                      <th>Stock status</th>
                      <th>Last movement</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredInventoryProducts.length === 0 ? (
                      <tr><td className="admin-empty-cell" colSpan={5}>No matching active products.</td></tr>
                    ) : filteredInventoryProducts.map((product) => {
                      const latestMovement = inventoryMovements.find(
                        (movement) => movement.product_id === product.id,
                      )
                      return (
                        <tr key={product.id}>
                          <td>
                            <strong>{product.name}</strong>
                            <div className="admin-muted">{product.product_type}</div>
                          </td>
                          <td>{product.stock_count}</td>
                          <td>
                            <span className={`admin-stock-badge${product.stock_count <= Number(restockThreshold) ? ' is-low' : ''}`}>
                              {product.stock_count <= Number(restockThreshold) ? 'Low stock' : 'In stock'}
                            </span>
                          </td>
                          <td>
                            {latestMovement
                              ? `${latestMovement.quantity_change > 0 ? '+' : ''}${latestMovement.quantity_change} · ${latestMovement.reason.replace(/_/g, ' ')}`
                              : 'No movement recorded'}
                            {latestMovement && (
                              <div className="admin-muted">
                                {new Date(latestMovement.created_at).toLocaleDateString('en-KE')}
                              </div>
                            )}
                          </td>
                          <td>
                            <button
                              className="btn btn-secondary admin-action-button"
                              type="button"
                              onClick={() => {
                                setAdjustingStockProduct(product)
                                setStockAdjustment('1')
                                setStockReason('adjustment')
                                setStockNote('Inventory correction')
                              }}
                            >
                              Adjust stock
                            </button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="admin-card admin-table-wrap">
              <div className="admin-section-heading">
                <div>
                  <p className="section-kicker">Audit trail</p>
                  <h2 className="h3">Recent stock movements</h2>
                </div>
              </div>
              {inventoryMovements.length === 0 ? (
                <p className="admin-muted">No inventory changes recorded yet.</p>
              ) : (
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Product</th>
                      <th>Change</th>
                      <th>Reason</th>
                      <th>Note</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inventoryMovements.slice(0, 30).map((movement) => (
                      <tr key={movement.id}>
                        <td>{new Date(movement.created_at).toLocaleString('en-KE')}</td>
                        <td>{products.find((product) => product.id === movement.product_id)?.name ?? 'Archived product'}</td>
                        <td className={movement.quantity_change > 0 ? 'admin-positive' : 'admin-negative'}>
                          {movement.quantity_change > 0 ? '+' : ''}{movement.quantity_change}
                        </td>
                        <td>{movement.reason.replace(/_/g, ' ')}</td>
                        <td>{movement.note || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>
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
                      <th>Restock source</th>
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
                          {product.restock_url ? (
                            <a href={product.restock_url} target="_blank" rel="noreferrer">
                              Supplier link <FiExternalLink aria-hidden="true" />
                            </a>
                          ) : (
                            <button
                              className="admin-text-button"
                              type="button"
                              onClick={() => {
                                setActiveTab('products')
                                setEditingProduct(product)
                              }}
                            >
                              Add supplier link
                            </button>
                          )}
                        </td>
                        <td>
                          <button
                            className="btn btn-primary admin-action-button"
                            type="button"
                            onClick={() => {
                              setAdjustingStockProduct(product)
                              setStockAdjustment('1')
                              setStockReason('purchase')
                              setStockNote('Supplier restock received')
                            }}
                          >
                            <FiTruck aria-hidden="true" /> Receive stock
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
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
                  <p className="admin-muted">Profiles are grouped from the contact details on their orders.</p>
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
                    <th>Contact</th>
                    <th>Orders</th>
                    <th>Total spent</th>
                    <th>Last order</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {customerSummaries
                    .filter((customer) =>
                      `${customer.name} ${customer.phone} ${customer.email}`
                        .toLowerCase()
                        .includes(customerSearch.trim().toLowerCase()),
                    )
                    .map((customer) => {
                      const contactUrl = getWhatsAppHref(
                        customer.phone,
                        `Hello ${customer.name}, this is Sayara Aesthetics.`,
                      )
                      return (
                        <tr key={customer.key}>
                          <td><strong>{customer.name}</strong></td>
                          <td>
                            {customer.phone || '—'}
                            {customer.email && <div className="admin-muted">{customer.email}</div>}
                          </td>
                          <td>{customer.orderCount}</td>
                          <td>{formatCurrency(customer.totalSpent, currency)}</td>
                          <td>{new Date(customer.lastOrderAt).toLocaleDateString('en-KE')}</td>
                          <td>
                            {contactUrl ? (
                              <a className="btn btn-secondary admin-action-button" href={contactUrl} target="_blank" rel="noreferrer">
                                <FiMessageCircle aria-hidden="true" /> WhatsApp
                              </a>
                            ) : <span className="admin-muted">No phone</span>}
                          </td>
                        </tr>
                      )
                    })}
                  {customerSummaries.length === 0 && (
                    <tr><td className="admin-empty-cell" colSpan={6}>Customers appear here after their first order.</td></tr>
                  )}
                </tbody>
              </table>
            </section>
          </div>
        )}

        {activeTab === 'messages' && (
          <div className="admin-section-stack">
            <form className="admin-card admin-form" onSubmit={handleCreateConversation}>
              <div>
                <p className="section-kicker">Customer care</p>
                <h2 className="h3">Start a WhatsApp conversation</h2>
              </div>
              <div className="admin-inline-group">
                <label className="admin-field admin-message-phone">
                  <span>Customer WhatsApp number</span>
                  <input
                    type="tel"
                    required
                    value={conversationPhone}
                    onChange={(event) => setConversationPhone(event.target.value)}
                    placeholder="+254 7..."
                  />
                </label>
                <button className="btn btn-primary" type="submit" disabled={busyAction === 'create-conversation'}>
                  {busyAction === 'create-conversation' ? 'Creating...' : 'Create conversation'}
                </button>
              </div>
              <p className="admin-muted">
                WhatsApp opens separately. Incoming and sent messages appear here only when a WhatsApp provider/webhook is connected.
              </p>
            </form>

            <div className="admin-messages-layout">
              <section className="admin-card admin-conversation-list" aria-label="WhatsApp conversations">
                <h2 className="h3">Conversations</h2>
                {conversations.length === 0 ? (
                  <p className="admin-muted">No conversations saved yet.</p>
                ) : conversations.map((conversation) => {
                  const lastMessage = messages.find((message) => message.conversation_id === conversation.id)
                  return (
                    <button
                      className={`admin-conversation-item${activeConversation?.id === conversation.id ? ' is-active' : ''}`}
                      key={conversation.id}
                      type="button"
                      onClick={() => setActiveConversationId(conversation.id)}
                    >
                      <strong>{conversation.whatsapp_number}</strong>
                      <span>{lastMessage?.body || 'No synced message history'}</span>
                      <small>{conversation.status.replace(/_/g, ' ')}</small>
                    </button>
                  )
                })}
              </section>
              <section className="admin-card admin-message-thread" aria-label="Selected conversation">
                {!activeConversation ? (
                  <p className="admin-muted">Select a conversation to view its synced history.</p>
                ) : (
                  <>
                    <div className="admin-section-heading">
                      <div>
                        <p className="section-kicker">WhatsApp</p>
                        <h2 className="h3">{activeConversation.whatsapp_number}</h2>
                      </div>
                      <div className="admin-inline-group">
                        <select
                          aria-label="Conversation status"
                          value={activeConversation.status}
                          disabled={busyAction === `conversation-${activeConversation.id}`}
                          onChange={(event) =>
                            void updateConversationStatus(
                              activeConversation,
                              event.target.value as WhatsAppConversation['status'],
                            )
                          }
                        >
                          <option value="open">Open</option>
                          <option value="waiting_for_customer">Waiting for customer</option>
                          <option value="handed_off">Handed off</option>
                          <option value="closed">Closed</option>
                        </select>
                        <a
                          className="btn btn-secondary admin-action-button"
                          href={getWhatsAppHref(activeConversation.whatsapp_number, 'Hello from Sayara Aesthetics.')}
                          target="_blank"
                          rel="noreferrer"
                        >
                          <FiExternalLink aria-hidden="true" /> Open WhatsApp
                        </a>
                      </div>
                    </div>
                    <div className="admin-message-history">
                      {activeConversationMessages.length === 0 ? (
                        <p className="admin-muted">
                          No messages have synced for this conversation yet. Use Open WhatsApp to contact the customer.
                        </p>
                      ) : activeConversationMessages.map((message) => (
                        <article className={`admin-message-bubble is-${message.direction}`} key={message.id}>
                          <span>{message.sender_type.replace(/_/g, ' ')}</span>
                          <p>{message.body || (message.media_url ? 'Attachment' : 'Message has no text')}</p>
                          {message.media_url && (
                            <a href={message.media_url} target="_blank" rel="noreferrer">View attachment</a>
                          )}
                          <small>
                            {new Date(message.created_at).toLocaleString('en-KE')} · {message.delivery_status}
                          </small>
                        </article>
                      ))}
                    </div>
                  </>
                )}
              </section>
            </div>
          </div>
        )}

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
                <p className="admin-muted">No reviews in this view.</p>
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
            <div className="admin-orders-summary">
              <span>All orders today</span>
              <strong>{ordersToday.length}</strong>
              <small>{orders.length} total orders</small>
            </div>
            <div className="admin-card admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Order / item</th>
                    <th>Payment status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.length === 0 ? (
                    <tr><td className="admin-empty-cell" colSpan={4}>No orders yet.</td></tr>
                  ) : orders.map((order) => {
                    const customerPhone = order.customer_whatsapp || order.customer_phone
                    const items = orderItemsByOrder.get(order.id) ?? []
                    const paymentStatus = paymentSummaryByOrder.get(order.id)?.status ?? 'Awaiting payment'
                    const contactUrl = getWhatsAppHref(
                      customerPhone,
                      `Hello ${order.customer_name}, we are contacting you about your Sayara order ${order.id.slice(0, 8).toUpperCase()}.`,
                    )

                    return (
                      <tr key={order.id}>
                        <td>
                          <strong>{order.customer_name}</strong>
                          <div className="admin-muted">{customerPhone || 'No phone number'}</div>
                        </td>
                        <td>
                          <code>#{order.id.slice(0, 8).toUpperCase()}</code>
                          {isDashboardDemoOrder(order) && <span className="admin-demo-badge">DEMO</span>}
                          <div className="admin-order-items">
                            {items.length > 0
                              ? items.map((item) => (
                                <span key={item.id}>
                                  {item.quantity} × {item.product_name_snapshot}
                                </span>
                              ))
                              : <span>{order.order_source} order</span>}
                          </div>
                        </td>
                        <td>
                          <span className={`admin-payment-status ${paymentStatus === 'Received' ? 'is-paid' : ''}`}>
                            {paymentStatus}
                          </span>
                        </td>
                        <td>
                          <div className="admin-order-actions">
                            <button
                              className="btn btn-primary admin-action-button"
                              type="button"
                              disabled={
                                busyAction === `order-${order.id}` ||
                                order.status === 'draft' ||
                                order.delivery_status === 'out_for_delivery' ||
                                order.delivery_status === 'delivered'
                              }
                              onClick={() => void updateOrderStatus(
                                order,
                                order.status === 'pending_confirmation'
                                  ? { status: 'confirmed' }
                                  : { delivery_status: 'out_for_delivery' },
                              )}
                            >
                              {order.status === 'pending_confirmation'
                                ? <FiCheck aria-hidden="true" />
                                : <FiTruck aria-hidden="true" />}
                              {order.status === 'pending_confirmation' ? 'Confirm Order' : 'Save as Dispatched'}
                            </button>
                            <button
                              className="btn btn-secondary admin-action-button"
                              type="button"
                              onClick={() => setViewingOrder(order)}
                            >
                              <FiEye aria-hidden="true" />
                              Check order
                            </button>
                            {contactUrl ? (
                              <a
                                className="btn btn-secondary admin-action-button"
                                href={contactUrl}
                                target="_blank"
                                rel="noreferrer"
                              >
                                <FiMessageCircle aria-hidden="true" />
                                Contact Customer
                              </a>
                            ) : (
                              <button className="btn btn-secondary admin-action-button" type="button" disabled>
                                <FiMessageCircle aria-hidden="true" />
                                Contact Customer
                              </button>
                            )}
                            <button
                              className="btn btn-secondary admin-action-button"
                              type="button"
                              onClick={() => handlePrintReceipt(order)}
                            >
                              <FiPrinter aria-hidden="true" />
                              Print Receipt
                            </button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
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
                        #{viewingOrder.id.slice(0, 8).toUpperCase()}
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
                      <strong>{viewingOrder.delivery_town || viewingOrder.delivery_county || viewingOrder.delivery_method || 'Not specified'}</strong>
                      <span>{viewingOrder.delivery_address || 'No delivery address provided'}</span>
                      {viewingOrder.delivery_instructions && <span>{viewingOrder.delivery_instructions}</span>}
                    </div>
                    <div>
                      <span className="admin-muted">Order total</span>
                      <strong>{formatCurrency(Number(viewingOrder.total_amount), viewingOrder.currency_code)}</strong>
                      <span>{new Date(viewingOrder.created_at).toLocaleString('en-KE')}</span>
                      <span>Source: {viewingOrder.order_source}</span>
                    </div>
                  </div>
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
                            <strong>{item.product_name_snapshot}</strong>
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
                      <p className="section-kicker">Order #{editingOrder.id.slice(0, 8).toUpperCase()}</p>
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
              This is a manual payment log. It does not charge a card or send an M-Pesa request.
              Mark a payment received only after you confirm the money arrived.
            </p>
            <div className="admin-payment-overview">
              <button
                className={`admin-money-card admin-money-card-action${paymentView === 'outstanding' ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={paymentView === 'outstanding'}
                onClick={() => setPaymentView('outstanding')}
              >
                <span>Customer balances due</span>
                <strong>{formatCurrency(metrics.outstandingBalance, currency)}</strong>
                <small>{ordersWithBalance.length} unpaid or partly paid orders</small>
                <span className="admin-kpi-action-label">Open collection queue <FiArrowRight aria-hidden="true" /></span>
              </button>
              <button
                className={`admin-money-card admin-money-card-action${paymentView === 'history' ? ' is-selected' : ''}`}
                type="button"
                aria-pressed={paymentView === 'history'}
                onClick={() => setPaymentView('history')}
              >
                <span>Payments received</span>
                <strong>{formatCurrency(metrics.receivedPayments, currency)}</strong>
                <small>{metrics.receivedPaymentCount} confirmed payment records</small>
                <span className="admin-kpi-action-label">View payment history <FiArrowRight aria-hidden="true" /></span>
              </button>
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
                        `Hello ${order.customer_name}, a friendly reminder that ${formatCurrency(amountDue, order.currency_code)} remains due for your Sayara order ${order.id.slice(0, 8).toUpperCase()}.`,
                      )

                      return (
                        <tr key={order.id}>
                          <td>
                            <strong>#{order.id.slice(0, 8).toUpperCase()}</strong>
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
                              Order #{payment.order_id.slice(0, 8).toUpperCase()}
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
            <form className="admin-card admin-form" onSubmit={handleRecordExpense}>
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
            </form>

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
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="admin-section-stack">
            <form className="admin-card admin-form" onSubmit={handleSaveStoreSettings}>
              <div>
                <p className="section-kicker">Store identity</p>
                <h2 className="h3">Storefront settings</h2>
                <p className="admin-muted">
                  These details are saved to the store record and used by the storefront.
                </p>
              </div>
              <div className="admin-form-grid">
                <label className="admin-field">
                  <span>Store name</span>
                  <input required value={storeNameInput} onChange={(event) => setStoreNameInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Logo text</span>
                  <input value={logoTextInput} onChange={(event) => setLogoTextInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Logo subtext</span>
                  <input value={logoSubtextInput} onChange={(event) => setLogoSubtextInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Logo image URL</span>
                  <input type="url" value={logoUrlInput} onChange={(event) => setLogoUrlInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Store phone</span>
                  <input type="tel" value={phoneInput} onChange={(event) => setPhoneInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>WhatsApp number</span>
                  <input type="tel" value={whatsappInput} onChange={(event) => setWhatsappInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Contact email</span>
                  <input type="email" value={emailInputSettings} onChange={(event) => setEmailInputSettings(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Store location</span>
                  <input value={locationInput} onChange={(event) => setLocationInput(event.target.value)} />
                </label>
                <label className="admin-field admin-field-full">
                  <span>Announcement banner</span>
                  <input value={announcementInput} onChange={(event) => setAnnouncementInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Instagram URL</span>
                  <input type="url" value={instagramInput} onChange={(event) => setInstagramInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>TikTok URL</span>
                  <input type="url" value={tiktokInput} onChange={(event) => setTiktokInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Facebook URL</span>
                  <input type="url" value={facebookInput} onChange={(event) => setFacebookInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Pinterest URL</span>
                  <input type="url" value={pinterestInput} onChange={(event) => setPinterestInput(event.target.value)} />
                </label>
                <label className="admin-field">
                  <span>Storefront color palette</span>
                  <select value={paletteInput} onChange={(event) => setPaletteInput(event.target.value as 'pink' | 'beige')}>
                    <option value="pink">Soft pink</option>
                    <option value="beige">Warm beige</option>
                  </select>
                </label>
                <label className="admin-field">
                  <span>Free delivery threshold ({currency}; blank disables)</span>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    value={freeDeliveryInput}
                    onChange={(event) => setFreeDeliveryInput(event.target.value)}
                  />
                </label>
              </div>
              <div className="admin-actions-row">
                <button className="btn btn-primary" type="submit" disabled={busyAction === 'save-store-settings'}>
                  {busyAction === 'save-store-settings' ? 'Saving...' : 'Save storefront settings'}
                </button>
                <span className="admin-muted">
                  Store: {adminStore?.slug} · {adminStore?.is_published ? 'Published' : 'Unpublished'}
                </span>
              </div>
            </form>

            <form className="admin-card admin-form" onSubmit={handleCreateDeliveryZone}>
              <div>
                <p className="section-kicker">Fulfilment configuration</p>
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
                    <tr><th>Zone</th><th>Region</th><th>Fee</th><th>Estimated time</th><th>Status</th><th>Action</th></tr>
                  </thead>
                  <tbody>
                    {deliveryZones.length === 0 ? (
                      <tr><td className="admin-empty-cell" colSpan={6}>No delivery zones configured.</td></tr>
                    ) : deliveryZones.map((zone) => (
                      <tr key={zone.id}>
                        <td>{zone.name}</td>
                        <td>{zone.region}</td>
                        <td>{formatCurrency(Number(zone.delivery_fee), currency)}</td>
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
          </div>
        )}
          </div>
        </div>
      </div>
    </section>
  )
}
