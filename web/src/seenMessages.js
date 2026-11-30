import { useEffect, useState } from 'react'

/**
 * Kliendi loetud broneeringusõnumid: mitu sõnumit iga broneeringu vestluses klient juba nägi.
 * „Uus vastus“ on näha ainult siis, kui restoran on kirjutanud pärast seda, kui klient vestlust viimati vaatas.
 * Hoitakse brauseris (localStorage) – personali poolel loetakse vastamata sõnumeid edasi kuni vastuseni.
 */
const KEY = 'argent-seen-messages'
const EVENT = 'argent-seen-messages'

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY)) ?? {}
  } catch {
    return {}
  }
}

/** Klient nägi vestlust: salvestame sõnumite arvu. */
export function markSeen(reservationId, count) {
  const all = read()
  if ((all[reservationId] ?? 0) >= count) return
  all[reservationId] = count
  try {
    localStorage.setItem(KEY, JSON.stringify(all))
  } catch {
    /* privaatne aken – märge jääb ainult selle lehe ajaks */
  }
  window.dispatchEvent(new Event(EVENT))
}

/** Mitu sõnumit igas vestluses on loetud (uueneb, kui markSeen kutsutakse). */
export function useSeenMessages() {
  const [seen, setSeen] = useState(read)
  useEffect(() => {
    const update = () => setSeen(read())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return seen
}
