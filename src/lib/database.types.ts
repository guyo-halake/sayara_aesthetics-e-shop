import type { AccountData, AccountOrder } from './account'
import type { TrackedOrder } from './orders'

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Store = {
  id: string
  slug: string
  name: string
  logo_text: string
  logo_subtext: string
  logo_url: string | null
  favicon_initial: string
  currency_code: string
  currency_locale: string
  timezone: string
  country: string | null
  city: string | null
  location_text: string | null
  phone: string | null
  whatsapp_phone: string | null
  contact_email: string | null
  instagram_url: string | null
  tiktok_url: string | null
  pinterest_url: string | null
  facebook_url: string | null
  announcement_text: string | null
  settings: Json
  is_published: boolean
  is_test_store: boolean
  created_at: string
  updated_at: string
}

export type Product = {
  id: string
  store_id: string
  name: string
  product_type: string
  category_id: string | null
  description: string
  base_price: number
  final_price: number
  minimum_discount_percent: number
  maximum_discount_percent: number
  stock_count: number
  restock_url: string | null
  supplier_phone: string | null
  supplier_email: string | null
  image_url: string
  volume_label: string
  key_benefit: string
  skin_type: string
  ingredients: string
  how_to_use: string
  warnings: string
  is_featured: boolean
  is_active: boolean
  is_test_data: boolean
  sort_order: number
  created_at: string
  updated_at: string
}

export type ProductImage = {
  id: string
  store_id: string
  product_id: string
  image_url: string
  alt_text: string
  image_type: 'gallery' | 'texture' | 'application' | 'lifestyle' | 'packaging'
  sort_order: number
  created_at: string
}

export type ProductCategory = {
  id: string
  store_id: string
  name: string
  slug: string
  sort_order: number
  is_active: boolean
  created_at: string
}

export type StoreCart = {
  cart_token: string
  store_id: string
  items: Json
  customer_name: string | null
  customer_email: string | null
  customer_phone: string | null
  status: 'active' | 'cleared'
  /** Browser, system, device, language, time zone, referrer, screen and country of the shopper. */
  visitor?: { [key: string]: string | undefined } | null
  created_at: string
  updated_at: string
}

export type ProductRitualStep = {
  id: string
  store_id: string
  product_id: string
  step_number: number
  title: string
  instruction: string
  created_at: string
}

export type ProductRecommendation = {
  store_id: string
  product_id: string
  recommended_product_id: string
  sort_order: number
  created_at: string
}

export type ProductReview = {
  id: string
  store_id: string
  product_id: string
  display_name: string
  rating: number
  title: string
  body: string
  verified_purchase: boolean
  customer_photo_url: string | null
  photo_consent: boolean
  is_approved: boolean
  created_at: string
}

export type StorePolicy = {
  id: string
  store_id: string
  policy_type: 'delivery' | 'returns' | 'privacy' | 'terms'
  locale: string
  title: string
  body: string
  is_published: boolean
  created_at: string
  updated_at: string
}

export type NewsletterSubscriber = {
  id: string
  store_id: string
  email: string
  is_subscribed: boolean
  subscribed_at: string
  unsubscribed_at: string | null
  source: string
}

export type StoreMember = {
  store_id: string
  user_id: string
  role: 'owner' | 'admin'
  status: 'invited' | 'active' | 'disabled'
  invited_by: string | null
  created_at: string
}

