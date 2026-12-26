import { inUnits } from '../../lib/format'
import { usePreferences } from '../../lib/preferences'
import type { BirdView } from '../../types/view'
import { FixedCard } from '../ui/FixedCard'
import styles from './SizeCard.module.css'

type Props = { size: BirdView['size'] }

// LENGTH, WINGSPAN and WEIGHT. The rows are always the same three.
export function SizeCard({ size }: Props) {
  const { units } = usePreferences()
  const rows = [
    { label: 'LENGTH', value: size.length },
    { label: 'WINGSPAN', value: size.wingspan },
    { label: 'WEIGHT', value: size.weight },
  ]
  return (
    <FixedCard label="SIZE" area="size" shade="soft">
      <dl className={styles.rows}>
        {rows.map((row) => (
          <div key={row.label} className={styles.row}>
            <dt className={styles.term}>{row.label}</dt>
            <dd className={styles.value}>
              {row.value ? (
                inUnits(row.value, units)
              ) : (
                <span className={styles.none}>not recorded</span>
              )}
            </dd>
          </div>
        ))}
      </dl>
      {size.estimated && <p className={styles.none}>estimated from a related species</p>}
    </FixedCard>
  )
}
