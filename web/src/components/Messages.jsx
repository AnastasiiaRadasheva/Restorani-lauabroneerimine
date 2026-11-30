import { useEffect, useRef, useState } from 'react'
import { api } from '../api'
import { useI18n } from '../i18n'
import { formatTime } from '../utils'
import { useTableSocket } from '../realtime'
import { markSeen } from '../seenMessages'
import QuickReplies from './QuickReplies'

/**
 * Sõnumid broneeringu kohta. Klient kirjutab restoranile, personal vastab.
 * Uus sõnum ilmub kohe: teise poole sõnumi kohta tuleb WebSocketi kaudu teade (Notification) ja vestlus laetakse uuesti.
 * Varuvariant (kui ühendus on katkenud): uuendus iga 20 sekundi järel.
 */
export default function Messages({ reservationId, staff = false, guestName, onSent }) {
  const { t, locale } = useI18n()
  const [list, setList] = useState(null)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const box = useRef(null)

  const load = () => api(`/api/reservations/${reservationId}/messages`).then(setList).catch((e) => setError(e.message))

  useEffect(() => {
    load()
    const timer = setInterval(load, 20000)
    return () => clearInterval(timer)
  }, [reservationId]) // eslint-disable-line react-hooks/exhaustive-deps

  // Teise poole uus sõnum (või muu teade) – laeme vestluse kohe uuesti
  useTableSocket((msg) => {
    if (msg.type === 'Notification') load()
  })

  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight
    // Klient nägi vestlust – „uus vastus“ kaob, kuni restoran kirjutab uuesti
    if (!staff && list) markSeen(reservationId, list.length)
  }, [list]) // eslint-disable-line react-hooks/exhaustive-deps

  async function send(e) {
    e.preventDefault()
    if (!draft.trim()) return
    setBusy(true)
    try {
      const m = await api(`/api/reservations/${reservationId}/messages`, { method: 'POST', body: { text: draft } })
      setList((l) => [...(l ?? []), m])
      setDraft('')
      setError('')
      onSent?.()
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  // Kliendi vaates on "mina" klient, personali vaates personal
  const mine = (m) => (staff ? m.fromStaff : !m.fromStaff)

  return (
    <div className="messages">
      <p className="eyebrow">{t('messages.title')}</p>
      <div className="msg-list" ref={box}>
        {list?.length === 0 && <p className="italic muted small">{t('messages.empty')}</p>}
        {list?.map((m) => (
          <div key={m.id} className={mine(m) ? 'msg mine' : 'msg'}>
            <span className="who">{mine(m) ? t('messages.you') : m.fromStaff ? 'Argent' : m.authorName} · {formatTime(m.createdAt, locale)}</span>
            <span>{m.text}</span>
          </div>
        ))}
      </div>
      <form className="msg-form" onSubmit={send}>
        {staff && <QuickReplies name={guestName} onPick={setDraft} />}
        <label className="field">
          {t('messages.yours')}
          <textarea rows={2} maxLength={1000} value={draft} onChange={(e) => setDraft(e.target.value)} />
        </label>
        <button className="btn btn-dark" disabled={busy || !draft.trim()}>{t('messages.send')}</button>
      </form>
      {error && <p className="field-error">{error}</p>}
    </div>
  )
}
