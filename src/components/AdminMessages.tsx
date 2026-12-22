import { useCallback, useEffect, useMemo, useState } from 'react'
import { FaWhatsapp } from 'react-icons/fa'
import { FiCheck, FiMail, FiRefreshCw } from 'react-icons/fi'
import type { MessageEvent, MessageTemplate, OutboxMessage } from '../lib/database.types'
import { supabase } from '../lib/supabase'

// In the order a customer meets them.
const events: { id: MessageEvent; title: string; when: string }[] = [
  { id: 'welcome', title: 'Welcome', when: 'When someone creates an account' },
  { id: 'order_received', title: 'Order received', when: 'Right after an order is placed' },
  { id: 'payment_received', title: 'Payment received', when: 'When M-Pesa, card or a recorded payment comes in' },
  { id: 'order_confirmed', title: 'Order confirmed', when: 'When you confirm the order' },
  { id: 'order_packaging', title: 'Being packed', when: 'When the order moves to Packaging' },
  { id: 'order_on_the_way', title: 'On the way', when: 'When the order is marked On the way' },
  { id: 'order_delivered', title: 'Delivered', when: 'When the order is marked Delivered' },
  { id: 'order_cancelled', title: 'Cancelled', when: 'When an order is cancelled' },
]

const placeholders: [string, string][] = [
  ['{first_name}', 'Asha'],
  ['{name}', 'Asha Wanjiru'],
  ['{shop}', 'Sayara Aesthetics'],
  ['{shop_link}', 'https://sayaraaesthetics.azurewebsites.net'],
  ['{order_number}', 'SAYARA-0012-26'],
  ['{items}', '• Pearl hair clip × 2\n• Lip oil (Rose) × 1'],
  ['{total}', 'KES 2,450'],
  ['{amount}', 'KES 2,450'],
  ['{payment_line}', 'Payment: M-Pesa'],
  ['{delivery}', 'Pickup Mtaani, Kencom stage, Nairobi CBD, Nairobi City, 11 AM – 2 PM'],
  ['{courier_line}', 'Super Metro · SM-2231\n'],
  ['{track_link}', 'https://sayaraaesthetics.azurewebsites.net/track?order=SAYARA-0012-26'],
]

const fillSample = (text: string) =>
  placeholders.reduce((result, [key, sample]) => result.split(key).join(sample), text)

const statusLabel: Record<OutboxMessage['status'], string> = {
  queued: 'Waiting',
  sending: 'Sending',
  sent: 'Sent',
  failed: 'Not sent',
}

type Draft = Pick<MessageTemplate, 'enabled' | 'subject' | 'body'>
const draftKey = (template: Pick<MessageTemplate, 'event' | 'channel'>) => `${template.event}:${template.channel}`

