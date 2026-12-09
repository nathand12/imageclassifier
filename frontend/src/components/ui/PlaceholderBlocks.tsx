import styles from './PlaceholderBlocks.module.css'

type Props = {
  variant?: 'cards' | 'grid' | 'lines' // card-shaped blocks, small tiles, or text lines
  count?: number
}

// Gray loading shapes. Hidden from screen readers; the page announces loading in its live region.
export function PlaceholderBlocks({ variant = 'cards', count }: Props) {
  const n = count ?? (variant === 'grid' ? 8 : variant === 'lines' ? 3 : 4)
  return (
    <div
      className={`${styles.wrap} ${styles[variant]}`}
      aria-hidden="true"
      data-testid="placeholder-blocks"
    >
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={styles.block} />
      ))}
    </div>
  )
}