export type Order = {
  id: string
  store_id: string
  customer_id: string | null
  order_source: 'web' | 'whatsapp' | 'tiktok'
  status: 'draft' | 'pending_confirmation' | 'confirmed' | 'processing' | 'fulfilled' | 'cancelled'
  currency_code: string
  customer_name: string
  customer_email: string | null
  customer_phone: string | null
  customer_whatsapp: string | null
  subtotal_amount: number
  delivery_fee: number
  discount_amount: number
  total_amount: number
  source_reference: string | null
  customer_confirmed_at: string | null
  customer_confirmation_method: string | null
  created_by: string | null
  created_at: string
  updated_at: string
  payment_method: string | null
  delivery_method: 'delivery' | 'pickup' | null
  delivery_status:
    | 'awaiting_fulfillment'
    | 'preparing'
    | 'awaiting_delivery'
    | 'out_for_delivery'
    | 'delivered'
    | 'failed_delivery'
    | 'returned'
  delivery_address: string | null
  delivery_county: string | null
  delivery_town: string | null
  delivery_instructions: string | null
  pickup_provider: string | null
  recipient_name: string | null
  recipient_phone: string | null
  recipient_note: string | null
  tracking_carrier: string | null
  tracking_number: string | null
  tracking_url: string | null
  order_number: string | null
  recipient_email: string | null
  delivery_country?: string
  delivery_window?: string | null
  delivery_contact?: string | null
}

export type StoreCustomer = {
  id: string
  store_id: string
  user_id: string | null
  full_name: string
  username: string | null
  email: string | null
  phone: string | null
  location: string
  created_at: string
}

export type OrderItem = {
  id: string
  store_id: string
  order_id: string
  product_id: string | null
  product_name_snapshot: string
  product_type_snapshot: string
  quantity: number
  base_unit_price: number
  unit_price: number
  line_total: number
  created_at: string
  product_image_snapshot: string
  variant_label: string
}

export type InventoryMovement = {
  id: string
  store_id: string
  product_id: string
  quantity_change: number
  reason: 'initial_stock' | 'purchase' | 'sale' | 'adjustment' | 'return' | 'restock'
  note: string | null
  order_id: string | null
  created_by: string | null
  created_at: string
}

export type OrderEvent = {
  id: string
  store_id: string
  order_id: string
  event_type: string
  previous_status: string | null
  new_status: string | null
  actor_type: 'customer' | 'admin' | 'ai_agent' | 'system'
  actor_user_id: string | null
  details: Json
  created_at: string
}

export type ProductRequest = {
  id: string
  store_id: string
  product_name: string
  customer_name: string
  customer_email: string | null
  customer_phone: string | null
  quantity: number
  source: 'website' | 'whatsapp' | 'phone' | 'social' | 'other'
  status: 'open' | 'ordered' | 'closed'
  notes: string
  created_at: string
  updated_at: string
}

export type Payment = {
  id: string
  store_id: string
  order_id: string
  method: 'mpesa' | 'card' | 'cash_on_delivery' | 'bank_transfer' | 'tiktok' | 'other'
  status: 'pending' | 'received' | 'failed' | 'refunded' | 'voided'
  amount: number
  currency_code: string
  provider_reference: string | null
  received_at: string | null
  recorded_by: string | null
  notes: string
  created_at: string
}

export type StoreExpense = {
  id: string
  store_id: string
  description: string
  category: string
  amount: number
  currency_code: string
  expense_date: string
  reference: string | null
  notes: string
  is_voided: boolean
  recorded_by: string | null
  created_at: string
}

export type DeliveryZone = {
  id: string
  store_id: string
  name: string
  region: string
  delivery_fee: number
  minimum_delivery_fee: number
  maximum_delivery_fee: number
  estimated_days_min: number | null
  estimated_days_max: number | null
  is_active: boolean
  created_at: string
  updated_at: string
}

export type DeliveryMethod = {
  id: string
  store_id: string
  name: string
  coverage: string
  sort_order: number
  is_active: boolean
  /** Parcel services that drop at a stage need the stage name and a time; riders do not. */
  needs_stage?: boolean
  created_at: string
}

export type MessageEvent =
  | 'welcome' | 'order_received' | 'payment_received' | 'order_confirmed'
  | 'order_packaging' | 'order_on_the_way' | 'order_delivered' | 'order_cancelled'

export type MessageTemplate = {
  store_id: string
  event: MessageEvent
  channel: 'whatsapp' | 'email'
  enabled: boolean
  subject: string
  body: string
  updated_at: string
}

