// /settings (tab SETTINGS). Every change is saved right away, in this browser.
import type { ReactNode } from 'react'
import { PROVINCES, REGIONS, STATES, type PlaceOption } from '../../lib/places'
import {
  BIRD_SORTS,
  DEFAULTS,
  PAGE_SIZES,
  RECENT_LIMITS,
  TEXT_SIZES,
  setPreferences,
  usePreferences,
  type BirdSort,
  type IdentifySpeed,
  type Units,
} from '../../lib/preferences'
import type { User } from '../../types/api'
import { LogOutRow } from '../dashboard/LogOutRow'
import { HeaderStrip } from '../ui/HeaderStrip'
import { PillButton } from '../ui/PillButton'
import { Select, type Option } from '../ui/Select'
import styles from './Settings.module.css'

type Props = {
  user: User
  recentCount: number // birds in the side tabs now
  onClearRecent: () => void
  unfinishedUploads: number // photos that logging out would drop
  onLogout: () => Promise<void>
}

const UNITS: { value: Units; label: string }[] = [
  { value: 'both', label: 'Both: 10 in (25 cm)' },
  { value: 'us', label: 'Inches and pounds' },
  { value: 'metric', label: 'Centimeters and grams' },
]

const SPEEDS: { value: IdentifySpeed; label: string }[] = [
  { value: 'auto', label: 'Automatic: as fast as this computer can' },
  { value: 'balanced', label: 'Balanced: about half of that' },
  { value: 'light', label: 'Light: one photo at a time' },
]

const places = (list: PlaceOption[]): Option[] =>
  list.map(({ value, name }) => ({ value, label: name }))

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={styles.card}>
      <h2 className={styles.heading}>{title}</h2>
      {children}
    </section>
  )
}

function Switch(props: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className={styles.switch}>
      <input
        type="checkbox"
        checked={props.on}
        onChange={(event) => props.onChange(event.target.checked)}
      />
      {props.label}
    </label>
  )
}

export function Settings({ user, recentCount, onClearRecent, unfinishedUploads, onLogout }: Props) {
  const p = usePreferences()
  return (
    <>
      <HeaderStrip title="Settings" />
      <div className={styles.grid}>
        <Card title="Browse">
          <Select
            label="Birds per page"
            value={String(p.pageSize)}
            options={PAGE_SIZES.map((n) => ({ value: String(n), label: `${n} birds` }))}
            onChange={(value) => setPreferences({ pageSize: Number(value) })}
          />
          <Select
            label="Order to start with"
            value={p.sort}
            options={[...BIRD_SORTS]}
            onChange={(value) => setPreferences({ sort: value as BirdSort })}
          />
        </Card>
        <Card title="Your area">
          <Select
            label="Where you look for birds"
            value={p.home}
            options={[
              { value: '', label: 'Not chosen' },
              { group: 'US states', options: places(STATES) },
              { group: 'Canada', options: places(PROVINCES) },
              { group: 'Regions', options: places(REGIONS) },
            ]}
            onChange={(home) => setPreferences({ home })}
          />
          <p className={styles.text}>
            The bird of the day comes from here, and Browse offers it as “My area”. On a photo
            without a place, Review asks about the birds of this area first.
          </p>
        </Card>
        <Card title="Reading">
          <Select
            label="Text size"
            value={String(p.textSize)}
            options={TEXT_SIZES.map((n) => ({
              value: String(n),
              label: n === 100 ? 'Normal' : `${n - 100}% larger`,
            }))}
            onChange={(value) => setPreferences({ textSize: Number(value) })}
          />
          <Select
            label="Sizes and weights"
            value={p.units}
            options={UNITS}
            onChange={(value) => setPreferences({ units: value as Units })}
          />
        </Card>
        <Card title="Look">
          <Switch
            label="Pages take the colors of their bird"
            on={p.birdColors}
            onChange={(birdColors) => setPreferences({ birdColors })}
          />
          <Switch
            label="Fades and slides"
            on={p.motion}
            onChange={(motion) => setPreferences({ motion })}
          />
        </Card>
        <Card title="Side panel and recent birds">
          <Select
            label="Recent birds to keep"
            value={String(p.recentLimit)}
            options={RECENT_LIMITS.map((n) => ({
              value: String(n),
              label: n === 0 ? 'None' : `The last ${n}`,
            }))}
            onChange={(value) => setPreferences({ recentLimit: Number(value) })}
          />
          <div className={styles.row}>
            <PillButton onClick={onClearRecent} disabled={recentCount === 0}>
              Clear recent birds
            </PillButton>
            <PillButton
              onClick={() => setPreferences({ sidebarWidth: DEFAULTS.sidebarWidth })}
              disabled={p.sidebarWidth === DEFAULTS.sidebarWidth}
            >
              Reset the panel width
            </PillButton>
          </div>
          <p className={styles.text}>
            Drag the dashed line beside the panel to resize it. Double-click the line to hide it.
          </p>
        </Card>
        <Card title="Identifying photos">
          <Select
            label="Speed for folders"
            value={p.identifySpeed}
            options={SPEEDS}
            onChange={(value) => setPreferences({ identifySpeed: value as IdentifySpeed })}
          />
          <p className={styles.text}>
            Automatic looks at the processor and the free memory, and leaves some for your other
            programs. Choose Light while you play a game.
          </p>
        </Card>
        <Card title="Account">
          <p className={styles.text}>
            Signed in as <b>{user.username}</b>
            <br />
            {user.email}
          </p>
          <div className={styles.row}>
            <LogOutRow unfinishedUploads={unfinishedUploads} onLogout={onLogout} />
          </div>
        </Card>
      </div>
    </>
  )
}
