import { useEffect, useState, type FormEvent } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Cloud, LockKeyhole, LogOut } from 'lucide-react'

export type Account = { client: SupabaseClient; userId?: string; email?: string }
const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
const enabled = Boolean(url && key && key.startsWith('sb_publishable_'))

export function useAccount() {
  const [state, setState] = useState<{ ready: boolean; account?: Account; failed?: boolean }>({
    ready: !enabled,
  })
  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    let stop: (() => void) | undefined
    void import('@supabase/supabase-js')
      .then(({ createClient }) => {
        if (cancelled) return
        const client = createClient(url, key, {
          auth: { flowType: 'pkce', detectSessionInUrl: true },
        })
        const { data } = client.auth.onAuthStateChange((_event, session) => {
          if (!cancelled)
            setState({
              ready: true,
              account: {
                client,
                userId: session?.user.id,
                email: session?.user.email,
              },
            })
        })
        stop = () => data.subscription.unsubscribe()
      })
      .catch(() => {
        if (!cancelled) setState({ ready: true, failed: true })
      })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [])
  return state
}

export default function AccountPanel({
  account,
  openGuest,
}: {
  account: Account
  openGuest: () => void
}) {
  const [signup, setSignup] = useState(false)
  const [pending, setPending] = useState(false)
  const [message, setMessage] = useState('')
  const auth = account.client.auth
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (pending) return
    const form = new FormData(e.currentTarget)
    const email = String(form.get('email')).trim()
    const password = String(form.get('password'))
    setPending(true)
    setMessage('')
    try {
      if (signup) {
        const { data, error } = await auth.signUp({
          email,
          password,
          options: { emailRedirectTo: location.origin + '/' },
        })
        if (error) {
          if (error.code === 'email_address_not_authorized') {
            setMessage(
              'Email delivery is restricted on this project. You can still save on this device.',
            )
          } else if (error.status === 429) setMessage('Signup limit reached. Please try later.')
          else
            setMessage('Could not create your account. Check the email and password or try later.')
        } else if (!data.session) {
          setMessage('If a confirmation email arrives, open it in this browser, then sign in.')
          setSignup(false)
        }
      } else {
        const { error } = await auth.signInWithPassword({ email, password })
        if (error)
          setMessage('Sign-in failed. Check your details and confirm your email if required.')
      }
    } catch {
      setMessage('Account service unavailable. Check your connection and try again.')
    } finally {
      setPending(false)
    }
  }
  if (account.userId)
    return (
      <div className="account-box">
        <Cloud size={26} />
        <h3>Private workspace</h3>
        <p className="account-email">{account.email}</p>
        <p>
          Save a snapshot before signing out. The editor, undo history and imported rows will be
          cleared. Your saved workflows stay in your account.
        </p>
        <button
          className="btn"
          disabled={pending}
          onClick={async () => {
            setPending(true)
            try {
              const { error } = await auth.signOut({ scope: 'local' })
              if (error) throw error
            } catch {
              setMessage('Could not sign out. Check your connection and retry.')
            } finally {
              setPending(false)
            }
          }}
        >
          <LogOut size={16} />
          Sign out
        </button>
        {message && <p role="alert">{message}</p>}
      </div>
    )
  return (
    <form onSubmit={submit} className="account-box">
      <LockKeyhole size={24} />
      <h3>{signup ? 'Create your account' : 'Sign in to FlowForge'}</h3>
      <p>
        Use private snapshots across devices. Your guest draft stays in this browser. Signing in
        opens a separate editor and clears imported CSV rows.
      </p>
      {signup && import.meta.env.VITE_PUBLIC_SIGNUP !== 'true' && (
        <aside className="signup-note">
          <strong>Team signup only</strong>
          <p>
            Confirmation emails go to Supabase project team members. Guests can save on this device
            and import workflow files from Templates.
          </p>
          <button className="btn" type="button" disabled={pending} onClick={openGuest}>
            Continue in this browser
          </button>
        </aside>
      )}
      <label>
        Email
        <input name="email" autoComplete="email" type="email" maxLength={254} required />
      </label>
      <label>
        Password
        <input
          name="password"
          autoComplete={signup ? 'new-password' : 'current-password'}
          type="password"
          minLength={signup ? 12 : 1}
          maxLength={72}
          required
        />
      </label>
      {signup && <small>Use at least 12 characters.</small>}
      <button className="btn primary" type="submit" disabled={pending}>
        {pending ? 'Please wait…' : signup ? 'Create account' : 'Sign in'}
      </button>
      <button
        className="subtle"
        type="button"
        disabled={pending}
        onClick={() => {
          setSignup(!signup)
          setMessage('')
        }}
      >
        {signup ? 'Already registered? Sign in' : 'Create an account'}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  )
}
