import { FiCheck, FiExternalLink } from 'react-icons/fi'
import {
  PiClipboardTextLight,
  PiHouseLineLight,
  PiMapPinLight,
  PiPackageLight,
  PiSealCheckLight,
  PiTruckLight,
} from 'react-icons/pi'
import shop from '../config/shop.json'
import type { TrackedOrder } from '../lib/orders'

type Copy = (typeof shop.content)[keyof typeof shop.content]['order']

const stageIcons = [PiClipboardTextLight, PiSealCheckLight, PiPackageLight, PiTruckLight, PiHouseLineLight]

const getPlace = (order: TrackedOrder) =>
  [order.delivery_town, order.delivery_county].filter(Boolean).join(', ')

export const getStageText = (order: TrackedOrder, copy: Copy) => {
  if (order.status === 'cancelled') return copy.cancelled
  if (order.delivery_status === 'failed_delivery') return copy.failedDelivery
  if (order.delivery_status === 'returned') return copy.returned
  return copy.stepTexts[order.stage - 1].replace('{place}', getPlace(order) || 'you')
}

/** The five stages, with the time each one was reached. */
export function OrderProgress({ order, copy, locale }: { order: TrackedOrder; copy: Copy; locale: string }) {
  const formatTime = new Intl.DateTimeFormat(locale, {
    day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Nairobi',
  })
  return (
    <ol className={`order-stages is-stage-${order.stage}`}>
      {copy.steps.map((label, index) => {
        const stage = index + 1
        const Icon = stageIcons[index]
        const time = order.stage_times[stage]
        const state = stage < order.stage || order.stage === 5 ? 'is-done' : stage === order.stage ? 'is-current' : ''
        return (
          <li className={state} key={label} aria-current={stage === order.stage ? 'step' : undefined}>
            <span aria-hidden="true">{state === 'is-done' && stage < 5 ? <FiCheck /> : <Icon />}</span>
            <div>
              <strong>{label}</strong>
              {time && stage <= order.stage && <time dateTime={time}>{formatTime.format(new Date(time))}</time>}
            </div>
          </li>
        )
      })}
    </ol>
  )
}

/** Only the town and county go to Google, never the street address or the name. */
export function OrderMap({ order, copy, from }: { order: TrackedOrder; copy: Copy; from: string }) {
  const place = getPlace(order)
  if (!place) return null
  const destination = `${place}, Kenya`
  const origin = from && !destination.toLowerCase().includes(from.toLowerCase()) ? `${from}, Kenya` : ''
  const embed = origin
    ? `https://maps.google.com/maps?saddr=${encodeURIComponent(origin)}&daddr=${encodeURIComponent(destination)}&output=embed`
    : `https://maps.google.com/maps?q=${encodeURIComponent(destination)}&z=13&output=embed`
  const link = origin
    ? `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(origin)}&destination=${encodeURIComponent(destination)}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(destination)}`
  const live = order.stage === 4 && /^https:\/\//i.test(order.tracking_url ?? '') ? order.tracking_url : null

  return (
    <section className="checkout-section order-map">
      <h2><PiMapPinLight aria-hidden="true" />{copy.mapTitle}</h2>
      <iframe src={embed} title={`${copy.mapTitle}: ${place}`} loading="lazy" referrerPolicy="no-referrer" />
      <p>
        <strong>{[order.pickup_provider, place].filter(Boolean).join(' · ')}</strong>
        <a href={link} target="_blank" rel="noreferrer">{copy.openMap}<FiExternalLink aria-hidden="true" /></a>
      </p>
      {live && (
        <a className="btn btn-primary" href={live} target="_blank" rel="noreferrer">
          <PiTruckLight aria-hidden="true" /> {copy.liveTracking}
        </a>
      )}
    </section>
  )
}
