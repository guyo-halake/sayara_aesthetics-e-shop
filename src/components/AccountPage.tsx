import { useCallback, useEffect, useId, useState, type FormEvent, type InputHTMLAttributes, type MouseEvent, type ReactNode } from 'react'
import type { IconType } from 'react-icons'
import {
  PiArrowsClockwiseLight,
  PiAtLight,
  PiEnvelopeSimpleLight,
  PiEyeLight,
  PiEyeSlashLight,
  PiHandbagSimpleLight,
  PiHeartFill,
  PiHeartLight,
  PiLockKeyLight,
  PiMapPinLight,
  PiPackageLight,
  PiPhoneLight,
  PiReceiptLight,
  PiSealCheckLight,
  PiSignOutLight,
  PiStarLight,
  PiTruckLight,
  PiUserLight,
  PiWalletLight,
} from 'react-icons/pi'
import accountCopy from '../config/account.json'
import shop from '../config/shop.json'
import { checkPasswordsMatch,
  amountDue,
  changePassword,
  createCustomerAccount,
  fetchMyOrders,
  getAccountError,
  requestPasswordReset,
  saveMyProfile,
  signInCustomer,
  type AccountOrder,
  type AccountState,
} from '../lib/account'
import type { Product } from '../lib/database.types'
import { ChicLogo } from './ChicStorefront'
import './AccountPage.css'

type Locale = keyof typeof accountCopy
type Navigate = (path: string, options?: { replace?: boolean }) => void

function Field({
  label, icon: Icon, ...input
}: { label: string; icon: IconType } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="account-field">
      {label}
      <span><Icon aria-hidden="true" /><input {...input} /></span>
    </label>
  )
}

function PasswordField({
  label, copy, ...input
}: { label: string; copy: (typeof accountCopy)[Locale] } & InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false)
  const id = useId()
  return (
    <div className="account-field">
      <label htmlFor={id}>{label}</label>
      <span>
        <PiLockKeyLight aria-hidden="true" />
        <input {...input} id={id} required type={visible ? 'text' : 'password'} />
        <button
          type="button"
          aria-label={visible ? copy.hidePassword : copy.showPassword}
          aria-pressed={visible}
          onClick={() => setVisible(!visible)}
        >
          {visible ? <PiEyeSlashLight aria-hidden="true" /> : <PiEyeLight aria-hidden="true" />}
        </button>
      </span>
    </div>
  )
}

function AuthCard({ brandName, title, text, children }: {
  brandName: string
  title: string
  text: string
  children: ReactNode
}) {
  return (
    <section className="section account-page account-auth">
      <div className="account-card">
        <ChicLogo name={brandName} className="blooms" />
        <h1>{title}</h1>
        <p>{text}</p>
        {children}
      </div>
    </section>
  )
}

/** Reads the shared form fields; every input is named after the value it fills. */
const readForm = (event: FormEvent<HTMLFormElement>) => {
  event.preventDefault()
  const data = new FormData(event.currentTarget)
  return (name: string) => String(data.get(name) ?? '')
}

