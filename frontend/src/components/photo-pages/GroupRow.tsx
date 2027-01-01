import { useEffect, useState } from 'react'
import { groupPhotos, listPhotosAround, refuseGroup, ungroupPhotos } from '../../api/photos'
import type { PhotoGroupsResult } from '../../hooks/usePhotoGroups'
import { formatDate } from '../../lib/format'
import { birdsOn, differentNames, groupTitle } from '../../lib/groupNames'
import type { PhotoGroup, PhotoSummary } from '../../types/api'
import { PillButton } from '../ui/PillButton'
import { BirdPicker } from './BirdPicker'
import styles from './GroupRow.module.css'
import { GroupTile } from './GroupTile'

type Props = {
  group: PhotoGroup
  busy: boolean
  change: PhotoGroupsResult['change']
  onEnlarge: (photo: PhotoSummary) => void
}

const photosText = (count: number) => (count === 1 ? '1 photo' : `${count} photos`)

// A group, or a suggestion for one. In a suggestion every photo is picked from the start: one click
// accepts it. In a group a picked photo is one to take out.
export function GroupRow({ group, busy, change, onEnlarge }: Props) {
  const { photos, suggestion } = group
  const ids = photos.map((photo) => photo.id)
  const [picked, setPicked] = useState(suggestion ? ids : [])
  const [asking, setAsking] = useState<'bird' | 'more' | null>(null)
  const title = groupTitle(birdsOn(photos))
  const names = differentNames(photos)
  const oneBirdEach = photos.every((photo) => photo.birds.length <= 1)

  function toggle(id: number) {
    setAsking(null)
    setPicked((old) => (old.includes(id) ? old.filter((each) => each !== id) : [...old, id]))
  }
  const count = photosText(picked.length)
  const accept = () => change(`${count} grouped.`, [() => groupPhotos(picked, null, true)])
  const rename = (species: string, name: string) =>
    change(`The group is ${name} now.`, [() => groupPhotos(ids, species, true)])

  return (
    <section
      className={styles.row}
      aria-label={`${suggestion ? 'Suggestion' : 'Group'}: ${title}, ${photosText(ids.length)}`}
    >
      <div className={styles.head}>
        <h3 className={styles.title}>
          {title}
          <span className={styles.meta}>
            {photosText(ids.length)} · {formatDate(photos[0].taken_at ?? photos[0].uploaded_at)}
            {!suggestion && (group.by_hand ? ' · grouped by you' : ' · grouped by the app')}
          </span>
        </h3>
        <div className={styles.actions}>
          {suggestion ? (
            <>
              <PillButton disabled={busy || picked.length < 2} onClick={() => void accept()}>
                {picked.length === ids.length ? 'Group these' : `Group these ${picked.length}`}
              </PillButton>
              <PillButton
                disabled={busy}
                onClick={() =>
                  void change('They stay apart, and are not suggested again.', [
                    () => refuseGroup(ids),
                  ])
                }
              >
                Keep apart
              </PillButton>
            </>
          ) : picked.length > 0 ? (
            <>
              <PillButton
                disabled={busy}
                onClick={() =>
                  void change(`${count} taken out of the group.`, [() => ungroupPhotos(picked)])
                }
              >
                Take out {picked.length}
              </PillButton>
              {picked.length > 1 && picked.length < ids.length && (
                <PillButton
                  disabled={busy}
                  onClick={() =>
                    void change(`${count} are a group of their own.`, [
                      () => groupPhotos(picked, null, true),
                    ])
                  }
                >
                  Make these a separate group
                </PillButton>
              )}
              <PillButton disabled={busy} onClick={() => setPicked([])}>
                Clear
              </PillButton>
            </>
          ) : (
            <>
              <PillButton
                selected={asking === 'more'}
                disabled={busy}
                onClick={() => setAsking(asking === 'more' ? null : 'more')}
              >
                Add photos
              </PillButton>
              {oneBirdEach && (
                <PillButton
                  selected={asking === 'bird'}
                  disabled={busy}
                  onClick={() => setAsking(asking === 'bird' ? null : 'bird')}
                >
                  Change the bird
                </PillButton>
              )}
              <PillButton
                disabled={busy}
                onClick={() =>
                  void change('Each photo counts on its own again.', [() => ungroupPhotos(ids)])
                }
              >
                Ungroup
              </PillButton>
            </>
          )}
        </div>
      </div>

      {asking === 'bird' && (
        <>
          {names.length > 0 && (
            <div className={styles.actions}>
              {names.map(({ id, name }) => (
                <PillButton key={id} disabled={busy} onClick={() => void rename(id, name)}>
                  {name}
                </PillButton>
              ))}
            </div>
          )}
          <BirdPicker disabled={busy} onPick={(id, name) => void rename(id, name)} />
        </>
      )}

      <ul className={styles.tiles}>
        {photos.map((photo) => (
          <GroupTile
            key={photo.id}
            photo={photo}
            picked={picked.includes(photo.id)}
            disabled={busy}
            label="Select"
            onPick={() => toggle(photo.id)}
            onEnlarge={() => onEnlarge(photo)}
          />
        ))}
      </ul>

      {asking === 'more' && (
        <Around
          group={group.id}
          busy={busy}
          onAdd={(photo) =>
            void change('1 photo added to the group.', [
              () => groupPhotos([...ids, photo.id], null, true),
            ])
          }
        />
      )}
    </section>
  )
}

type AroundProps = { group: number; busy: boolean; onAdd: (photo: PhotoSummary) => void }

// The photos taken just before and after the group. A click adds one.
function Around({ group, busy, onAdd }: AroundProps) {
  const [photos, setPhotos] = useState<PhotoSummary[] | 'failed' | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    listPhotosAround(group, controller.signal)
      .then(setPhotos)
      .catch(() => {
        if (!controller.signal.aborted) setPhotos('failed')
      })
    return () => controller.abort()
  }, [group])

  if (photos === null) return <p className={styles.question}>Loading…</p>
  if (photos === 'failed') return <p className={styles.question}>These photos didn't load.</p>
  if (photos.length === 0) return <p className={styles.question}>There are no other photos.</p>
  return (
    <div className={styles.around}>
      <p className={styles.question}>Taken just before and after. Click a photo to add it.</p>
      <ul className={styles.tiles}>
        {photos.map((photo) => (
          <GroupTile
            key={photo.id}
            photo={photo}
            picked={false}
            disabled={busy}
            label="Add"
            onPick={() => onAdd(photo)}
          />
        ))}
      </ul>
    </div>
  )
}
