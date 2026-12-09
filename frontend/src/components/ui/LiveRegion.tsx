import styles from './LiveRegion.module.css'

type Props = {
  message: string // set it when something changes: "Spotted: American Robin."
}

// The page's one aria-live="polite" region. Invisible; screen readers read each
// new message. Render ONE per page and change `message`.
export function LiveRegion({ message }: Props) {
  return (
    <div className={styles.region} aria-live="polite">
      {message}
    </div>
  )
}
