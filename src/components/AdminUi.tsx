import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { IconType } from 'react-icons'
import { FiAlertTriangle, FiCheck, FiInfo, FiX } from 'react-icons/fi'
import { chicAssets } from '../lib/chic'

/* ---------- confirm dialog ---------- */

export type ConfirmOptions = {
  title: string
  body?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** Red confirm button, for actions that remove or cancel something. */
  danger?: boolean
}

type ConfirmRequest = ConfirmOptions & { resolve: (confirmed: boolean) => void }

function ConfirmDialog({ request, onClose }: { request: ConfirmRequest; onClose: (confirmed: boolean) => void }) {
  const titleId = useId()
  const bodyId = useId()
  const confirmRef = useRef<HTMLButtonElement>(null)
  const cancelRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    // A destructive action starts on Cancel, so Enter never removes anything by accident.
    ;(request.danger ? cancelRef : confirmRef).current?.focus()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, request.danger])

  return (
    <div className="admin-dialog-backdrop admin-confirm-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose(false)
    }}>
      <section
        className={`admin-confirm${request.danger ? ' is-danger' : ''}`}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={request.body ? bodyId : undefined}
      >
        <span className="admin-confirm-icon" aria-hidden="true">
          {request.danger ? <FiAlertTriangle /> : <FiInfo />}
        </span>
        <h2 id={titleId}>{request.title}</h2>
        {request.body && <p id={bodyId}>{request.body}</p>}
        <div className="admin-confirm-actions">
          <button ref={cancelRef} className="btn btn-secondary" type="button" onClick={() => onClose(false)}>
            {request.cancelLabel ?? 'Keep it'}
          </button>
          <button
            ref={confirmRef}
            className={`btn ${request.danger ? 'admin-btn-danger' : 'btn-primary'}`}
            type="button"
            onClick={() => onClose(true)}
          >
            {request.confirmLabel ?? 'Yes, continue'}
          </button>
        </div>
      </section>
    </div>
  )
}

/** Returns an async confirm() that opens the styled dialog, and the dialog to render. */
export function useConfirmDialog() {
  const [request, setRequest] = useState<ConfirmRequest | null>(null)
  const confirm = useCallback(
    (options: ConfirmOptions) => new Promise<boolean>((resolve) => setRequest({ ...options, resolve })),
    [],
  )
  const close = useCallback((confirmed: boolean) => {
    setRequest((current) => {
      current?.resolve(confirmed)
      return null
    })
  }, [])
  const dialog = request ? <ConfirmDialog request={request} onClose={close} /> : null
  return [confirm, dialog] as const
}

/* ---------- toasts ---------- */

type ToastTone = 'success' | 'info' | 'celebrate'
type Toast = { id: number; message: string; tone: ToastTone; undo?: () => void; leaving?: boolean }
export type Notify = (message: string, options?: { tone?: ToastTone; undo?: () => void }) => void

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>([])
  const nextId = useRef(1)

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.map((toast) => (toast.id === id ? { ...toast, leaving: true } : toast)))
    window.setTimeout(() => setToasts((current) => current.filter((toast) => toast.id !== id)), 260)
  }, [])

  const notify = useCallback<Notify>((message, options = {}) => {
    const id = nextId.current++
    setToasts((current) => [...current.slice(-2), { id, message, tone: options.tone ?? 'success', undo: options.undo }])
    window.setTimeout(() => dismiss(id), options.undo ? 8000 : 4500)
  }, [dismiss])

  const element = (
    <div className="admin-toasts" role="status" aria-live="polite">
      {toasts.map((toast) => (
        <div className={`admin-toast is-${toast.tone}${toast.leaving ? ' is-leaving' : ''}`} key={toast.id}>
          <span className="admin-toast-icon" aria-hidden="true">
            {toast.tone === 'info' ? <FiInfo /> : toast.tone === 'celebrate' ? '✿' : <FiCheck />}
          </span>
          <span className="admin-toast-message">{toast.message}</span>
          {toast.undo && (
            <button
              className="admin-toast-undo"
              type="button"
              onClick={() => {
                toast.undo?.()
                dismiss(toast.id)
              }}
            >
              Undo
            </button>
          )}
          <button className="admin-toast-close" type="button" aria-label="Dismiss" onClick={() => dismiss(toast.id)}>
            <FiX aria-hidden="true" />
          </button>
        </div>
      ))}
    </div>
  )

  return [notify, element] as const
}

/* ---------- sparkline ---------- */

export function Sparkline({ values, label }: { values: number[]; label?: string }) {
  const gradientId = useId()
  const width = 120
  const height = 36
  const max = Math.max(...values, 1)
  const step = values.length > 1 ? width / (values.length - 1) : width
  const points = values.map((value, index) => [index * step, height - 3 - (value / max) * (height - 8)] as const)
  const line = points.map(([x, y], index) => `${index ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${width},${height} L0,${height} Z`
  const last = points[points.length - 1]

  return (
    <svg className="admin-sparkline" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${gradientId})`} />
      <path className="admin-sparkline-line" d={line} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      {last && <circle cx={last[0]} cy={last[1]} r="2.6" fill="currentColor" />}
    </svg>
  )
}

/* ---------- empty state ---------- */

export function EmptyState({
  icon: Icon,
  title,
  text,
  action,
}: {
  icon: IconType
  title: string
  text?: string
  action?: { label: string; onClick: () => void }
}) {
  return (
    <div className="admin-empty-state">
      <span className="admin-empty-art" aria-hidden="true">
        <img src={`${chicAssets}/flower.svg`} alt="" width="99" height="120" />
        <span className="admin-empty-icon"><Icon /></span>
      </span>
      <strong>{title}</strong>
      {text && <p>{text}</p>}
      {action && (
        <button className="btn btn-primary" type="button" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  )
}

/* ---------- loading placeholders ---------- */

export function AdminSkeleton() {
  return (
    <div className="admin-skeleton" aria-busy="true" aria-label="Loading your shop">
      <span className="admin-skeleton-line is-title" />
      <span className="admin-skeleton-line is-short" />
      <div className="admin-skeleton-cards">
        {[0, 1, 2, 3].map((index) => <span className="admin-skeleton-card" key={index} />)}
      </div>
      <div className="admin-skeleton-table">
        {[0, 1, 2, 3, 4].map((index) => (
          <div className="admin-skeleton-row" key={index}>
            <span className="admin-skeleton-dot" />
            <span className="admin-skeleton-line" />
            <span className="admin-skeleton-line is-short" />
          </div>
        ))}
      </div>
    </div>
  )
}

/* ---------- new-order celebration ---------- */

const petalColors = ['#7c2741', '#b8923f', '#efc4c6', '#d9bd86', '#f3cfcf', '#a8475f']

/** A short burst of petals from the top of the screen whenever `burst` changes to a new value. */
export function Celebration({ burst }: { burst: number }) {
  const [active, setActive] = useState(0)

  useEffect(() => {
    if (!burst) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    setActive(burst)
    const timer = window.setTimeout(() => setActive(0), 2400)
    return () => window.clearTimeout(timer)
  }, [burst])

  if (!active) return null
  return (
    <div className="admin-celebration" aria-hidden="true" key={active}>
      {Array.from({ length: 28 }, (_, index) => (
        <span
          key={index}
          style={{
            left: `${(index * 37) % 100}%`,
            background: petalColors[index % petalColors.length],
            animationDelay: `${(index % 7) * 0.07}s`,
            ['--drift' as string]: `${((index * 53) % 140) - 70}px`,
            ['--spin' as string]: `${((index * 97) % 720) - 360}deg`,
          }}
        />
      ))}
    </div>
  )
}