export function LoginPage({ account, storeId, storeSlug, brandName, locale, navigate }: {
  account: AccountState
  storeId: string | null
  storeSlug: string
  brandName: string
  locale: Locale
  navigate: Navigate
}) {
  const copy = accountCopy[locale]
  const [mode, setMode] = useState<'login' | 'create' | 'forgot'>(
    () => (new URLSearchParams(window.location.search).get('new') === '1' ? 'create' : 'login'),
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmEmail, setConfirmEmail] = useState('')
  const [linkSent, setLinkSent] = useState(false)

  const signedInAs = account.signedIn ? account.data?.role : undefined
  useEffect(() => {
    if (!signedInAs) return
    const next = new URLSearchParams(window.location.search).get('next') ?? ''
    // Only pages of this website, never an address someone put in a link.
    navigate(signedInAs === 'admin' ? '/admin' : /^\/[a-z]/i.test(next) ? next : '/profile', { replace: true })
  }, [navigate, signedInAs])

  const change = (next: typeof mode) => {
    setMode(next)
    setError('')
    setLinkSent(false)
  }
  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await action()
    } catch (caught) {
      setError(copy.errors[getAccountError(caught)])
    } finally {
      setBusy(false)
    }
  }

  if (confirmEmail) {
    return (
      <AuthCard brandName={brandName} title={copy.checkEmailTitle} text={copy.checkEmail.replace('{email}', confirmEmail)}>
        <button className="btn btn-primary" type="button" onClick={() => { setConfirmEmail(''); change('login') }}>
          {copy.backToLogin}
        </button>
      </AuthCard>
    )
  }

  if (mode === 'forgot') {
    return (
      <AuthCard brandName={brandName} title={copy.forgotTitle} text={copy.forgotText}>
        <form onSubmit={(event) => {
          const value = readForm(event)
          void run(async () => {
            await requestPasswordReset(value('email'))
            setLinkSent(true)
          })
        }}>
          <Field label={copy.email} icon={PiEnvelopeSimpleLight} name="email" type="email" autoComplete="email" required />
          {error && <p className="account-error" role="alert">{error}</p>}
          {linkSent && <p className="account-note" role="status">{copy.linkSent}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy}>{copy.sendLink}</button>
          <button className="account-text-button" type="button" onClick={() => change('login')}>{copy.backToLogin}</button>
        </form>
      </AuthCard>
    )
  }

  const creating = mode === 'create'
  return (
    <AuthCard
      brandName={brandName}
      title={creating ? copy.createTitle : copy.loginTitle}
      text={creating ? copy.createText : copy.loginText}
    >
      <div className="account-switch" role="group" aria-label={copy.menuLogin}>
        <button type="button" aria-pressed={!creating} onClick={() => change('login')}>{copy.login}</button>
        <button type="button" aria-pressed={creating} onClick={() => change('create')}>{copy.createTab}</button>
      </div>
      {creating ? (
        <form key="create" onSubmit={(event) => {
          const value = readForm(event)
          void run(async () => {
            if (!storeId) throw new Error('Store is not loaded')
            checkPasswordsMatch(value('password'), value('password_again'))
            const signedIn = await createCustomerAccount(storeId, storeSlug, {
              full_name: value('full_name'),
              username: value('username'),
              email: value('email'),
              phone: value('phone'),
              location: value('location'),
              password: value('password'),
            })
            if (!signedIn) setConfirmEmail(value('email').trim())
          })
        }}>
          <div className="account-fields">
            <Field label={copy.fullName} icon={PiUserLight} name="full_name" autoComplete="name" maxLength={120} required />
            <Field label={copy.username} icon={PiAtLight} name="username" autoComplete="off" autoCapitalize="none" spellCheck={false} minLength={3} maxLength={24} required />
            <Field label={copy.email} icon={PiEnvelopeSimpleLight} name="email" type="email" autoComplete="email" required />
            <Field label={copy.phone} icon={PiPhoneLight} name="phone" type="tel" autoComplete="tel" placeholder="0712 345 678" required />
            <Field label={copy.location} icon={PiMapPinLight} name="location" autoComplete="address-level2" placeholder={copy.locationHint} maxLength={160} required />
            <PasswordField label={copy.password} copy={copy} name="password" autoComplete="new-password" minLength={8} />
            <PasswordField label={copy.confirmPassword} copy={copy} name="password_again" autoComplete="new-password" minLength={8} />
          </div>
          {error && <p className="account-error" role="alert">{error}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy || !storeId}>{copy.create}</button>
        </form>
      ) : (
        <form key="login" onSubmit={(event) => {
          const value = readForm(event)
          void run(() => signInCustomer(storeSlug, value('identifier'), value('password')))
        }}>
          <Field label={copy.identifier} icon={PiUserLight} name="identifier" autoComplete="username" autoCapitalize="none" spellCheck={false} required />
          <PasswordField label={copy.password} copy={copy} name="password" autoComplete="current-password" />
          <button className="account-text-button is-forgot" type="button" onClick={() => change('forgot')}>{copy.forgot}</button>
          {(error || account.failed) && <p className="account-error" role="alert">{error || copy.loadError}</p>}
          <button className="btn btn-primary" type="submit" disabled={busy}>{copy.signIn}</button>
        </form>
      )}
    </AuthCard>
  )
}

