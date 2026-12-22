import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { FiUserPlus, FiX } from 'react-icons/fi'
import { normalizeKenyanPhone } from '../lib/orders'
import { createDetachedClient, siteUrl, supabase } from '../lib/supabase'

type Admin = { email: string; role: 'owner' | 'admin'; confirmed: boolean; added_at: string }

const emptyForm = { email: '', phone: '', extraEmail: '', password: '', passwordAgain: '' }
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The "Add admin" button and window in the admin top bar. */
export function AdminAddAdmin({ storeId, onAdded }: { storeId: string; onAdded: (message: string) => void }) {
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState(emptyForm)
  const [admins, setAdmins] = useState<Admin[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const loadAdmins = useCallback(async () => {
    if (!supabase) return
    const { data, error: listError } = await supabase.rpc('list_store_admins', { p_store_id: storeId })
    if (listError) console.error('Could not load the admins.', listError)
    setAdmins(data ?? [])
  }, [storeId])

  useEffect(() => {
    if (open) void loadAdmins()
  }, [loadAdmins, open])

  const edit = (changes: Partial<typeof emptyForm>) => {
    setError('')
    setForm((current) => ({ ...current, ...changes }))
  }

  const close = () => {
    setOpen(false)
    setForm(emptyForm)
    setError('')
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const email = form.email.trim().toLowerCase()
    const extraEmail = form.extraEmail.trim().toLowerCase()
    const phone = normalizeKenyanPhone(form.phone)
    if (!emailPattern.test(email)) return setError('Enter a valid email address.')
    if (extraEmail && !emailPattern.test(extraEmail)) return setError('The extra email does not look right.')
    if (!phone) return setError('Enter a Kenyan phone number, for example 0712 345 678.')
    if (form.password.length < 8) return setError('The password needs at least 8 characters.')
    if (form.password !== form.passwordAgain) return setError('The two passwords do not match.')

    const signUpClient = createDetachedClient()
    if (!supabase || !signUpClient) return setError('The shop is not connected to the database.')
    setBusy(true)
    try {
      // A separate client, so the admin who is signed in here stays signed in.
      const { data, error: signUpError } = await signUpClient.auth.signUp({
        email,
        password: form.password,
        options: {
          emailRedirectTo: `${siteUrl}/admin`,
          data: { full_name: email.split('@')[0], phone, extra_email: extraEmail || null, role: 'admin' },
        },
      })
      if (signUpError) throw signUpError
      // Supabase answers this way when the email already has an account: it gets admin access as it is.
      const existing = !data.session && data.user?.identities?.length === 0
      const { error: addError } = await supabase.rpc('add_store_admin', { p_store_id: storeId, p_email: email, p_phone: phone })
      if (addError) throw addError
      onAdded(existing
        ? `${email} already had an account and is now an admin.`
        : `${email} is now an admin. We sent a confirmation email; they can sign in after confirming.`)
      setForm(emptyForm)
      void loadAdmins()
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught)
      console.error('Could not add the admin.', caught)
      setError(
        /rate limit/i.test(message) ? 'Too many emails were sent just now. Wait a few minutes and try again.'
          : /NOT_ALLOWED/.test(message) ? 'Only the shop owner or an admin can add admins.'
            : /USER_NOT_FOUND/.test(message) ? 'The account could not be created. Check the email and try again.'
              : /password/i.test(message) ? `Password: ${message}`
                : `Could not add the admin: ${message}`,
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button
        className="admin-icon-button"
        type="button"
        aria-label="Add admin"
        title="Add admin"
        onClick={() => setOpen(true)}
      >
        <FiUserPlus aria-hidden="true" />
      </button>
      {open && (
        <div className="admin-dialog-backdrop">
          <form className="admin-dialog admin-form admin-add-admin" onSubmit={(event) => void handleSubmit(event)} noValidate>
            <div className="admin-dialog-header">
              <div>
                <h2 className="h3">Add admin</h2>
                <p className="admin-field-hint">They get a confirmation email, then sign in with this email and password.</p>
              </div>
              <button className="admin-icon-button" type="button" aria-label="Close add admin" onClick={close}>
                <FiX aria-hidden="true" />
              </button>
            </div>
            <div className="admin-form-grid">
              <label className="admin-field">
                <span>Email</span>
                <input type="email" name="admin_email" autoComplete="off" required value={form.email} onChange={(event) => edit({ email: event.target.value })} />
              </label>
              <label className="admin-field">
                <span>Phone number</span>
                <input type="tel" name="admin_phone" autoComplete="off" required placeholder="0712 345 678" value={form.phone} onChange={(event) => edit({ phone: event.target.value })} />
              </label>
              <label className="admin-field">
                <span>Extra email (optional)</span>
                <input type="email" name="admin_extra_email" autoComplete="off" value={form.extraEmail} onChange={(event) => edit({ extraEmail: event.target.value })} />
              </label>
              <span aria-hidden="true" />
              <label className="admin-field">
                <span>Password</span>
                <input type="password" name="admin_password" autoComplete="new-password" required minLength={8} value={form.password} onChange={(event) => edit({ password: event.target.value })} />
              </label>
              <label className="admin-field">
                <span>Confirm password</span>
                <input type="password" name="admin_password_again" autoComplete="new-password" required minLength={8} value={form.passwordAgain} onChange={(event) => edit({ passwordAgain: event.target.value })} />
              </label>
            </div>
            {error && <p className="admin-add-admin-error" role="alert">{error}</p>}
            {admins.length > 0 && (
              <div className="admin-add-admin-list">
                <span>Admins now</span>
                <ul>
                  {admins.map((admin) => (
                    <li key={admin.email}>
                      <strong>{admin.email}</strong>
                      <span className={`admin-pill ${admin.confirmed ? 'is-paid' : 'is-pending'}`}>
                        {admin.role === 'owner' ? 'Owner' : admin.confirmed ? 'Admin' : 'Waiting for email confirmation'}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="admin-dialog-actions">
              <button className="btn btn-secondary" type="button" onClick={close}>Cancel</button>
              <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? 'Adding…' : 'Add admin'}</button>
            </div>
          </form>
        </div>
      )}
    </>
  )
}
