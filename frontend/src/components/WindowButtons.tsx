import { useEffect, useState, type ReactNode } from 'react'
import { getDesktopWindow } from '../lib/desktop'
import styles from './WindowButtons.module.css'

type Props = {
  onPaper?: boolean // in the bar of the photo viewer, which has more empty parts
}

// Minimize, maximize and close, for the desktop window, which has no title bar of its own. The
// space before them is always free, to move the window by.
// A browser has its own buttons, so there is nothing here.
export function WindowButtons({ onPaper = false }: Props) {
  const desktop = getDesktopWindow()
  const [filled, setFilled] = useState(false)

  useEffect(() => {
    if (!desktop) return
    void desktop.isFilled().then(setFilled)
    return desktop.onFilled(setFilled)
  }, [desktop])

  if (!desktop) return null
  return (
    <div
      role="group"
      aria-label="Window"
      className={`${styles.buttons} ${onPaper ? styles.onPaper : ''}`}
    >
      <WindowButton label="Minimize" onClick={desktop.minimize}>
        <path d="M3 8h10" />
      </WindowButton>
      <WindowButton label={filled ? 'Restore' : 'Maximize'} onClick={desktop.toggleMaximize}>
        {filled ? (
          <>
            <rect x="2.5" y="5.5" width="8" height="8" rx="2" />
            <path d="M6 2.5h5.5a2 2 0 0 1 2 2V10" />
          </>
        ) : (
          <rect x="3" y="3" width="10" height="10" rx="2" />
        )}
      </WindowButton>
      <WindowButton label="Close window" onClick={desktop.close} close>
        <path d="m3.5 3.5 9 9m0-9-9 9" />
      </WindowButton>
    </div>
  )
}

type ButtonProps = {
  label: string
  onClick: () => Promise<void>
  close?: boolean
  children: ReactNode // the icon's lines
}

function WindowButton({ label, onClick, close = false, children }: ButtonProps) {
  return (
    <button
      type="button"
      className={`${styles.button} ${close ? styles.close : ''}`}
      aria-label={label}
      title={label}
      onClick={() => void onClick()}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {children}
      </svg>
    </button>
  )
}
