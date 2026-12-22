import { useEffect, useState, type MouseEvent } from 'react'
import { supabase } from '../lib/supabase'
import type { Database } from '../lib/database.types'

export type PolicyType = Database['public']['Tables']['store_policies']['Row']['policy_type']
type StorePolicy = Database['public']['Tables']['store_policies']['Row']

type PolicyPageProps = {
  storeId: string | null
  storeName: string
  locale: 'en' | 'sw'
  policyType: PolicyType
  contactPhone: string
  whatsappPhone: string
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
}

const POLICY_ORDER: PolicyType[] = ['privacy', 'delivery', 'returns', 'terms']

const POLICY_LABELS: Record<'en' | 'sw', Record<PolicyType, string>> = {
  en: {
    privacy: 'Privacy Policy',
    delivery: 'Delivery Policy',
    returns: 'Returns & Exchanges',
    terms: 'Terms of Service',
  },
  sw: {
    privacy: 'Sera ya Faragha',
    delivery: 'Sera ya Usafirishaji',
    returns: 'Marejesho na Mabadiliko',
    terms: 'Masharti ya Huduma',
  },
}

const FALLBACK_POLICIES: Record<PolicyType, { title: string; body: string }> = {
  privacy: {
    title: 'Privacy Policy',
    body: [
      'Sayara Aesthetics respects your privacy and handles personal information responsibly.',
      '',
      '1. Information We Collect',
      'When you sign up to our website, subscribe to our newsletter, or place an order or inquiry, we may collect your name, email address, phone number, and delivery details for order fulfillment and future preferences. Your shopping bag and wish list are stored locally on your device. Passwords are securely handled by our authentication provider and are not stored in our application tables.',
      '',
      '2. How We Use Your Information',
      'We use your contact and delivery details to respond to product inquiries, confirm and deliver your orders, and send order updates. We may email you about new products when you subscribe to our newsletter.',
      '',
      '3. Data Protection and Sharing',
      'We never sell your personal information. Delivery details needed to fulfill your order are shared only with our delivery partners. Access to customer records is protected by store membership and row-level security.',
      '',
      '4. Your Choices',
      'You may request to update or delete your contact or account information at any time by contacting us by email or through the website.',
    ].join('\n'),
  },
  delivery: {
    title: 'Delivery Policy',
    body: [
      'We deliver across all 47 counties in Kenya.',
      '',
      '• Nairobi & Environs: Same-day or next-day dispatch once your order is confirmed.',
      '• Upcountry Counties: Dispatched via trusted courier partners, typically arriving within 1–3 business days.',
      '• Delivery Fees: Confirmed transparently with you before payment is finalized.',
    ].join('\n'),
  },
  returns: {
    title: 'Returns & Exchanges',
    body: [
      'Your satisfaction matters to us.',
      '',
      '• Unused & Unopened Items: Eligible for exchange or return within 7 days of delivery in original packaging.',
      '• Damaged or Incorrect Items: Please contact us within 48 hours of delivery with a photo so we can arrange a prompt replacement.',
      '• Hygiene Notice: For safety and hygiene, opened skincare, cosmetics, and personal care items cannot be returned unless faulty.',
    ].join('\n'),
  },
  terms: {
    title: 'Terms of Service',
    body: [
      'By using the Sayara Aesthetics storefront, you agree to the following terms:',
      '',
      '• Product Availability: All items are subject to stock availability. Prices are listed in Kenyan shillings; US dollar prices may be shown where available.',
      '• Order Confirmation: Orders placed via WhatsApp, email, or the storefront are confirmed once stock and delivery details are verified by our team.',
      '• Intellectual Property: All branding, copy, and curated imagery on this site belong to Sayara Aesthetics.',
    ].join('\n'),
  },
}

const getPolicyHref = (type: PolicyType) => (type === 'privacy' ? '/privacy' : `/policies/${type}`)

export function PolicyPage({
  storeId,
  storeName,
  locale,
  policyType,
  contactPhone,
  whatsappPhone,
  onNavigate,
}: PolicyPageProps) {
  const [policies, setPolicies] = useState<StorePolicy[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const client = supabase
    if (!client || !storeId) {
      setPolicies([])
      return
    }

    const loadPolicies = async () => {
      setLoading(true)
      setError('')
      try {
        const { data, error: fetchError } = await client
          .from('store_policies')
          .select('*')
          .eq('store_id', storeId)
          .eq('is_published', true)

        if (fetchError) throw fetchError
        if (!cancelled) setPolicies(data ?? [])
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not load store policies.')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }

    void loadPolicies()
    return () => {
      cancelled = true
    }
  }, [storeId])

  const activePolicy =
    policies.find((p) => p.policy_type === policyType && p.locale === locale) ??
    policies.find((p) => p.policy_type === policyType && p.locale === 'en') ??
    policies.find((p) => p.policy_type === policyType)

  const fallback = FALLBACK_POLICIES[policyType]
  const title = activePolicy?.title || POLICY_LABELS[locale][policyType] || fallback.title
  const body = activePolicy?.body || fallback.body
  const paragraphs = body.split(/\n{2,}/).filter((block) => block.trim().length > 0)

  return (
    <section className="section policy-page" aria-labelledby="policy-page-title">
      <div className="container policy-container">
        <div className="policy-breadcrumb">
          <a href="/" onClick={onNavigate} className="policy-back-link">
            {locale === 'sw' ? 'Rudi nyumbani' : 'Back to home'}
          </a>
        </div>

        <nav className="policy-tabs" aria-label="Store policies">
          {POLICY_ORDER.map((type) => (
            <a
              key={type}
              href={getPolicyHref(type)}
              onClick={onNavigate}
              className={`policy-tab${type === policyType ? ' is-active' : ''}`}
              aria-current={type === policyType ? 'page' : undefined}
            >
              {POLICY_LABELS[locale][type]}
            </a>
          ))}
        </nav>

        <article className="policy-card">
          <p className="section-kicker">{storeName}</p>
          <h1 className="h1 policy-title" id="policy-page-title">
            {title}
          </h1>
          {activePolicy?.updated_at && (
            <p className="policy-updated">
              {locale === 'sw' ? 'Imesasishwa: ' : 'Last updated: '}
              {new Date(activePolicy.updated_at).toLocaleDateString()}
            </p>
          )}
          {loading && <p className="policy-status">Loading policy...</p>}
          {error && <p className="policy-status">{error}</p>}

          <div className="policy-body">
            {paragraphs.map((block, index) => (
              <p key={index} className="policy-paragraph">
                {block.split('\n').map((line, lineIndex) => (
                  <span key={lineIndex}>
                    {lineIndex > 0 && <br />}
                    {line}
                  </span>
                ))}
              </p>
            ))}
          </div>

          <div className="policy-contact-box">
            <p>
              {locale === 'sw'
                ? 'Una swali kuhusu sera hii? Wasiliana nasi:'
                : 'Questions about this policy? Reach out to us:'}{' '}
              {contactPhone && (
                <a href={`tel:${contactPhone.replace(/[^\d+]/g, '')}`}>{contactPhone}</a>
              )}
              {whatsappPhone && (
                <>
                  {' · '}
                  <a
                    href={`https://wa.me/${whatsappPhone.replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    WhatsApp
                  </a>
                </>
              )}
            </p>
          </div>
        </article>
      </div>
    </section>
  )
}
