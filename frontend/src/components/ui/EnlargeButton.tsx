import styles from './EnlargeButton.module.css'

type Props = {
  onClick: () => void
  what?: string // which picture, where a page has several: "the map"
  corner?: boolean // only the button in the corner; without it the whole picture can be clicked
}

// Lies over a picture (a positioned parent) and opens it in the whole window.
export function EnlargeButton({ onClick, what, corner = false }: Props) {
  return (
    <button
      type="button"
      className={corner ? styles.corner : styles.cover}
      onClick={onClick}
      aria-label={what ? `Enlarge ${what}` : 'Enlarge'}
      title="Enlarge"
    >
      <span className={styles.icon} aria-hidden="true">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor">
          <path d="M9.5 2H14v4.5M14 2 9.5 6.5M6.5 14H2V9.5M2 14l4.5-4.5" strokeWidth="1.8" />
        </svg>
      </span>
    </button>
  )
}
