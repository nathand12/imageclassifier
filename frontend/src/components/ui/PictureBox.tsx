import type { ReactNode } from 'react'
import styles from './PictureBox.module.css'

type Props = {
  children?: ReactNode // an <img>, an upload hint, a placeholder...
  dashed?: boolean // dashed border for an empty upload box
  dimmed?: boolean // faded while something is uploading
  fill?: boolean // takes the free height of its card instead of 4:3
  className?: string
}

// The 4:3 box with a 2 px border that holds a picture. A direct <img> child fills it (object-fit: cover).
// Children are stretched to fill the box.
export function PictureBox({
  children,
  dashed = false,
  dimmed = false,
  fill = false,
  className,
}: Props) {
  return (
    <div
      className={`${styles.box} ${dashed ? styles.dashed : ''} ${dimmed ? styles.dimmed : ''} ${fill ? styles.fill : ''} ${className ?? ''}`}
    >
      {children}
    </div>
  )
}
