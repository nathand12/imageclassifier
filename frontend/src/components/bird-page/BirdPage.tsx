// Route /birds/:id, tab FIELD NOTES. Takes the colors of the bird.
//
// Props (final: App passes these already, so do not rename or remove them):
//   sightings         for the sighting counter (count, manualCount)
//   onAddSighting     + button; the hook saves it and updates `sightings`
//   onRemoveSighting  - button
//   sightingError     show it (MessagePill) next to the counter
//   onRemember        once per loaded bird: { id, name, pop }
//   onTheme           call with the bird's theme when loaded; null while loading / not found.
//                     The page also sets the four --bird-* variables itself with themeStyle().
import { useEffect } from 'react'
import { useParams } from 'react-router'
import { useBird } from '../../hooks/useBird'
import { themeStyle } from '../../lib/colors'
import type { BirdTheme, RecentBird, Sightings } from '../../types/view'
import { HeaderStrip } from '../ui/HeaderStrip'
import { LiveRegion } from '../ui/LiveRegion'
import { PageMessage } from '../ui/PageMessage'
import { PlaceholderBlocks } from '../ui/PlaceholderBlocks'
import styles from './BirdPage.module.css'
import { AboutCard } from './AboutCard'
import { BirdStickerCard } from './BirdStickerCard'
import { DietCard } from './DietCard'
import { FieldMarksCard } from './FieldMarksCard'
import { HabitatCard } from './HabitatCard'
import { LifeCard } from './LifeCard'
import { MapCard } from './MapCard'
import { RangeCard } from './RangeCard'
import { SizeCard } from './SizeCard'
import { SourcesFooter } from './SourcesFooter'
import { StatusCard } from './StatusCard'
import { YourPhotosCard } from './YourPhotosCard'
export type Props = {
  sightings: Sightings // the user's sightings, keyed by bird id
  onAddSighting: (birdId: string) => void // + button and "I SPOTTED IT."
  onRemoveSighting: (birdId: string) => void // - button (disabled when manualCount is 0)
  sightingError: string | null // a short message when saving a sighting failed
  onRemember: (bird: RecentBird) => void // call once when a bird has loaded: adds it to the recent birds
  onTheme: (theme: BirdTheme | null) => void // give the cover and the open side tab the bird's colors
}

// /birds/:id. Loads the bird, then shows its cards, each at the same place for every bird.
export function BirdPage({
  sightings,
  onAddSighting,
  onRemoveSighting,
  sightingError,
  onRemember,
  onTheme,
}: Props) {
  const { id = '' } = useParams()
  const result = useBird(id)
  const bird = result.status === 'ready' ? result.bird : null

  // Tell the frame the bird's colors, and remember the bird, once it has loaded.
  // Until then (and when it is not found) the frame stays neutral.
  useEffect(() => {
    if (!bird) {
      onTheme(null)
      return
    }
    onTheme(bird.theme)
    onRemember({ id: bird.id, name: bird.commonName, pop: bird.theme.pop })
  }, [bird, onTheme, onRemember])

  if (!bird) {
    return (
      <>
        <HeaderStrip title="Field notes" />
        {result.status === 'loading' && (
          <>
            <LiveRegion message="Loading the bird." />
            <PlaceholderBlocks variant="cards" />
          </>
        )}
        {result.status === 'notFound' && (
          <PageMessage
            title="We couldn't find that bird."
            link={{ to: '/', label: 'Back to Browse' }}
          />
        )}
        {result.status === 'error' && (
          <PageMessage
            title="This page didn't load."
            action={{ label: 'Try again', onClick: result.retry }}
          />
        )}
      </>
    )
  }

  return (
    <div className={`bird-theme ${styles.page}`} style={themeStyle(bird.theme)}>
      <HeaderStrip title={`Field notes · ${bird.commonName}`} documentTitle={bird.commonName} />
      <div className={styles.cards}>
        <BirdStickerCard
          bird={bird}
          sightings={sightings}
          onAdd={onAddSighting}
          onRemove={onRemoveSighting}
          error={sightingError}
        />
        <FieldMarksCard fieldMarks={bird.fieldMarks} plumage={bird.plumage} />
        <MapCard map={bird.range.map} commonName={bird.commonName} />
        <HabitatCard key={bird.id} habitats={bird.habitats} />
        <SizeCard size={bird.size} />
        <AboutCard summary={bird.summary} />
        <RangeCard range={bird.range} />
        <DietCard diet={bird.diet} />
        <LifeCard life={bird.life} />
        <StatusCard status={bird.status} />
        <YourPhotosCard speciesId={bird.id} />
      </div>
      <SourcesFooter taxonomyLine={bird.taxonomyLine} sources={bird.sources} />
    </div>
  )
}
