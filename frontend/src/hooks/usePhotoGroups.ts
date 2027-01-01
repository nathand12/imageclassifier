// The groups of photos taken together for the Groups page: one page of the groups, and the
// suggestions that wait for an answer. `change` saves a change, loads the lists again and keeps
// what is needed to undo it.

import { useCallback, useEffect, useState } from 'react'
import { errorMessage, isAbortError } from '../api/http'
import { listGroups, listSuggestedGroups, restoreGroups } from '../api/photos'
import type { GroupUndo, PhotoGroup } from '../types/api'

export const GROUPS_PER_PAGE = 12
const SUGGESTIONS = 12 // at once; the next ones come up as these are answered

type Lists = {
  key: string
  suggestions: PhotoGroup[]
  suggested: number // all of them
  groups: PhotoGroup[]
  total: number
}

type Done = { text: string; undo: GroupUndo[] }

export type PhotoGroupsResult = {
  status: 'loading' | 'error' | 'ready'
  suggestions: PhotoGroup[]
  suggested: number
  groups: PhotoGroup[]
  total: number
  busy: boolean
  message: string | null // what was changed, or why it did not save
  canUndo: boolean
  // The work answers how to undo each step. Steps that were saved before one failed can be undone.
  change: (text: string, work: (() => Promise<GroupUndo>)[]) => Promise<void>
  undo: () => Promise<void>
  retry: () => void
}

async function load(page: number, group: number | null, signal?: AbortSignal) {
  const [suggestions, groups] = await Promise.all([
    group === null ? listSuggestedGroups(SUGGESTIONS, signal) : { items: [], total: 0 },
    listGroups({ page, limit: GROUPS_PER_PAGE, group }, signal),
  ])
  return {
    suggestions: suggestions.items,
    suggested: suggestions.total,
    groups: groups.items,
    total: groups.total,
  }
}

// `group`: only this one, without suggestions.
export function usePhotoGroups(
  page: number,
  group: number | null,
  onChanged: () => void,
): PhotoGroupsResult {
  const key = `${page} ${group}`
  const [lists, setLists] = useState<Lists | null>(null)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [done, setDone] = useState<Done[]>([]) // the last one last

  useEffect(() => {
    const controller = new AbortController()
    load(page, group, controller.signal)
      .then((found) => {
        setLists({ key: `${page} ${group}`, ...found })
        setFailed(false)
      })
      .catch((error) => {
        if (!isAbortError(error)) setFailed(true)
      })
    return () => controller.abort()
  }, [page, group, attempt])

  const finish = useCallback(() => {
    setBusy(false)
    setAttempt((n) => n + 1)
    onChanged()
  }, [onChanged])

  async function change(text: string, work: (() => Promise<GroupUndo>)[]) {
    if (busy) return
    setBusy(true)
    setMessage(null)
    const undo: GroupUndo[] = []
    try {
      for (const step of work) undo.push(await step())
      setMessage(text)
    } catch (error) {
      setMessage(errorMessage(error, "That didn't save. Try again."))
    }
    if (undo.length > 0) setDone((old) => [...old, { text, undo }])
    finish()
  }

  async function undo() {
    const last = done.at(-1)
    if (!last || busy) return
    setBusy(true)
    try {
      for (const before of [...last.undo].reverse()) await restoreGroups(before)
      setDone((old) => old.slice(0, -1))
      setMessage('Undone.')
    } catch (error) {
      setMessage(errorMessage(error, "The undo didn't save. Try again."))
    }
    finish()
  }

  const ready = lists?.key === key
  return {
    status: ready ? 'ready' : failed ? 'error' : 'loading',
    suggestions: ready ? lists.suggestions : [],
    suggested: ready ? lists.suggested : 0,
    groups: ready ? lists.groups : [],
    total: ready ? lists.total : 0,
    busy,
    message,
    canUndo: done.length > 0,
    change,
    undo,
    retry: () => {
      setFailed(false)
      setAttempt((n) => n + 1)
    },
  }
}
