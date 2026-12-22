import { useCallback, useEffect, useState, type FormEvent, type MouseEvent } from 'react'
import { FaWhatsapp } from 'react-icons/fa'
import { FiCheck, FiRefreshCw, FiStar } from 'react-icons/fi'
import {
  PiEnvelopeSimpleLight,
  PiHandHeartLight,
  PiMagnifyingGlassLight,
  PiPhoneLight,
  PiPrinterLight,
  PiStarLight,
  PiWalletLight,
} from 'react-icons/pi'
import accountCopy from '../config/account.json'
import shop from '../config/shop.json'
import { claimOrder, fetchMyOrders, type AccountOrder } from '../lib/account'
import {
  fetchStoreOrder,
  normalizeKenyanPhone,
  readLastOrder,
  saveLastOrder,
  submitOrderPayment,
  submitOrderReview,
  type SavedOrder,
  type TrackedOrder,
} from '../lib/orders'
import { PayNow } from './PayNow'
import { printReceipt, Receipt } from './Receipt'
import { getStageText, OrderMap, OrderProgress } from './OrderProgress'
import './AccountPage.css'

type OrderPageProps = {
  storeId: string | null
  storeSlug: string
  storeName: string
  locale: keyof typeof shop.content
  justPlaced: boolean
  whatsappPhone: string
  phone: string
  email: string
  shopCity: string
  signedIn: boolean
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void
  mpesa: { type: 'till' | 'paybill'; number: string; name: string } | null
}

