import { PillButton } from './PillButton'
import styles from './Pager.module.css'

type Props = {
  page: number // 1 is the first
  pages: number
  onPage: (page: number) => void
}

// "Previous", "Page 2 of 18", "Next". Nothing when there is only one page.
export function Pager({ page, pages, onPage }: Props) {
  if (pages <= 1) return null
  return (
    <nav className={styles.pager} aria-label="Pages">
      <PillButton onClick={() => onPage(1)} disabled={page <= 1}>
        First
      </PillButton>
      <PillButton onClick={() => onPage(page - 1)} disabled={page <= 1}>
        Previous
      </PillButton>
      <span className={styles.text}>
        Page {page} of {pages}
      </span>
      <PillButton onClick={() => onPage(page + 1)} disabled={page >= pages}>
        Next
      </PillButton>
      <PillButton onClick={() => onPage(pages)} disabled={page >= pages}>
        Last
      </PillButton>
    </nav>
  )
}
