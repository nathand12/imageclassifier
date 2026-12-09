import type { ReactNode } from 'react'
import styles from './HandwrittenText.module.css'

type Props = {
  children: ReactNode
  as?: 'span' | 'p' | 'div'
  size?: 'sm' | 'md' | 'lg' // 18, 20, 22 px
  italic?: boolean // scientific names
}

// Text in the handwriting font: values, notes, lists.
export function HandwrittenText({
  children,
  as: Tag = 'span',
  size = 'md',
  italic = false,
}: Props) {
  return (
    <Tag className={`${styles.text} ${styles[size]} ${italic ? styles.italic : ''}`}>
      {children}
    </Tag>
  )
}