export type OutboxMessage = {
  id: string
  store_id: string
  event: string
  channel: 'whatsapp' | 'email'
  recipient: string
  subject: string
  body: string
  order_id: string | null
  customer_id: string | null
  status: 'queued' | 'sending' | 'sent' | 'failed'
  attempts: number
  last_error: string | null
  created_at: string
  claimed_at: string | null
  sent_at: string | null
}

export type WhatsAppConversation = {
  id: string
  store_id: string
  customer_id: string | null
  whatsapp_number: string
  provider_conversation_id: string | null
  status: 'open' | 'waiting_for_customer' | 'handed_off' | 'closed'
  assigned_to: string | null
  last_message_at: string | null
  created_at: string
  updated_at: string
}

export type WhatsAppMessage = {
  id: string
  store_id: string
  conversation_id: string
  provider_message_id: string | null
  direction: 'inbound' | 'outbound'
  sender_type: 'customer' | 'admin' | 'ai_agent' | 'system'
  message_type: 'text' | 'image' | 'document' | 'audio' | 'interactive' | 'other'
  body: string | null
  media_url: string | null
  delivery_status: 'received' | 'queued' | 'sent' | 'delivered' | 'read' | 'failed'
  provider_payload: Json
  created_at: string
}

export type PushSubscriptionRow = {
  endpoint: string
  store_id: string
  user_id: string
  p256dh: string
  auth: string
}

