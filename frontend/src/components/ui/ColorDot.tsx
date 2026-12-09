import styles from './ColorDot.module.css'

type Props = {
  color: string // any CSS color, e.g. the bird's pop shade
  size?: number // px, default 14
  label?: string // accessible name; leave out when the dot is only decoration
}

export function ColorDot({ color, size = 14, label }: Props) {
  return (
    <span
      className={styles.dot}
      style={{ background: color, width: size, height: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  )
}
