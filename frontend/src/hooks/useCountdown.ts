import { useEffect, useState } from 'react'

export function useCountdown(initialSeconds: number | null, active: boolean): number | null {
  const [remaining, setRemaining] = useState(initialSeconds)

  useEffect(() => setRemaining(initialSeconds), [initialSeconds])

  useEffect(() => {
    if (!active || remaining === null || remaining <= 0) return
    const timer = window.setInterval(() => {
      setRemaining((current) => current === null ? null : Math.max(0, current - 1))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [active, remaining])

  return remaining
}

export function formatCountdown(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}