export function ResetPasswordPage({ account, brandName, locale, navigate }: {
  account: AccountState
  brandName: string
  locale: Locale
  navigate: Navigate
}) {
  const copy = accountCopy[locale]
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  if (account.sessionReady && !account.signedIn) {
    return (
      <AuthCard brandName={brandName} title={copy.resetTitle} text={copy.linkExpired}>
        <button className="btn btn-primary" type="button" onClick={() => navigate('/login')}>{copy.backToLogin}</button>
      </AuthCard>
    )
  }
  return (
    <AuthCard brandName={brandName} title={copy.resetTitle} text={copy.resetText}>
      <form onSubmit={async (event) => {
        const value = readForm(event)
        setBusy(true)
        setError('')
        try {
          checkPasswordsMatch(value('password'), value('password_again'))
          await changePassword(value('password'))
          navigate(account.data?.role === 'admin' ? '/admin' : '/profile', { replace: true })
        } catch (caught) {
          setError(copy.errors[getAccountError(caught)])
          setBusy(false)
        }
      }}>
        <PasswordField label={copy.newPassword} copy={copy} name="password" autoComplete="new-password" minLength={8} />
        <PasswordField label={copy.confirmPassword} copy={copy} name="password_again" autoComplete="new-password" minLength={8} />
        {error && <p className="account-error" role="alert">{error}</p>}
        <button className="btn btn-primary" type="submit" disabled={busy || !account.signedIn}>{copy.savePassword}</button>
      </form>
    </AuthCard>
  )
}

const tabs = [
  { id: 'orders', icon: PiPackageLight },
  { id: 'payments', icon: PiReceiptLight },
  { id: 'wishlist', icon: PiHeartLight },
  { id: 'details', icon: PiUserLight },
] as const
type Tab = (typeof tabs)[number]['id']

const isArrived = (order: AccountOrder) => order.status !== 'cancelled' && order.stage === 5
const isToRate = (order: AccountOrder) => isArrived(order) && order.items.some((item) => item.product_id && !item.rating)
const isToPay = (order: AccountOrder) =>
  order.payment_method !== 'cash_on_delivery' && !order.payment_submitted && amountDue(order) > 0
const filters = [
  { id: 'all', icon: PiHandbagSimpleLight, matches: () => true },
  { id: 'pay', icon: PiWalletLight, matches: isToPay },
  { id: 'preparing', icon: PiPackageLight, matches: (order: AccountOrder) => order.status !== 'cancelled' && order.stage <= 3 },
  { id: 'onway', icon: PiTruckLight, matches: (order: AccountOrder) => order.status !== 'cancelled' && order.stage === 4 },
  { id: 'arrived', icon: PiSealCheckLight, matches: isArrived },
  { id: 'rate', icon: PiStarLight, matches: isToRate },
] as const

const readTab = (): Tab => {
  const value = new URLSearchParams(window.location.search).get('tab')
  return tabs.find((tab) => tab.id === value)?.id ?? 'orders'
}