export function OrderPage({
  storeId, storeSlug, storeName, locale, justPlaced, whatsappPhone, phone: shopPhone, email, shopCity, signedIn, onNavigate, mpesa,
}: OrderPageProps) {
  const copy = shop.content[locale].order
  const checkout = shop.content[locale].checkout
  const [saved, setSaved] = useState<SavedOrder | null>(() => readLastOrder(storeSlug))
  const [order, setOrder] = useState<TrackedOrder | null>(null)
  const [numberInput, setNumberInput] = useState('')
  const [phoneInput, setPhoneInput] = useState('')
  const [reference, setReference] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [ratings, setRatings] = useState<Record<string, number>>({})
  const [myOrders, setMyOrders] = useState<AccountOrder[]>([])
  const [paidOrder, setPaidOrder] = useState('')
  const [comments, setComments] = useState<Record<string, string>>({})

  const loadOrder = useCallback(async (lookup: SavedOrder, quiet = false) => {
    if (!storeId) return
    if (!quiet) {
      setBusy(true)
      setError('')
    }
    try {
      const result = await fetchStoreOrder(storeId, lookup)
      if (result) {
        // Keep the real order number, also when the order was found by name.
        const found = { orderNumber: result.order_number, phone: lookup.phone }
        setOrder(result)
        setSaved((current) =>
          current?.orderNumber === found.orderNumber && current.phone === found.phone ? current : found)
        saveLastOrder(storeSlug, found)
      } else if (!quiet) {
        setError(copy.notFound)
      }
    } catch (loadError) {
      console.error('Could not load the order.', loadError)
      if (!quiet) setError(copy.loadError)
    } finally {
      if (!quiet) setBusy(false)
    }
  }, [copy.loadError, copy.notFound, storeId, storeSlug])

  // Signed in: open the order they asked for, or the newest one still on its way.
  // Otherwise: the last order looked up or placed on this device.
  useEffect(() => {
    if (!storeId) return
    let cancelled = false
    const start = async () => {
      let mine: AccountOrder[] = []
      if (signedIn) {
        try {
          mine = await fetchMyOrders(storeId)
        } catch (ordersError) {
          console.error('Could not load your orders.', ordersError)
        }
        if (cancelled) return
        setMyOrders(mine)
      }
      const last = readLastOrder(storeSlug)
      const wanted = justPlaced ? last?.orderNumber : new URLSearchParams(window.location.search).get('order')
      const own = mine.find((item) => item.order_number === wanted)
        ?? (justPlaced ? undefined : mine.find((item) => item.status !== 'cancelled' && item.stage < 5) ?? mine[0])
      // A link from a WhatsApp message names the order: without an account, the
      // number is filled in and the person adds their phone.
      const linkedElsewhere = !justPlaced && !own && wanted && last?.orderNumber !== wanted
      if (linkedElsewhere) setNumberInput(wanted)
      const next = own ? { orderNumber: own.order_number, phone: own.phone } : linkedElsewhere ? null : last
      if (next) void loadOrder(next)
    }
    void start()
    return () => { cancelled = true }
  }, [justPlaced, loadOrder, signedIn, storeId, storeSlug])

  const orderStatus = order?.status
  const orderStage = order?.stage ?? 0
  useEffect(() => {
    if (!saved || !orderStatus || orderStatus === 'cancelled' || orderStage === 5) return
    const refresh = () => {
      if (!document.hidden) void loadOrder(saved, true)
    }
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [loadOrder, orderStage, orderStatus, saved])

  const handlePaid = useCallback(() => {
    if (!saved) return
    setPaidOrder(saved.orderNumber)
    void loadOrder(saved, true)
  }, [loadOrder, saved])

  const handleClaim = async () => {
    if (!storeId || !saved) return
    setBusy(true)
    setError('')
    try {
      await claimOrder(storeId, saved.orderNumber, saved.phone)
      setMyOrders(await fetchMyOrders(storeId))
      await loadOrder(saved)
    } catch (claimError) {
      console.error('Could not add the order to the account.', claimError)
      setError(copy.loadError)
      setBusy(false)
    }
  }

  const handleLookup = (event: FormEvent) => {
    event.preventDefault()
    const phone = normalizeKenyanPhone(phoneInput)
    if (!phone) {
      setError(checkout.invalidPhone)
      return
    }
    void loadOrder({ orderNumber: numberInput.trim(), phone })
  }

  const handlePaymentCode = async (event: FormEvent) => {
    event.preventDefault()
    if (!storeId || !saved) return
    setBusy(true)
    setError('')
    try {
      await submitOrderPayment(storeId, saved, reference.trim())
      setReference('')
      await loadOrder(saved)
    } catch (submitError) {
      const message = (submitError as { message?: string }).message ?? ''
      setError(
        message.includes('INVALID_REFERENCE') ? copy.codeInvalid
          : message.includes('REFERENCE_ALREADY_USED') ? copy.codeUsed
            : copy.loadError,
      )
      setBusy(false)
    }
  }

  const handleReview = async (event: FormEvent, itemId: string) => {
    event.preventDefault()
    if (!storeId || !saved || !ratings[itemId]) return
    setBusy(true)
    setError('')
    try {
      await submitOrderReview(storeId, saved, itemId, ratings[itemId], (comments[itemId] ?? '').trim())
      await loadOrder(saved)
    } catch (reviewError) {
      console.error('Could not send the rating.', reviewError)
      setError(copy.loadError)
      setBusy(false)
    }
  }

  const money = (amount: number) =>
    new Intl.NumberFormat(shop.currency.locale[locale], {
      style: 'currency',
      currency: order?.currency_code ?? shop.currency.code,
      maximumFractionDigits: 0,
    }).format(amount)

  const amountDue = order ? Math.max(order.total_amount - order.amount_received, 0) : 0
  const cancelled = order?.status === 'cancelled'
  const needsPayment = order && !cancelled && order.payment_method !== 'cash_on_delivery' && (amountDue > 0 || paidOrder === order.order_number)
  const whatsappChat = whatsappPhone ? `${shop.integrations.whatsappBaseUrl}${whatsappPhone.replace(/\D/g, '')}` : ''
  const whatsappUrl = order && whatsappPhone
    ? `${shop.integrations.whatsappBaseUrl}${whatsappPhone.replace(/\D/g, '')}?text=${encodeURIComponent([
      copy.whatsappMessage.replace('{store}', storeName).replace('{number}', order.order_number),
      ...order.items.map((item) => `- ${item.name}${item.variant ? ` (${item.variant})` : ''} × ${item.quantity}`),
      `${copy.total}: ${money(order.total_amount)}`,
    ].join('\n'))}`
    : ''

  const paymentSection = storeId && saved && needsPayment && (
    <section className="checkout-section">
      <h2><PiWalletLight aria-hidden="true" />{copy.payTitle}</h2>
      {order.payment_submitted ? <p role="status">{copy.codeReceived}</p> : (
        <PayNow key={order.order_number} storeId={storeId} order={order} saved={saved} amount={money(amountDue)} locale={locale} onPaid={handlePaid} />
      )}
      {order.delivery_fee === 0 && amountDue > 0 && <p>{copy.feeNote}</p>}
      {mpesa && amountDue > 0 && !order.payment_submitted && (
        <details className="pay-till">
          <summary>{copy.payTill}</summary>
          <dl className="mpesa-details">
            <div><dt>{mpesa.type === 'till' ? copy.till : copy.paybill}</dt><dd>{mpesa.number}</dd></div>
            {mpesa.type === 'paybill' && <div><dt>{copy.account}</dt><dd>{order.order_number}</dd></div>}
            {mpesa.name && <div><dt>{copy.payName}</dt><dd>{mpesa.name}</dd></div>}
            <div><dt>{copy.amount}</dt><dd>{money(amountDue)}</dd></div>
          </dl>
          <form className="order-code-form" onSubmit={handlePaymentCode}>
            <label>
              {copy.codeLabel}
              <input
                required
                autoCapitalize="characters"
                autoComplete="off"
                maxLength={12}
                placeholder="SGH7X2K9QP"
                value={reference}
                onChange={(event) => setReference(event.target.value)}
              />
            </label>
            <button className="btn btn-primary" type="submit" disabled={busy}>{copy.codeSubmit}</button>
          </form>
        </details>
      )}
    </section>
  )

  return (
    <section className="section checkout-page order-page">
      <div className="container">
        <div className={`checkout-heading${justPlaced && order ? ' is-placed' : ''}`}>
          {justPlaced && order && (
            <span className="order-seal" aria-hidden="true">
              <img src="/assets/images/chic/flower.svg" alt="" width="99" height="120" />
              <FiCheck />
            </span>
          )}
          {justPlaced && order && <p className="section-kicker">{order.order_number}</p>}
          <h1 className="h1">{justPlaced && order ? copy.thankYou : copy.trackTitle}</h1>
          <p>{justPlaced && order ? copy.thankYouText : copy.trackText}</p>
        </div>

        {!justPlaced && (
          <form className="order-lookup" onSubmit={handleLookup}>
            <section className="checkout-section">
              <h2><PiMagnifyingGlassLight aria-hidden="true" />{copy.lookupTitle}</h2>
              <div className="order-lookup-fields">
                <label>
                  {copy.lookupBy}
                  <input required placeholder={copy.lookupPlaceholder} value={numberInput} onChange={(event) => setNumberInput(event.target.value)} />
                </label>
                <label>
                  {checkout.phone}
                  <input required type="tel" autoComplete="tel" placeholder="0712 345 678" value={phoneInput} onChange={(event) => setPhoneInput(event.target.value)} />
                </label>
                <button className="btn btn-primary" type="submit" disabled={busy || !storeId}>{copy.lookupSubmit}</button>
              </div>
              {error && <p className="checkout-inline-error" role="alert">{error}</p>}
              <p className="order-help">
                {copy.lookupHelp}
                {whatsappChat && <a href={whatsappChat} target="_blank" rel="noreferrer"><FaWhatsapp aria-hidden="true" />WhatsApp</a>}
                {shopPhone && <a href={`tel:${shopPhone.replace(/[^\d+]/g, '')}`}><PiPhoneLight aria-hidden="true" />{copy.call}</a>}
                {email && <a href={`mailto:${email}`}><PiEnvelopeSimpleLight aria-hidden="true" />{copy.emailUs}</a>}
              </p>
            </section>
          </form>
        )}
        {justPlaced && error && <p className="checkout-inline-error" role="alert">{error}</p>}

        {!justPlaced && myOrders.length > 1 && (
          <nav className="order-switcher" aria-label={copy.yourOrders}>
            {myOrders.slice(0, 12).map((item) => (
              <button
                type="button"
                key={item.order_number}
                aria-pressed={item.order_number === order?.order_number}
                disabled={busy}
                onClick={() => void loadOrder({ orderNumber: item.order_number, phone: item.phone })}
              >
                <strong>{item.order_number}</strong>
                {item.status === 'cancelled' ? accountCopy[locale].cancelledStatus : copy.steps[item.stage - 1]}
              </button>
            ))}
          </nav>
        )}

        {order && saved && (
          <>
          {justPlaced && paymentSection && <div className="order-pay-first">{paymentSection}</div>}
          <section className="checkout-section order-now" aria-live="polite">
            <header>
              <div>
                <h2>{order.order_number}</h2>
                <p>{getStageText(order, copy)}</p>
              </div>
              <button className="order-refresh" type="button" disabled={busy} title={copy.updated} onClick={() => void loadOrder(saved)}>
                <FiRefreshCw aria-hidden="true" /> {copy.refresh}
              </button>
            </header>
            {!cancelled && <OrderProgress order={order} copy={copy} locale={shop.currency.locale[locale]} />}
            {order.tracking_number && (
              <p>{copy.tracking}: <strong>{[order.tracking_carrier, order.tracking_number].filter(Boolean).join(' · ')}</strong></p>
            )}
            {!order.in_account && (signedIn ? (
              <button className="account-pill" type="button" disabled={busy} onClick={() => void handleClaim()}>{copy.addToAccount}</button>
            ) : (
              <a className="account-pill" href="/login?next=/track" onClick={onNavigate}>{copy.loginToSave}</a>
            ))}
          </section>
          <div className="checkout-layout">
            <div className="checkout-form">
              {!justPlaced && paymentSection}

              {!cancelled && order.stage === 5 && (
                <section className="checkout-section">
                  <h2><PiStarLight aria-hidden="true" />{copy.rateTitle}</h2>
                  {order.items.map((item) => item.rating ? (
                    <p className="order-rated" key={item.id}><PiHandHeartLight aria-hidden="true" />{copy.rated.replace('{product}', item.name)}</p>
                  ) : (
                    <form className="order-rating" key={item.id} onSubmit={(event) => void handleReview(event, item.id)}>
                      <strong>{item.name}</strong>
                      <div role="radiogroup" aria-label={`${copy.rateTitle}: ${item.name}`}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            type="button"
                            role="radio"
                            aria-checked={ratings[item.id] === star}
                            aria-label={`${star} / 5`}
                            className={star <= (ratings[item.id] ?? 0) ? 'is-filled' : ''}
                            key={star}
                            onClick={() => setRatings((current) => ({ ...current, [item.id]: star }))}
                          >
                            <FiStar aria-hidden="true" />
                          </button>
                        ))}
                      </div>
                      {ratings[item.id] && (
                        <>
                          <textarea
                            rows={2}
                            maxLength={600}
                            aria-label={copy.rateComment}
                            placeholder={copy.rateComment}
                            value={comments[item.id] ?? ''}
                            onChange={(event) => setComments((current) => ({ ...current, [item.id]: event.target.value }))}
                          />
                          <button className="btn btn-primary" type="submit" disabled={busy}>{copy.rateSubmit}</button>
                        </>
                      )}
                    </form>
                  ))}
                </section>
              )}

              {!cancelled && <OrderMap order={order} copy={copy} from={shopCity} />}

              {whatsappUrl && (
                <a className="btn btn-secondary" href={whatsappUrl} target="_blank" rel="noreferrer">
                  <FaWhatsapp aria-hidden="true" /> {copy.whatsapp}
                </a>
              )}
            </div>

            <aside className="checkout-summary order-receipt">
              <p className="section-kicker">{order.amount_received > 0 ? copy.receipt : checkout.orderSummary}</p>
              <p className="order-receipt-meta">
                <strong>{storeName}</strong>
                <span>{order.order_number} · {new Date(order.created_at).toLocaleDateString(shop.currency.locale[locale], { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </p>
              {order.items.map((item) => (
                <div className="checkout-summary-line" key={`${item.name}-${item.variant}`}>
                  <span>{item.name}{item.variant && ` (${item.variant})`} × {item.quantity}</span>
                  <strong>{money(item.line_total)}</strong>
                </div>
              ))}
              <div className="checkout-summary-line">
                <span>{checkout.deliveryFee}</span>
                <span>{order.delivery_fee > 0 ? money(order.delivery_fee) : checkout.deliveryToConfirm}</span>
              </div>
              <div className="checkout-summary-total">
                <span>{copy.total}</span>
                <strong>{money(order.total_amount)}</strong>
              </div>
              <p>
                {order.payment_method === 'mpesa' ? checkout.mpesa : order.payment_method === 'card' ? checkout.card : checkout.cashOnDelivery}
                {order.amount_received > 0 && ` · ${copy.paid} ${money(order.amount_received)}`}
              </p>
              {order.payment_method === 'cash_on_delivery' && !cancelled && amountDue > 0 && (
                <p className="order-cod-due">{copy.codDue.replace('{amount}', money(amountDue))}</p>
              )}
              <p>{[order.pickup_provider, order.delivery_town, order.delivery_county].filter(Boolean).join(', ')}</p>
              <button
                className="account-text-button order-print"
                type="button"
                onClick={() => printReceipt(`${storeName} ${order.amount_received > 0 ? copy.receipt : checkout.orderSummary} ${order.order_number}`)}
              >
                <PiPrinterLight aria-hidden="true" /> {copy.downloadReceipt}
              </button>
            </aside>
          </div>
          <Receipt
            order={order}
            storeName={storeName}
            phone={shopPhone}
            email={email}
            siteUrl={window.location.origin}
            customerPhone={saved.phone}
            locale={shop.currency.locale[locale]}
            copy={{
              ...copy,
              orderSummary: checkout.orderSummary,
              receiptToConfirm: checkout.deliveryToConfirm,
              receiptDelivery: checkout.deliveryFee,
              paymentMethods: { mpesa: checkout.mpesa, card: checkout.card, cash_on_delivery: checkout.cashOnDelivery },
              deliveryMethods: { delivery: checkout.homeDelivery, pickup: checkout.pickup },
            }}
          />
          </>
        )}

      </div>
    </section>
  )
}
