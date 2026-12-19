import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { formatCountdown, useCountdown } from '../src/hooks/useCountdown'

function Probe() {
  const remaining = useCountdown(2, true)
  return <span>{remaining === null ? '' : formatCountdown(remaining)}</span>
}

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('countdown', () => {
  it('ticks against real seconds and stops at zero', () => {
    vi.useFakeTimers()
    render(<Probe />)
    expect(screen.getByText('00:02')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('00:01')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1000))
    expect(screen.getByText('00:00')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(5000))
    expect(screen.getByText('00:00')).toBeInTheDocument()
  })
})