export function ProfilePage({
  account, storeId, brandName, locale, products, favorites, onToggleFavorite, onAddToBag, onBuyAgain, onSignOut, navigate, onNavigate,
}: {
  account: AccountState
  storeId: string | null
  brandName: string
  locale: Locale
  products: Product[]
  favorites: string[]
  onToggleFavorite: (product: Product) => void
  onAddToBag: (product: Product) => void
  onBuyAgain: (items: { productId: string; quantity: number; variant: string }[]) => void
  onSignOut: () => void
  navigate: Navigate
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
}) {
  const copy = accountCopy[locale]
  const orderCopy = shop.content[locale].order
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all')
  const [orders, setOrders] = useState<AccountOrder[] | null>(null)
  const [ordersFailed, setOrdersFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const profile = account.data?.profile ?? null
  const role = account.data?.role
  const incomplete = Boolean(account.data) && !profile?.username
  const tab = incomplete ? 'details' : readTab()

  useEffect(() => {
    if (account.sessionReady && !account.signedIn) navigate('/login', { replace: true })
    else if (role === 'admin') navigate('/admin', { replace: true })
  }, [account.sessionReady, account.signedIn, navigate, role])

  const loadOrders = useCallback(async () => {
    if (!storeId || !account.userId) return
    setOrdersFailed(false)
    try {
      setOrders(await fetchMyOrders(storeId))
    } catch (loadError) {
      console.error('Could not load your orders.', loadError)
      setOrdersFailed(true)
    }
  }, [account.userId, storeId])

  useEffect(() => {
    void loadOrders()
    const refresh = () => void loadOrders()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [loadOrders])

  if (!account.data) {
    return (
      <section className="section account-page">
        <div className="account-empty" aria-busy={!account.failed}>
          {account.failed && (
            <>
              <p role="alert">{copy.loadError}</p>
              <button className="btn btn-primary" type="button" onClick={() => void account.reload()}>{copy.retry}</button>
              <button className="account-text-button" type="button" onClick={onSignOut}>{copy.signOut}</button>
            </>
          )}
        </div>
      </section>
    )
  }

  const formatMoney = new Intl.NumberFormat(shop.currency.locale[locale], {
    style: 'currency', currency: orders?.[0]?.currency_code ?? shop.currency.code, maximumFractionDigits: 0,
  })
  const formatDate = new Intl.DateTimeFormat(shop.currency.locale[locale], {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Nairobi',
  })
  const date = (value: string) => formatDate.format(new Date(value))
  const findProduct = (id: string | null) => products.find((product) => product.id === id)
  const shownOrders = (orders ?? []).filter(filters.find((item) => item.id === filter)?.matches ?? (() => true))
  const payments = (orders ?? [])
    .flatMap((order) => order.payments.map((payment) => ({ ...payment, order })))
    .sort((first, second) => second.created_at.localeCompare(first.created_at))
  const unpaid = (orders ?? []).filter((order) => amountDue(order) > 0)
  const openTab = (next: Tab) => {
    setError('')
    setMessage('')
    navigate(next === 'orders' ? '/profile' : `/profile?tab=${next}`, { replace: true })
  }
  const submit = async (action: () => Promise<void>, done: string) => {
    setBusy(true)
    setError('')
    setMessage('')
    try {
      await action()
      setMessage(done)
    } catch (caught) {
      setError(copy.errors[getAccountError(caught)])
    } finally {
      setBusy(false)
    }
  }
  const feedback = (
    <>
      {error && <p className="account-error" role="alert">{error}</p>}
      {message && <p className="account-note" role="status">{message}</p>}
    </>
  )
  const trackLink = (order: AccountOrder) => `/track?order=${encodeURIComponent(order.order_number)}`

  const ordersView = (
    <>
      <div className="account-filters" role="group" aria-label={copy.tabs.orders}>
        {filters.map(({ id, icon: Icon, matches }) => {
          const count = (orders ?? []).filter(matches).length
          return (
            <button type="button" key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>
              <span aria-hidden="true"><Icon />{count > 0 && id !== 'arrived' && <b>{count}</b>}</span>
              {copy.filters[id]}
              {count > 0 && <span className="visually-hidden"> ({count})</span>}
            </button>
          )
        })}
      </div>
      {orders?.length === 0 && (
        <div className="account-empty">
          <PiPackageLight aria-hidden="true" />
          <h2>{copy.noOrders}</h2>
          <p>{copy.noOrdersText}</p>
          <a className="btn btn-primary" href="/products" onClick={onNavigate}>{copy.startShopping}</a>
        </div>
      )}
      {orders && orders.length > 0 && shownOrders.length === 0 && <p className="account-empty">{copy.noneInView}</p>}
      <ul className="account-orders">
        {shownOrders.map((order) => {
          const cancelled = order.status === 'cancelled'
          const count = order.items.reduce((sum, item) => sum + item.quantity, 0)
          const canBuyAgain = order.items.some((item) => {
            const product = findProduct(item.product_id)
            return product && product.stock_count > 0 && product.final_price > 0
          })
          return (
            <li key={order.order_number}>
              <header>
                <div>
                  <strong>{order.order_number}</strong>
                  <small>{copy.orderedOn.replace('{date}', date(order.created_at))}</small>
                </div>
                <span className={`account-status${cancelled ? ' is-cancelled' : ''}`}>
                  {cancelled ? copy.cancelledStatus : orderCopy.steps[order.stage - 1]}
                </span>
              </header>
              <div className="account-order-items">
                {order.items.slice(0, 4).map((item) => {
                  const image = findProduct(item.product_id)?.image_url ?? item.image
                  return image && <img key={item.id} src={image} alt="" loading="lazy" />
                })}
                <p>
                  {order.items.map((item) => `${item.name}${item.variant ? ` (${item.variant})` : ''}${item.quantity > 1 ? ` × ${item.quantity}` : ''}`).join(', ')}
                </p>
              </div>
              {!cancelled && (
                <div className="account-order-line" aria-hidden="true">
                  {[1, 2, 3, 4, 5].map((stage) => <i key={stage} className={stage <= order.stage ? 'is-done' : ''} />)}
                </div>
              )}
              <footer>
                <p>
                  {count === 1 ? copy.itemCount : copy.itemsCount.replace('{count}', String(count))}
                  <strong>{formatMoney.format(order.total_amount)}</strong>
                </p>
                <div>
                  {canBuyAgain && (
                    <button
                      className="account-pill"
                      type="button"
                      onClick={() => onBuyAgain(order.items.flatMap((item) =>
                        item.product_id ? [{ productId: item.product_id, quantity: item.quantity, variant: item.variant }] : []))}
                    >
                      {copy.buyAgain}
                    </button>
                  )}
                  {isToRate(order) && <a className="account-pill" href={trackLink(order)} onClick={onNavigate}>{copy.rate}</a>}
                  <a className="account-pill is-main" href={trackLink(order)} onClick={onNavigate}>
                    {isToPay(order) ? copy.payNow : copy.track}
                  </a>
                </div>
              </footer>
            </li>
          )
        })}
      </ul>
      {orders && <p className="account-hint">{copy.missingOrder} <a href="/track" onClick={onNavigate}>{copy.track}</a></p>}
    </>
  )

  const paymentsView = orders && (
    <>
      <dl className="account-totals">
        <div>
          <dt>{copy.paidTotal}</dt>
          <dd>{formatMoney.format(orders.reduce((sum, order) => sum + Number(order.amount_received), 0))}</dd>
        </div>
        <div>
          <dt>{copy.dueTotal}</dt>
          <dd>{formatMoney.format(unpaid.reduce((sum, order) => sum + amountDue(order), 0))}</dd>
        </div>
      </dl>
      <ul className="account-rows">
        {unpaid.map((order) => (
          <li key={order.order_number}>
            <div><strong>{order.order_number}</strong><small>{date(order.created_at)}</small></div>
            <strong>{formatMoney.format(amountDue(order))}</strong>
            {isToPay(order)
              ? <a className="account-pill is-main" href={trackLink(order)} onClick={onNavigate}>{copy.payNow}</a>
              : <span className="account-status">{order.payment_submitted ? copy.paymentStatus.pending : copy.payOnDeliveryDue}</span>}
          </li>
        ))}
      </ul>
      {payments.length === 0 ? <p className="account-empty">{copy.noPayments}</p> : (
        <ul className="account-rows">
          {payments.map((payment) => (
            <li key={payment.id}>
              <div>
                <strong>{copy.paymentMethods[payment.method as keyof typeof copy.paymentMethods] ?? payment.method}{payment.reference && ` · ${payment.reference}`}</strong>
                <small>{payment.order.order_number} · {date(payment.created_at)}</small>
              </div>
              <strong>{formatMoney.format(payment.amount)}</strong>
              <span className={`account-status is-${payment.status}`}>{copy.paymentStatus[payment.status]}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )

  const wished = products.filter((product) => favorites.includes(product.id))
  const wishlistView = wished.length === 0 ? (
    <div className="account-empty">
      <PiHeartLight aria-hidden="true" />
      <p>{copy.emptyWishlist}</p>
      <a className="btn btn-primary" href="/products" onClick={onNavigate}>{copy.startShopping}</a>
    </div>
  ) : (
    <ul className="account-wishlist">
      {wished.map((product) => {
        const available = product.stock_count > 0 && product.final_price > 0
        return (
          <li key={product.id}>
            <a href={`/products/${product.id}`} onClick={onNavigate}>
              <img src={product.image_url} alt="" loading="lazy" />
              <strong>{product.name}</strong>
            </a>
            <p>{product.final_price > 0 ? formatMoney.format(product.final_price) : copy.outOfStock}</p>
            <div>
              <button className="account-pill is-main" type="button" disabled={!available} onClick={() => onAddToBag(product)}>
                {available ? copy.addToBag : copy.outOfStock}
              </button>
              <button
                className="account-heart"
                type="button"
                aria-label={`${shop.content[locale].product.removeFromWishlist}: ${product.name}`}
                onClick={() => onToggleFavorite(product)}
              >
                <PiHeartFill aria-hidden="true" />
              </button>
            </div>
          </li>
        )
      })}
    </ul>
  )

  const detailsView = (
    <div className="account-details">
      <form onSubmit={(event) => {
        const value = readForm(event)
        void submit(async () => {
          if (!storeId) return
          await saveMyProfile(storeId, {
            full_name: value('full_name'), username: value('username'), phone: value('phone'), location: value('location'),
          })
          await account.reload()
        }, copy.detailsSaved)
      }}>
        {incomplete && <p className="account-note">{copy.finishProfile}</p>}
        <div className="account-fields">
          <Field label={copy.fullName} icon={PiUserLight} name="full_name" autoComplete="name" defaultValue={profile?.full_name} maxLength={120} required />
          <Field label={copy.username} icon={PiAtLight} name="username" autoCapitalize="none" spellCheck={false} defaultValue={profile?.username ?? ''} minLength={3} maxLength={24} required />
          <Field label={copy.email} icon={PiEnvelopeSimpleLight} value={account.email} readOnly />
          <Field label={copy.phone} icon={PiPhoneLight} name="phone" type="tel" autoComplete="tel" defaultValue={profile?.phone ?? ''} required />
          <Field label={copy.location} icon={PiMapPinLight} name="location" placeholder={copy.locationHint} defaultValue={profile?.location} maxLength={160} required />
        </div>
        {feedback}
        <button className="btn btn-primary" type="submit" disabled={busy}>{copy.saveDetails}</button>
      </form>
      {!incomplete && (
        <form onSubmit={(event) => {
          const form = event.currentTarget
          const value = readForm(event)
          void submit(async () => {
            checkPasswordsMatch(value('password'), value('password_again'))
            await changePassword(value('password'))
            form.reset()
          }, copy.passwordSaved)
        }}>
          <PasswordField label={copy.newPassword} copy={copy} name="password" autoComplete="new-password" minLength={8} />
          <PasswordField label={copy.confirmPassword} copy={copy} name="password_again" autoComplete="new-password" minLength={8} />
          <button className="btn btn-secondary" type="submit" disabled={busy}>{copy.changePassword}</button>
        </form>
      )}
    </div>
  )

  return (
    <section className="section account-page">
      <div className="account-layout">
        <aside className="account-side">
          <ChicLogo name={brandName} />
          <span className="account-avatar" aria-hidden="true">{(profile?.full_name || account.email).slice(0, 1).toUpperCase()}</span>
          <h1>{profile?.full_name || copy.myProfile}</h1>
          {profile?.username && <p className="account-username">@{profile.username}</p>}
          <ul className="account-facts">
            <li><PiEnvelopeSimpleLight aria-hidden="true" />{account.email}</li>
            {profile?.phone && <li><PiPhoneLight aria-hidden="true" />{profile.phone}</li>}
            {profile?.location && <li><PiMapPinLight aria-hidden="true" />{profile.location}</li>}
          </ul>
          <nav aria-label={copy.myProfile}>
            {tabs.map(({ id, icon: Icon }) => (
              <button type="button" key={id} aria-current={tab === id ? 'page' : undefined} onClick={() => openTab(id)}>
                <Icon aria-hidden="true" />{copy.tabs[id]}
              </button>
            ))}
            <button type="button" onClick={onSignOut}><PiSignOutLight aria-hidden="true" />{copy.signOut}</button>
          </nav>
          {profile && <small>{copy.memberSince.replace('{date}', date(profile.created_at))}</small>}
        </aside>
        <div className="account-main" key={tab}>
          <h2>{copy.tabs[tab]}</h2>
          {ordersFailed && ['orders', 'payments'].includes(tab) && (
            <p className="account-error" role="alert">
              {copy.loadError}
              <button className="account-text-button" type="button" onClick={() => void loadOrders()}>
                <PiArrowsClockwiseLight aria-hidden="true" />{copy.retry}
              </button>
            </p>
          )}
          {tab === 'orders' ? ordersView : tab === 'payments' ? paymentsView : tab === 'wishlist' ? wishlistView : detailsView}
        </div>
      </div>
    </section>
  )
}
