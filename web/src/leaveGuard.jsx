import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { useI18n } from './i18n'

/**
 * Hoiatus, kui lehelt lahkutakse saatmata tekstiga või külalise vestlusega.
 * Saidi linkidel (menüü, logo jne) ja brauseri nupul „Tagasi“ avaneb saidi stiilis aken „Lahkuda lehelt?“;
 * brauseri sulgemisel/uuendamisel näitab brauser oma hoiatust (beforeunload – selle teksti brauser muuta ei luba).
 * Tagastab akna, mille leht ise kuvab: const leaveDialog = useLeaveWarning(...); … {leaveDialog}
 */
const BACK = '__back__'

export function useLeaveWarning(active, message) {
  const { t } = useI18n()
  const navigate = useNavigate()
  const [target, setTarget] = useState(null)
  const guardPushed = useRef(false)
  const leaving = useRef(false)

  useEffect(() => {
    if (!active) return undefined

    const onUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    const onClick = (e) => {
      const a = e.target.closest?.('a[href]')
      if (!a || a.target === '_blank' || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey) return
      const url = new URL(a.href, window.location.href)
      if (url.origin !== window.location.origin || url.pathname === window.location.pathname) return
      e.preventDefault()
      e.stopPropagation()
      setTarget(url.pathname + url.search + url.hash)
    }

    // Brauseri nupp „Tagasi“ (ka telefoni tagasi-žest): lisame ajalukku sama lehe koopia.
    // Tagasi vajutades jõuab brauser sellele samale lehele ja meie näitame hoiatust.
    if (!guardPushed.current) {
      window.history.pushState(window.history.state, '', window.location.href)
      guardPushed.current = true
    }
    const onPopState = () => {
      if (leaving.current) return
      window.history.pushState(window.history.state, '', window.location.href)
      setTarget(BACK)
    }

    window.addEventListener('beforeunload', onUnload)
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onPopState)
    return () => {
      window.removeEventListener('beforeunload', onUnload)
      document.removeEventListener('click', onClick, true)
      window.removeEventListener('popstate', onPopState)
    }
  }, [active])

  function leave() {
    const to = target
    setTarget(null)
    leaving.current = true
    // Tagasi: jätame vahele meie lisatud koopia ja lehe enda
    if (to === BACK) window.history.go(-2)
    else navigate(to)
  }

  // Escape = jään lehele
  useEffect(() => {
    if (!target) return undefined
    const onKey = (e) => e.key === 'Escape' && setTarget(null)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [target])

  if (!target) return null
  return createPortal(
    <div className="dialog-backdrop" role="alertdialog" aria-modal="true" aria-label={t('leave.title')}
      onClick={(e) => e.target === e.currentTarget && setTarget(null)}>
      <div className="dialog">
        <p className="dialog-title">{t('leave.title')}</p>
        <p className="warning">{message}</p>
        <div className="actions">
          <button className="btn btn-dark" autoFocus onClick={() => setTarget(null)}>{t('leave.stay')}</button>
          <button className="btn" onClick={leave}>{t('leave.go')}</button>
        </div>
      </div>
    </div>,
    document.body,
  )
}