export type Database = {
  public: {
    Tables: {
      stores: {
        Row: Store
        Insert: Omit<Store, 'id' | 'created_at' | 'updated_at'> & {
          id?: string
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['stores']['Insert']>
        Relationships: []
      }
      store_members: {
        Row: StoreMember
        Insert: Pick<StoreMember, 'store_id' | 'user_id' | 'role'> &
          Partial<Omit<StoreMember, 'store_id' | 'user_id' | 'role'>>
        Update: Partial<StoreMember>
        Relationships: []
      }
      products: {
        Row: Product
        Insert: Omit<
          Product,
          | 'id'
          | 'created_at'
          | 'updated_at'
          | 'volume_label'
          | 'key_benefit'
          | 'skin_type'
          | 'ingredients'
          | 'how_to_use'
          | 'warnings'
          | 'category_id'
          | 'supplier_phone'
          | 'supplier_email'
          | 'minimum_discount_percent'
          | 'maximum_discount_percent'
        > & Partial<Pick<
          Product,
          | 'volume_label'
          | 'key_benefit'
          | 'skin_type'
          | 'ingredients'
          | 'how_to_use'
          | 'warnings'
          | 'category_id'
          | 'supplier_phone'
          | 'supplier_email'
          | 'minimum_discount_percent'
          | 'maximum_discount_percent'
        >> & {
          id?: string
          created_at?: string
          updated_at?: string
        }
        Update: Partial<Database['public']['Tables']['products']['Insert']>
        Relationships: []
      }
      push_subscriptions: {
        Row: PushSubscriptionRow
        Insert: PushSubscriptionRow
        Update: Partial<PushSubscriptionRow>
        Relationships: []
      }
      orders: {
        Row: Order
        Insert: Pick<Order, 'store_id' | 'order_source' | 'currency_code' | 'customer_name' | 'total_amount'> &
          Partial<Omit<Order, 'store_id' | 'order_source' | 'currency_code' | 'customer_name' | 'total_amount'>>
        Update: Partial<Order>
        Relationships: []
      }
      order_items: {
        Row: OrderItem
        Insert: Pick<
          OrderItem,
          | 'store_id'
          | 'order_id'
          | 'product_name_snapshot'
          | 'product_type_snapshot'
          | 'quantity'
          | 'base_unit_price'
          | 'unit_price'
          | 'line_total'
        > & Partial<Omit<
          OrderItem,
          | 'store_id'
          | 'order_id'
          | 'product_name_snapshot'
          | 'product_type_snapshot'
          | 'quantity'
          | 'base_unit_price'
          | 'unit_price'
          | 'line_total'
        >>
        Update: Partial<OrderItem>
        Relationships: []
      }
      inventory_movements: {
        Row: InventoryMovement
        Insert: Pick<
          InventoryMovement,
          'store_id' | 'product_id' | 'quantity_change' | 'reason'
        > & Partial<Omit<
          InventoryMovement,
          'store_id' | 'product_id' | 'quantity_change' | 'reason'
        >>
        Update: Partial<InventoryMovement>
        Relationships: []
      }
      order_events: {
        Row: OrderEvent
        Insert: Pick<OrderEvent, 'store_id' | 'order_id' | 'event_type' | 'actor_type'> &
          Partial<Omit<OrderEvent, 'store_id' | 'order_id' | 'event_type' | 'actor_type'>>
        Update: Partial<OrderEvent>
        Relationships: []
      }
      product_requests: {
        Row: ProductRequest
        Insert: Pick<ProductRequest, 'store_id' | 'product_name' | 'customer_name'> &
          Partial<Omit<ProductRequest, 'store_id' | 'product_name' | 'customer_name'>>
        Update: Partial<ProductRequest>
        Relationships: []
      }
      payments: {
        Row: Payment
        Insert: Pick<Payment, 'store_id' | 'order_id' | 'method' | 'amount' | 'currency_code'> &
          Partial<Omit<Payment, 'store_id' | 'order_id' | 'method' | 'amount' | 'currency_code'>>
        Update: Partial<Payment>
        Relationships: []
      }
      store_expenses: {
        Row: StoreExpense
        Insert: Pick<StoreExpense, 'store_id' | 'description' | 'amount' | 'currency_code'> &
          Partial<Omit<StoreExpense, 'store_id' | 'description' | 'amount' | 'currency_code'>>
        Update: Partial<StoreExpense>
        Relationships: []
      }
      delivery_zones: {
        Row: DeliveryZone
        Insert: Pick<DeliveryZone, 'store_id' | 'name' | 'region'> &
          Partial<Omit<DeliveryZone, 'store_id' | 'name' | 'region'>>
        Update: Partial<DeliveryZone>
        Relationships: []
      }
      message_templates: {
        Row: MessageTemplate
        Insert: MessageTemplate
        Update: Partial<Pick<MessageTemplate, 'enabled' | 'subject' | 'body' | 'updated_at'>>
        Relationships: []
      }
      message_outbox: {
        Row: OutboxMessage
        Insert: never
        Update: never
        Relationships: []
      }
      delivery_methods: {
        Row: DeliveryMethod
        Insert: Pick<DeliveryMethod, 'store_id' | 'name'> &
          Partial<Omit<DeliveryMethod, 'store_id' | 'name'>>
        Update: Partial<DeliveryMethod>
        Relationships: []
      }
      whatsapp_conversations: {
        Row: WhatsAppConversation
        Insert: Pick<WhatsAppConversation, 'store_id' | 'whatsapp_number'> &
          Partial<Omit<WhatsAppConversation, 'store_id' | 'whatsapp_number'>>
        Update: Partial<WhatsAppConversation>
        Relationships: []
      }
      whatsapp_messages: {
        Row: WhatsAppMessage
        Insert: Pick<
          WhatsAppMessage,
          'store_id' | 'conversation_id' | 'direction' | 'sender_type'
        > & Partial<Omit<
          WhatsAppMessage,
          'store_id' | 'conversation_id' | 'direction' | 'sender_type'
        >>
        Update: Partial<WhatsAppMessage>
        Relationships: []
      }
      product_images: {
        Row: ProductImage
        Insert: Omit<ProductImage, 'id' | 'created_at'> & {
          id?: string
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['product_images']['Insert']>
        Relationships: []
      }
      product_categories: {
        Row: ProductCategory
        Insert: Omit<ProductCategory, 'id' | 'created_at' | 'sort_order' | 'is_active'> & {
          id?: string
          created_at?: string
          sort_order?: number
          is_active?: boolean
        }
        Update: Partial<Database['public']['Tables']['product_categories']['Insert']>
        Relationships: []
      }
      store_customers: {
        Row: StoreCustomer
        Insert: Pick<StoreCustomer, 'store_id' | 'full_name'> & Partial<StoreCustomer>
        Update: Partial<StoreCustomer>
        Relationships: []
      }
      store_carts: {
        Row: StoreCart
        Insert: Pick<StoreCart, 'cart_token' | 'store_id'> & Partial<Omit<StoreCart, 'cart_token' | 'store_id'>>
        Update: Partial<StoreCart>
        Relationships: []
      }
      product_ritual_steps: {
        Row: ProductRitualStep
        Insert: Omit<ProductRitualStep, 'id' | 'created_at'> & {
          id?: string
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['product_ritual_steps']['Insert']>
        Relationships: []
      }
      product_recommendations: {
        Row: ProductRecommendation
        Insert: Omit<ProductRecommendation, 'created_at'> & {
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['product_recommendations']['Insert']>
        Relationships: []
      }
      product_reviews: {
        Row: ProductReview
        Insert: Omit<ProductReview, 'id' | 'created_at'> & {
          id?: string
          created_at?: string
        }
        Update: Partial<Database['public']['Tables']['product_reviews']['Insert']>
        Relationships: []
      }
      newsletter_subscribers: {
        Row: NewsletterSubscriber
        Insert: Pick<NewsletterSubscriber, 'store_id' | 'email'> &
          Partial<Omit<NewsletterSubscriber, 'store_id' | 'email'>>
        Update: Partial<NewsletterSubscriber>
        Relationships: []
      }
      store_policies: {
        Row: StorePolicy
        Insert: Pick<StorePolicy, 'store_id' | 'policy_type' | 'title' | 'body'> &
          Partial<Omit<StorePolicy, 'store_id' | 'policy_type' | 'title' | 'body'>>
        Update: Partial<StorePolicy>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      save_store_cart: {
        Args: {
          p_cart_token: string
          p_store_id: string
          p_items: Json
          p_customer_name?: string | null
          p_customer_email?: string | null
          p_customer_phone?: string | null
          p_visitor?: Json | null
        }
        Returns: undefined
      }
      place_store_order: {
        Args: {
          p_store_id: string
          p_checkout_token: string
          p_items: Json
          p_details: Json
          p_expected_total: number
        }
        Returns: { order_number: string; total_amount: number }
      }
      get_store_order: {
        Args: { p_store_id: string; p_order_number: string; p_phone: string }
        Returns: TrackedOrder | null
      }
      get_my_account: { Args: { p_store_id: string }; Returns: AccountData | null }
      add_store_admin: { Args: { p_store_id: string; p_email: string; p_phone?: string }; Returns: undefined }
      list_store_admins: {
        Args: { p_store_id: string }
        Returns: { email: string; role: 'owner' | 'admin'; confirmed: boolean; added_at: string }[]
      }
      get_my_orders: { Args: { p_store_id: string }; Returns: AccountOrder[] | null }
      is_username_available: { Args: { p_store_id: string; p_username: string }; Returns: boolean }
      save_my_profile: { Args: { p_store_id: string; p_details: Json }; Returns: undefined }
      save_my_lists: {
        Args: { p_store_id: string; p_wishlist: Json; p_bag: Json; p_bag_variants: Json }
        Returns: undefined
      }
      claim_store_order: {
        Args: { p_store_id: string; p_order_number: string; p_phone: string }
        Returns: undefined
      }
      submit_order_payment: {
        Args: { p_store_id: string; p_order_number: string; p_phone: string; p_reference: string }
        Returns: undefined
      }
      submit_order_review: {
        Args: {
          p_store_id: string
          p_order_number: string
          p_phone: string
          p_order_item_id: string
          p_rating: number
          p_comment: string
        }
        Returns: undefined
      }
      quote_delivery_fee: {
        Args: { p_store_id: string; p_county: string; p_subtotal: number }
        Returns: { delivery_fee: number; fee_status: 'free' | 'set' | 'to_confirm' }[]
      }
    }
    Enums: Record<string, never>
    CompositeTypes: Record<string, never>
  }
}
