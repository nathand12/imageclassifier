// /about. Numbered sticker cards, neutral colors.
import { HandwrittenText } from '../ui/HandwrittenText'
import { HeaderStrip } from '../ui/HeaderStrip'
import { StickerCard } from '../ui/StickerCard'
import styles from './HowToUse.module.css'

export type Props = Record<string, never>

const STEPS = [
  { text: 'Upload a photo. Every bird in it gets a box and a name.' },
  {
    text: 'Sure names join your sightings by themselves. Go through the unsure ones on the Review page: yes (→), no (←) or not sure (↓). Up (↑) takes back the last answer. Your answers have tabs there, where you can change them later; what is too blurry (B) or not a bird (N) is under Discarded. Your photos are never deleted by an answer.',
  },
  {
    text: "Each bird page takes on that bird's own colors. The habitat photo shows where to look.",
  },
  {
    text: 'Photos taken seconds apart are one group, and each bird on them counts once. To group others, select them in My photos and press Group.',
  },
  {
    text: 'The Spotted page is your checklist: every family of birds, what you have spotted and what is left.',
  },
  { text: "No camera? Press + on a bird's page every time you see one." },
]

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function HowToUse(_props: Props) {
  return (
    <>
      <HeaderStrip title="How to use" />
      <ol className={styles.steps}>
        {STEPS.map((step, index) => (
          <li key={step.text}>
            <StickerCard frame="cool">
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
