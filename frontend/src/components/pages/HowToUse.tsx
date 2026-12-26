// /about. Four numbered sticker cards, neutral colors.
import { HandwrittenText } from '../ui/HandwrittenText'
import { HeaderStrip } from '../ui/HeaderStrip'
import { StickerCard } from '../ui/StickerCard'
import styles from './HowToUse.module.css'

export type Props = Record<string, never>

// Each card has its own fixed tilt.
const STEPS = [
  { text: 'Upload a photo. Every bird in it gets a box and a name.', tilt: -1.5 },
  {
    text: 'Sure names join your sightings by themselves. Confirm the unsure ones, or pick another name.',
    tilt: 1,
  },
  {
    text: "Each bird page takes on that bird's own colors. The habitat photo shows where to look.",
    tilt: -1,
  },
  { text: "No camera? Press + on a bird's page every time you see one.", tilt: 0.8 },
]

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function HowToUse(_props: Props) {
  return (
    <>
      <HeaderStrip title="How to use" />
      <ol className={styles.steps}>
        {STEPS.map((step, index) => (
          <li key={step.text}>
            <StickerCard tilt={step.tilt} frame="cool">
              <span className={styles.number} aria-hidden="true">
                {index + 1}
              </span>
              <HandwrittenText as="p" size="lg">
                {step.text}
              </HandwrittenText>
            </StickerCard>
          </li>
        ))}
      </ol>
    </>
  )
}
