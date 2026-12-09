import { Link } from 'react-router'
import { HandwrittenText } from '../ui/HandwrittenText'
import paper from './PaperCard.module.css'
import styles from './FieldGuideLinkCard.module.css'

type Props = {
  speciesId: string
  name: string
  seen: number // the user's sightings of this bird; 0 hides the line
}

// A link to the selected bird's field guide page, with "seen 3×" when there are sightings.
export function FieldGuideLinkCard({ speciesId, name, seen }: Props) {
  return (
    <section className={paper.card}>
      <Link to={`/birds/${speciesId}`} className={styles.link}>
        Open {name} in the field guide
      </Link>
      {seen > 0 && <HandwrittenText>seen {seen}×</HandwrittenText>}
    </section>
  )
}
