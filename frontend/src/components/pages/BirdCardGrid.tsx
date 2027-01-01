import { useNavigate } from 'react-router'
import { useSlides } from '../../hooks/useSlides'
import { ImageViewer } from '../ui/ImageViewer'
import { PillButton } from '../ui/PillButton'
import { BirdCard } from './BirdCard'
import type { BirdCardData } from './BirdCard'
import styles from './BirdCardGrid.module.css'

type Props = {
  birds: BirdCardData[] // empty while loading
  label: string
  paging?: {
    loading: boolean
    page: number // 1 is the first
    pages: number
    pageSize: number
    total: number // birds on all pages
    onPage: (page: number) => void
  }
}

const largest = ({ photo }: BirdCardData) => photo?.largeUrl ?? photo?.url ?? ''

// A responsive grid of BirdCards: at least 220 px wide each, fewer columns on a phone. An
// enlarged picture leads to those of the other birds, in the order of the grid.
export function BirdCardGrid({ birds, label, paging }: Props) {
  const navigate = useNavigate()
  const pictured = birds.filter((bird) => bird.photo)
  const slides = useSlides({ ...paging, items: pictured })
  const { current, index } = slides
  const before = paging ? (paging.page - 1) * paging.pageSize : 0
  const near = [1, -1].flatMap((by) => pictured[(index ?? NaN) + by] ?? [])

  function close() {
    slides.close()
    document.getElementById(`bird-${current?.id}`)?.focus()
  }

  return (
    <>
      {birds.length > 0 && (
        <ul className={styles.grid} aria-label={label}>
          {birds.map((bird) => (
            <li key={bird.id}>
              <BirdCard bird={bird} onEnlarge={() => slides.open(pictured.indexOf(bird))} />
            </li>
          ))}
        </ul>
      )}
      {current?.photo && (
        <ImageViewer
          title={current.name}
          prefix="Photo"
          images={[{ ...current.photo, url: largest(current), alt: current.name }]}
          steps={{
            what: 'bird',
            position:
              index === null
                ? undefined
                : `${before + birds.indexOf(current) + 1} of ${paging?.total ?? birds.length}`,
            previous: slides.previous,
            next: slides.next,
            ahead: near.map(largest),
          }}
          tools={
            <PillButton onClick={() => void navigate(`/birds/${current.id}`)}>
              About this bird
            </PillButton>
          }
          onClose={close}
        />
      )}
    </>
  )
}
