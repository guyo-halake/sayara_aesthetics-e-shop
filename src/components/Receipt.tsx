import { createPortal } from 'react-dom'
import { chicAssets } from '../lib/chic'
import type { TrackedOrder } from '../lib/orders'
import './Receipt.css'

export type ReceiptCopy = {
  receipt: string
  orderSummary: string
  receiptOrder: string
  receiptDate: string
  receiptCustomerPhone: string
  receiptDeliverTo: string
  receiptPayment: string
  receiptItem: string
  receiptQty: string
  receiptPrice: string
  receiptAmount: string
  receiptSubtotal: string
  receiptDelivery: string
  receiptToConfirm: string
  total: string
  receiptPaidAmount: string
  receiptBalance: string
  receiptPaidStamp: string
  receiptDueStamp: string
  receiptAwaitingStamp: string
  receiptCancelledStamp: string
  receiptThanks: string
  receiptFootnote: string
  paymentMethods: Record<string, string>
  deliveryMethods: Record<string, string>
}

type ReceiptProps = {
  order: TrackedOrder
  storeName: string
  phone: string
  email: string
  siteUrl: string
  customerPhone: string
  locale: string
  copy: ReceiptCopy
}

/** The printed receipt. Hidden on screen; "Download receipt" prints it, so it can be saved as a PDF. */
export function Receipt({ order, storeName, phone, email, siteUrl, customerPhone, locale, copy }: ReceiptProps) {
  const money = (amount: number) =>
    `${order.currency_code} ${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(amount)}`
  const due = Math.max(order.total_amount - order.amount_received, 0)
  const cancelled = order.status === 'cancelled'
  const stamp = cancelled
    ? { text: copy.receiptCancelledStamp, kind: 'cancelled' }
    : due <= 0
      ? { text: copy.receiptPaidStamp, kind: 'paid' }
      : order.payment_method === 'cash_on_delivery'
        ? { text: copy.receiptDueStamp.replace('{amount}', money(due)), kind: 'due' }
        : { text: copy.receiptAwaitingStamp, kind: 'due' }
  const date = new Date(order.created_at).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })
  const place = [order.pickup_provider, order.delivery_town, order.delivery_county].filter(Boolean).join(', ')
  const site = siteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')

  // Placed straight in <body>, so printing can hide everything else and use a single page.
  return createPortal(
    <article className="receipt-sheet" aria-hidden="true">
      <header className="receipt-head">
        <span className="receipt-logo">
          <span className="receipt-emblem">
            <img src={`${chicAssets}/logo-s.svg`} alt="" />
            <img src={`${chicAssets}/logo-flower.svg`} alt="" />
          </span>
          <img className="receipt-word" src={`${chicAssets}/logo-word.svg`} alt="" />
        </span>
        <div className="receipt-title">
          <h1>{due <= 0 && !cancelled ? copy.receipt : copy.orderSummary}</h1>
          <dl>
            <div><dt>{copy.receiptOrder}</dt><dd>{order.order_number}</dd></div>
            <div><dt>{copy.receiptDate}</dt><dd>{date}</dd></div>
          </dl>
        </div>
      </header>

      <p className={`receipt-stamp is-${stamp.kind}`}>{stamp.text}</p>

      <section className="receipt-info">
        <div>
          <h2>{copy.receiptDeliverTo}</h2>
          <p>{copy.deliveryMethods[order.delivery_method] ?? order.delivery_method}</p>
          {place && <p>{place}</p>}
          {customerPhone && <p>{copy.receiptCustomerPhone}: +{customerPhone}</p>}
        </div>
        <div>
          <h2>{copy.receiptPayment}</h2>
          <p>{copy.paymentMethods[order.payment_method] ?? order.payment_method}</p>
          {order.amount_received > 0 && <p>{copy.receiptPaidAmount}: {money(order.amount_received)}</p>}
        </div>
      </section>

      <table className="receipt-items">
        <thead>
          <tr>
            <th>{copy.receiptItem}</th>
            <th>{copy.receiptQty}</th>
            <th>{copy.receiptPrice}</th>
            <th>{copy.receiptAmount}</th>
          </tr>
        </thead>
        <tbody>
          {order.items.map((item) => (
            <tr key={item.id}>
              <td>
                {item.name}
                {item.variant && <small>{item.variant}</small>}
              </td>
              <td>{item.quantity}</td>
              <td>{money(item.line_total / item.quantity)}</td>
              <td>{money(item.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <dl className="receipt-totals">
        <div><dt>{copy.receiptSubtotal}</dt><dd>{money(order.subtotal_amount)}</dd></div>
        <div><dt>{copy.receiptDelivery}</dt><dd>{order.delivery_fee > 0 ? money(order.delivery_fee) : copy.receiptToConfirm}</dd></div>
        <div className="is-total"><dt>{copy.total}</dt><dd>{money(order.total_amount)}</dd></div>
        {order.amount_received > 0 && <div><dt>{copy.receiptPaidAmount}</dt><dd>{money(order.amount_received)}</dd></div>}
        {!cancelled && <div className="is-balance"><dt>{copy.receiptBalance}</dt><dd>{money(due)}</dd></div>}
      </dl>

      <footer className="receipt-foot">
        <img src={`${chicAssets}/flower.svg`} alt="" />
        <div>
          <p className="receipt-thanks">{copy.receiptThanks.replace('{shop}', storeName)}</p>
          <p>{[phone, email, site].filter(Boolean).join('  ·  ')}</p>
          <p className="receipt-note">{copy.receiptFootnote}</p>
        </div>
      </footer>
    </article>,
    document.body,
  )
}

/** Prints the receipt with a file name the browser offers when saving as PDF. */
export function printReceipt(fileName: string) {
  const title = document.title
  document.title = fileName
  window.addEventListener('afterprint', () => { document.title = title }, { once: true })
  window.print()
}
