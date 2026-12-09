import type { BirdView } from '../../types/view'
import { Pill } from '../ui/Pill'
import { TintedCard } from '../ui/TintedCard'
import styles from './SizeCard.module.css'

type Props = { size: BirdView['size'] }

// LENGTH, WINGSPAN and WEIGHT, each in a white pill. Rows without a value are left out.
export function SizeCard({ size }: Props) {
  const rows = [
    { label: 'LENGTH', value: size.length },
    { label: 'WINGSPAN', value: size.wingspan },
    { label: 'WEIGHT', value: size.weight },
  ].filter((row): row is { label: string; value: string } => row.value !== null)
  if (rows.length === 0) return null

  return (
    <TintedCard shade="soft" label="SIZE">
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div key={row.label} className={styles.row}>
            <dt className={styles.term}>{row.label}</dt>
            <dd className={styles.value}>
              <Pill>{row.value}</Pill>
            </dd>
          </div>
        ))}
      </dl>
      {size.estimated && <p className={styles.note}>estimated from a related species</p>}
    </TintedCard>
  )
}
