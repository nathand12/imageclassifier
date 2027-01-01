import styles from './Key.module.css'

const ARROWS: Record<string, number> = { '↑': 0, '→': 90, '↓': 180, '←': 270 } // degrees

type Props = {
  name: string // "N", or an arrow
  large?: boolean
}

// A key of the keyboard, for a button that has a shortcut. It goes down with its button.
export function Key({ name, large = false }: Props) {
  const turn = ARROWS[name]
  return (
    <kbd className={`${styles.key} ${large ? styles.large : ''}`}>
      {turn === undefined ? (
        name
      ) : (
        <>
          <span className="visually-hidden">{name}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" style={{ rotate: `${turn}deg` }}>
            <path d="M12 21V4M4.5 11.5 12 4l7.5 7.5" />
          </svg>
        </>
      )}
    </kbd>
  )
}
