import { useCallback, useEffect, useRef, useState } from 'react'
import { PiCreditCardLight, PiDeviceMobileLight, PiSealCheckLight, PiWalletLight } from 'react-icons/pi'
import shop from '../config/shop.json'
import { checkOnlinePayment, startOnlinePayment, takeAutoPay } from '../lib/payments'
import { normalizeKenyanPhone, type SavedOrder, type TrackedOrder } from '../lib/orders'

type State = 'idle' | 'starting' | 'waiting' | 'paid'

/** Pay what is still due: an M-Pesa prompt on the phone, or a card on Paystack's own page. */
export function PayNow({ storeId, order, saved, amount, locale, onPaid }: {
  storeId: string
  order: TrackedOrder
  saved: SavedOrder
  amount: string
  locale: keyof typeof shop.content
  onPaid: () => void
}) {
  const copy = shop.content[locale].order.pay
  const [phone, setPhone] = useState(`0${saved.phone.slice(3)}`)
  // Paystack adds the reference to the address when it sends a card customer back.
  const [reference, setReference] = useState(() => new URLSearchParams(window.location.search).get('reference') ?? '')
  const [state, setState] = useState<State>(reference ? 'waiting' : 'idle')
  const [method, setMethod] = useState<'mpesa' | 'card'>(order.payment_method === 'card' ? 'card' : 'mpesa')
  const [error, setError] = useState('')
  const autoStarted = useRef(false)

  const start = useCallback(async (chosen: 'mpesa' | 'card', payPhone: string) => {
    if (chosen === 'mpesa' && !normalizeKenyanPhone(payPhone)) {
      setError(copy.errors.INVALID_PHONE)
      return
    }
    setMethod(chosen)
    setState('starting')
    setError('')
    try {
      const payment = await startOnlinePayment(storeId, saved, chosen, payPhone)
      if (payment.url) {
        window.location.assign(payment.url)
        return
      }
      setReference(payment.reference)
      setState('waiting')
    } catch (startError) {
      const code = (startError as Error).message as keyof typeof copy.errors
      if (code === 'ALREADY_PAID') onPaid()
      setError(copy.errors[code] ?? copy.errors.OTHER)
      setState('idle')
    }
  }, [copy, onPaid, saved, storeId])

  // Straight after "Place order" the prompt goes out by itself, once.
  useEffect(() => {
    if (autoStarted.current) return
    const auto = takeAutoPay(order.order_number)
    if (!auto) return
    autoStarted.current = true
    const payPhone = auto.payPhone || saved.phone
    setPhone(`0${payPhone.slice(3)}`)
    void start(order.payment_method === 'card' ? 'card' : 'mpesa', payPhone)
  }, [order.order_number, order.payment_method, saved.phone, start])

  useEffect(() => {
    if (state !== 'waiting' || !reference) return
    let stopped = false
    let timer = 0
    const giveUpAt = Date.now() + 190_000
    const clearAddress = () => {
      if (window.location.search.includes('reference=')) {
        window.history.replaceState(null, '', window.location.pathname)
      }
    }
    const poll = async () => {
      const status = await checkOnlinePayment(reference).catch((checkError: unknown) => {
        console.error('Could not check the payment.', checkError)
        return 'waiting'
      })
      if (stopped) return
      if (status === 'paid') {
        clearAddress()
        setState('paid')
        onPaid()
      } else if (status === 'failed' || Date.now() > giveUpAt) {
        clearAddress()
        setError(status === 'failed' ? copy.errors.FAILED : copy.errors.NO_ANSWER)
        setState('idle')
      } else {
        timer = window.setTimeout(() => void poll(), 4000)
      }
    }
    void poll()
    return () => {
      stopped = true
      window.clearTimeout(timer)
    }
  }, [copy, onPaid, reference, state])

  if (state === 'paid') {
    return <p className="account-note" role="status"><PiSealCheckLight aria-hidden="true" /> {copy.paid}</p>
  }
  if (state === 'waiting') {
    return (
      <div className="pay-waiting" role="status">
        <span aria-hidden="true">{method === 'card' ? <PiCreditCardLight /> : <PiDeviceMobileLight />}</span>
        <div>
          <strong>{method === 'card' ? copy.checkingCard : copy.checkPhone}</strong>
          <p>{method === 'card' ? copy.checkingCardText : copy.checkPhoneText.replace('{amount}', amount)}</p>
          <button className="account-text-button" type="button" onClick={() => setState('idle')}>{copy.tryAgain}</button>
        </div>
      </div>
    )
  }
  return (
    <form className="pay-now" onSubmit={(event) => {
      event.preventDefault()
      void start('mpesa', phone)
    }}>
      <p className="pay-amount"><PiWalletLight aria-hidden="true" />{copy.due}<strong>{amount}</strong></p>
      {error && <p className="checkout-inline-error" role="alert">{error}</p>}
      <div className="pay-options">
        <label>
          {copy.phone}
          <input type="tel" autoComplete="tel" value={phone} onChange={(event) => setPhone(event.target.value)} />
        </label>
        <button className="btn btn-primary" type="submit" disabled={state === 'starting'}>
          <PiDeviceMobileLight aria-hidden="true" /> {copy.sendPrompt}
        </button>
        <button className="btn btn-secondary" type="button" disabled={state === 'starting'} onClick={() => void start('card', phone)}>
          <PiCreditCardLight aria-hidden="true" /> {copy.payCard}
        </button>
      </div>
      <p className="account-hint">{copy.secure}</p>
    </form>
  )
}
