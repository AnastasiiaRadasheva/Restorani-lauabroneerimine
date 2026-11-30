import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { api } from '../api'
import CancelDialog from '../components/CancelDialog'
import { ChevronDown } from '../components/Icons'
import { useI18n } from '../i18n'
import { formatDate, formatTime, money, ZONE_KEY } from '../utils'
import PreOrderEditor from '../components/PreOrderEditor'
import EventVisits from '../components/EventVisits'
import { useSeenMessages } from '../seenMessages'
import { useTableSocket } from '../realtime'

/** Teie külastused: tulevased (avatavad kaardid) ja varasemad. */
export default function MyReservations({ renderExtra }) {
  const { t, locale } = useI18n()
  const location = useLocation()
  const [list, setList] = useState(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState(null)
  // Maksmata broneeringu hoiatus avaneb lehe avamisel üks kord
  const [unpaidSeen, setUnpaidSeen] = useState(false)
  const navigate = useNavigate()

  function load() {
    return api('/api/reservations/my')
      .then((l) => {
        setList(l)
        return l
      })
      .catch((e) => setError(e.message))
  }

  // Restoran kirjutas (teade WebSocketi kaudu) – kaartidel ilmub kohe „uus vastus“
  useTableSocket((msg) => {
    if (msg.type === 'Notification') load()
  })

  useEffect(() => {
    load().then((l) => {
      const first = l?.filter(isUpcoming).sort(byStart)[0]
      if (first) setOpen(first.id)
    })
  }, [])

  if (!list) return <div className="container loading">{error || t('common.loading')}</div>

  const upcoming = list.filter(isUpcoming).sort(byStart)
  const past = list.filter((r) => !isUpcoming(r)).sort((a, b) => byStart(b, a))
  // Maksmata (PendingPayment) broneering ei kehti enne makset – kliendile hüpikaken
  const unpaid = upcoming.filter((r) => r.status === 'PendingPayment' && r.paymentToken)
  const firstUnpaid = unpaid[0]

  return (
    <div className="visits">
      <div className="container">
        <div className="visits-head">
          <span className="diamond" aria-hidden="true" />
          <h1>{t('visits.title')}</h1>
          <p>{t('visits.lead')}</p>
        </div>

        {error && <p className="alert alert-error">{error}</p>}

        {firstUnpaid && !unpaidSeen && createPortal(
          <div className="dialog-backdrop" role="alertdialog" aria-modal="true" aria-label={t('unpaid.title')}>
            <div className="dialog">
              <p className="eyebrow">{t('status.PendingPayment')}</p>
              <p className="dialog-title">{t('unpaid.title')}</p>
              <p className="warning">
                {t('unpaid.text', { when: `${formatDate(new Date(firstUnpaid.startTime), locale)} ${formatTime(firstUnpaid.startTime, locale)}`, place: firstUnpaid.restaurantName })}
                {unpaid.length > 1 && ` ${t('unpaid.more', { n: unpaid.length - 1 })}`}
              </p>
              <div className="actions">
                <button className="btn btn-dark" autoFocus onClick={() => navigate(`/maksa/${firstUnpaid.paymentToken}`)}>
                  {firstUnpaid.total > 0 ? t('pay.payBtn', { sum: money(firstUnpaid.total) }) : t('pay.confirmBtn')}
                </button>
                <button className="btn" onClick={() => setUnpaidSeen(true)}>{t('unpaid.later')}</button>
              </div>
            </div>
          </div>,
          document.body,
        )}

        {/* Gastronoomilised õhtud (makstud või makset ootavad) */}
        <EventVisits justJoined={location.state?.eventJoined} />

        <p className="eyebrow">{t('visits.upcoming')}</p>
        {upcoming.length === 0 && (
          <div className="paper empty">
            <p className="italic">{t('visits.none')}</p>
            <Link to="/broneeri" className="btn btn-dark btn-pill">{t('home.book')}</Link>
          </div>
        )}
        <div className="visit-list">
          {upcoming.map((r) => (
            <VisitCard
              key={r.id}
              r={r}
              open={open === r.id}
              onToggle={() => setOpen(open === r.id ? null : r.id)}
              onChanged={load}
              setError={setError}
              renderExtra={renderExtra}
            />
          ))}
        </div>

        {past.length > 0 && (
          <>
            <p className="eyebrow past-title">{t('visits.past')}</p>
            <div className="past-list">
              {past.map((r) => (
                <div key={r.id} className="past">
                  <div>
                    <span className="when">{formatDate(r.startTime, locale)}, {formatTime(r.startTime, locale)}</span>
                    <span className="muted small">
                      {r.restaurantName} · {t('booking.table', { n: r.tableNumber })} · {t('booking.guestsN', { n: r.guests })} · {t(`status.${r.status}`)}
                    </span>
                    {r.status === 'Cancelled' && r.refundAmount > 0 && <span className="small refund">{t('cancel.refundNote', { sum: money(r.refundAmount) })}</span>}
                    {r.status === 'Cancelled' && r.isPaid && r.refundAmount === 0 && <span className="small refund no">{t('cancel.noRefundNote')}</span>}
                  </div>
                  <Link to={`/broneeri?repeat=${r.id}`} className="link-caps">
                    {t('visits.repeat')}
                  </Link>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// Tulevased: kinnitatud ja makset ootavad (maksmata broneeringul on nupp „Maksa“ ja hoiatus)
const isUpcoming = (r) => (r.status === 'Active' || r.status === 'PendingPayment') && new Date(r.endTime) >= new Date()
const byStart = (a, b) => new Date(a.startTime) - new Date(b.startTime)

function VisitCard({ r, open, onToggle, onChanged, setError, renderExtra }) {
  const { t, locale } = useI18n()
  const navigate = useNavigate()
  const hours = (new Date(r.startTime) - new Date()) / 3600000
  const badge = hours < 24 ? t('visits.today') : t('visits.inDays', { n: Math.round(hours / 24) })
  const zone = t(ZONE_KEY[r.tableLocation])

  const [cancelOpen, setCancelOpen] = useState(false)
  // „Uus vastus“ ainult siis, kui restorani sõnumit pole veel loetud
  const seen = useSeenMessages()
  const newReply = r.lastMessageFromStaff && r.messageCount > (seen[r.id] ?? 0)

  return (
    <article className={`visit${open ? ' open' : ''}${r.occasion !== 'None' ? ' important' : ''}`}>
      <button type="button" className="visit-head" onClick={onToggle} aria-expanded={open}>
        <span className="when">
          <span className="eyebrow">
            {badge} · {t(`status.${r.status}`)}
            {newReply && <span className="new-reply"> · {t('visits.newReply')}</span>}
          </span>
          <span className="big">{formatDate(r.startTime, locale)}, {formatTime(r.startTime, locale)}</span>
        </span>
        <span className="where">
          <span>{r.restaurantName}</span>
          <span className="sub">{t('booking.table', { n: r.tableNumber })}, {zone.toLowerCase()} · {t('booking.guestsN', { n: r.guests })}</span>
        </span>
        <span className="toggle">
          {open ? t('visits.collapse') : t('visits.open')}
          <ChevronDown />
        </span>
      </button>

      {open && (
        <div className="visit-body">
          <div className="visit-info">
            <p className="card-title">{t('visits.yours')}</p>
            <dl className="receipt-dl">
              <dt>{t('visits.onName')}</dt>
              <dd>{r.customerName}</dd>
              <dt>{t('details.where')}</dt>
              <dd>{r.restaurantAddress}</dd>
              <dt>{t('gastro.preorder')}</dt>
              <dd>
                {r.preOrder.length ? r.preOrder.map((p) => <div key={p.menuItemId}>{p.quantity} × {p.name}</div>) : '—'}
                {r.status === 'Active' && <PreOrderEditor r={r} onChanged={onChanged} />}
              </dd>
              {r.specialRequest && (
                <>
                  <dt>{t('details.wish')}</dt>
                  <dd className="italic">{r.specialRequest}</dd>
                </>
              )}
              {r.occasion !== 'None' && (
                <>
                  <dt>{t('evening.occasion')}</dt>
                  <dd>{t(`occasion.${r.occasion}`)}</dd>
                </>
              )}
              {r.extras.length > 0 && (
                <>
                  <dt>{t('evening.extras')}</dt>
                  <dd>{r.extras.map((x) => <div key={x.code}>{t(`extra.${x.code}`)}</div>)}</dd>
                </>
              )}
              <dt>{t('details4.total')}</dt>
              <dd className="sum">
                {money(r.total)}
                {r.paidAmount > 0 && <span className="small d-block">{t('visits.paidPart', { sum: money(r.paidAmount) })}</span>}
                {r.onSiteAmount > 0 && <span className="small d-block ox">{t('visits.onSitePart', { sum: money(r.onSiteAmount) })}</span>}
              </dd>
            </dl>
            {r.status === 'PendingPayment' && <p className="lock-note">{t('pay.note')}</p>}
            {r.status === 'Active' && !r.canModify && <p className="lock-note">{t('visits.locked')}</p>}
            <div className="actions">
              {r.status === 'PendingPayment' && r.paymentToken && (
                <button className="btn btn-dark" onClick={() => navigate(`/maksa/${r.paymentToken}`)}>{r.total > 0 ? t('pay.payBtn', { sum: money(r.total) }) : t('pay.confirmBtn')}</button>
              )}
              <button className={r.status === 'PendingPayment' ? 'btn' : 'btn btn-dark'} disabled={!r.canModify} onClick={() => navigate(`/broneering/${r.id}?muuda=1`)}>
                {t('details.change')}
              </button>
              <button className="btn btn-ox-line" onClick={() => setCancelOpen(true)}>{t('details.cancel')}</button>
            </div>
          </div>
          {renderExtra && renderExtra(r, onChanged)}
          {cancelOpen && (
            <CancelDialog
              r={r}
              onClose={() => setCancelOpen(false)}
              onCancelled={() => {
                setCancelOpen(false)
                onChanged()
              }}
            />
          )}
        </div>
      )}
    </article>
  )
}