/** Lets staff word every WhatsApp and email message and see what was sent. */
export function AdminMessages({ storeId }: { storeId: string }) {
  const [templates, setTemplates] = useState<MessageTemplate[]>([])
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [recent, setRecent] = useState<OutboxMessage[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [saving, setSaving] = useState('')
  const [saved, setSaved] = useState('')
  const [saveError, setSaveError] = useState('')

  const load = useCallback(async () => {
    if (!supabase || !storeId) return
    const [templateResult, outboxResult] = await Promise.all([
      supabase.from('message_templates').select('*').eq('store_id', storeId),
      supabase.from('message_outbox').select('*').eq('store_id', storeId)
        .order('created_at', { ascending: false }).limit(30),
    ])
    if (templateResult.error || outboxResult.error) {
      const error = templateResult.error ?? outboxResult.error
      console.error('Could not load customer messages.', error)
      // The tables arrive with the database update; until then explain instead of failing.
      setState(error?.code === '42P01' || error?.code === 'PGRST205' ? 'missing' : 'error')
      return
    }
    setTemplates(templateResult.data)
    setRecent(outboxResult.data)
    setState('ready')
  }, [storeId])

  useEffect(() => {
    void load()
  }, [load])

  const byKey = useMemo(
    () => Object.fromEntries(templates.map((template) => [draftKey(template), template])),
    [templates],
  )

  const current = (template: MessageTemplate): Draft => drafts[draftKey(template)] ?? template
  const edit = (template: MessageTemplate, changes: Partial<Draft>) => {
    setSaved('')
    setSaveError('')
    setDrafts((all) => ({ ...all, [draftKey(template)]: { ...current(template), ...changes } }))
  }

  const save = async (template: MessageTemplate, changes?: Partial<Draft>) => {
    if (!supabase) return
    const key = draftKey(template)
    const next = { ...current(template), ...changes }
    if (!next.body.trim()) {
      setSaveError('A message cannot be empty.')
      return
    }
    setSaving(key)
    setSaveError('')
    const { data, error } = await supabase.from('message_templates')
      .update({ enabled: next.enabled, subject: next.subject.trim(), body: next.body.trim(), updated_at: new Date().toISOString() })
      .eq('store_id', storeId).eq('event', template.event).eq('channel', template.channel)
      .select('*').single()
    setSaving('')
    if (error || !data) {
      console.error('Could not save the message.', error)
      setSaveError('Could not save. Check your connection and try again.')
      return
    }
    setTemplates((all) => all.map((item) => (draftKey(item) === key ? data : item)))
    setDrafts(({ [key]: _done, ...rest }) => rest)
    setSaved(key)
  }

  if (state === 'loading') return <p className="admin-muted">Loading messages…</p>
  if (state === 'missing') {
    return (
      <section className="admin-card">
        <h2 className="h3">Customer messages</h2>
        <p className="admin-muted">Messages turn on after the database update that comes with this version.</p>
      </section>
    )
  }
  if (state === 'error') {
    return (
      <section className="admin-card">
        <p className="admin-muted">Could not load the messages.</p>
        <button className="btn btn-secondary" type="button" onClick={() => void load()}>Try again</button>
      </section>
    )
  }

  const waiting = recent.filter((message) => message.status === 'queued' || message.status === 'sending').length
  return (
    <div className="admin-section-stack admin-messages">
      <section className="admin-card">
        <div className="admin-section-heading">
          <div>
            <p className="section-kicker">WhatsApp and email</p>
            <h2 className="h3">Customer messages</h2>
            <p className="admin-muted">
              These go out by themselves at each step. Words in {'{braces}'} are filled in for each customer.
              Switch a message off to stop sending it.
            </p>
          </div>
        </div>
        <details className="admin-message-words">
          <summary>Words you can use</summary>
          <dl>
            {placeholders.map(([key, sample]) => (
              <div key={key}><dt>{key}</dt><dd>{sample.split('\n')[0]}</dd></div>
            ))}
          </dl>
        </details>
        {saveError && <p className="admin-message-error" role="alert">{saveError}</p>}
        <div className="admin-message-list">
          {events.map((event) => (
            <details className="admin-message-event" key={event.id}>
              <summary>
                <strong>{event.title}</strong>
                <span className="admin-muted">{event.when}</span>
                <span className="admin-message-channels">
                  {(['whatsapp', 'email'] as const).map((channel) => {
                    const template = byKey[`${event.id}:${channel}`]
                    return template && (
                      <span key={channel} className={`admin-stock-badge${template.enabled ? '' : ' is-low'}`}>
                        {channel === 'whatsapp' ? 'WhatsApp' : 'Email'} {template.enabled ? 'on' : 'off'}
                      </span>
                    )
                  })}
                </span>
              </summary>
              <div className="admin-message-editors">
                {(['whatsapp', 'email'] as const).map((channel) => {
                  const template = byKey[`${event.id}:${channel}`]
                  if (!template) return null
                  const key = draftKey(template)
                  const draft = current(template)
                  const changed = Boolean(drafts[key])
                  return (
                    <form
                      className="admin-message-editor"
                      key={channel}
                      onSubmit={(submitEvent) => {
                        submitEvent.preventDefault()
                        void save(template)
                      }}
                    >
                      <div className="admin-message-editor-head">
                        <strong>
                          {channel === 'whatsapp' ? <FaWhatsapp aria-hidden="true" /> : <FiMail aria-hidden="true" />}
                          {channel === 'whatsapp' ? 'WhatsApp' : 'Email'}
                        </strong>
                        <label className="admin-checkbox-field">
                          <input
                            type="checkbox"
                            checked={draft.enabled}
                            disabled={saving === key}
                            onChange={(changeEvent) => void save(template, { enabled: changeEvent.target.checked })}
                          />
                          <span>Send this</span>
                        </label>
                      </div>
                      {channel === 'email' && (
                        <label className="admin-field">
                          <span>Subject</span>
                          <input
                            value={draft.subject}
                            maxLength={200}
                            onChange={(changeEvent) => edit(template, { subject: changeEvent.target.value })}
                          />
                        </label>
                      )}
                      <label className="admin-field">
                        <span>Message</span>
                        <textarea
                          rows={7}
                          maxLength={2000}
                          value={draft.body}
                          onChange={(changeEvent) => edit(template, { body: changeEvent.target.value })}
                        />
                      </label>
                      <details className="admin-message-preview">
                        <summary>Preview with an example customer</summary>
                        {channel === 'email' && <p><strong>{fillSample(draft.subject)}</strong></p>}
                        <p>{fillSample(draft.body)}</p>
                      </details>
                      <div className="admin-order-actions">
                        <button className="btn btn-primary admin-action-button" type="submit" disabled={!changed || saving === key}>
                          {saving === key ? 'Saving…' : 'Save'}
                        </button>
                        {changed && (
                          <button
                            className="btn btn-secondary admin-action-button"
                            type="button"
                            onClick={() => setDrafts(({ [key]: _dropped, ...rest }) => rest)}
                          >
                            Undo changes
                          </button>
                        )}
                        {saved === key && !changed && <span className="admin-muted"><FiCheck aria-hidden="true" /> Saved</span>}
                      </div>
                    </form>
                  )
                })}
              </div>
            </details>
          ))}
        </div>
      </section>

      <section className="admin-card admin-table-wrap">
        <div className="admin-section-heading">
          <div>
            <p className="section-kicker">Last 30</p>
            <h2 className="h3">Messages sent</h2>
            <p className="admin-muted">
              {waiting > 0
                ? `${waiting} waiting. They go out within a minute while the WhatsApp sender (n8n) is running.`
                : 'Each message is tried up to 5 times.'}
            </p>
          </div>
          <button className="btn btn-secondary admin-action-button" type="button" onClick={() => void load()}>
            <FiRefreshCw aria-hidden="true" /> Refresh
          </button>
        </div>
        {recent.length === 0 ? (
          <p className="admin-muted">No messages yet.</p>
        ) : (
          <table className="admin-table">
            <thead><tr><th>When</th><th>To</th><th>Message</th><th>Status</th></tr></thead>
            <tbody>
              {recent.map((message) => (
                <tr key={message.id}>
                  <td>{new Date(message.created_at).toLocaleString('en-KE', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</td>
                  <td>
                    {message.channel === 'whatsapp' ? <FaWhatsapp aria-label="WhatsApp" /> : <FiMail aria-label="Email" />}{' '}
                    {message.channel === 'whatsapp' ? `+${message.recipient}` : message.recipient}
                  </td>
                  <td>{events.find((event) => event.id === message.event)?.title ?? message.event}</td>
                  <td>
                    <span
                      className={`admin-stock-badge${message.status === 'failed' ? ' is-low' : ''}`}
                      title={message.last_error ?? undefined}
                    >
                      {statusLabel[message.status]}
                    </span>
                    {message.status !== 'sent' && message.last_error && <small className="admin-muted"> {message.last_error}</small>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  )
}
