import { Repository } from '../../models/repository'
import { caseInsensitiveCompare, compareDescending } from '../compare'
import * as LocalStorage from '../local-storage'

const LastActivityDatesKey = 'repository-last-commit-dates'

/**
 * The ids of the repositories, mapped to the date (in seconds since the epoch)
 * of their newest commit or uncommitted change when it was last checked.
 */
export function getLastActivityDates(): ReadonlyMap<number, number> {
  const stored = LocalStorage.getObject<unknown>(LastActivityDatesKey)
  const dates = new Map<number, number>()

  if (typeof stored !== 'object' || stored === null || Array.isArray(stored)) {
    return dates
  }

  for (const [key, date] of Object.entries(stored)) {
    const repositoryId = Number(key)
    if (
      Number.isSafeInteger(repositoryId) &&
      typeof date === 'number' &&
      Number.isFinite(date)
    ) {
      dates.set(repositoryId, date)
    }
  }

  return dates
}

export function setLastActivityDates(dates: ReadonlyMap<number, number>): void {
  LocalStorage.setObject(LastActivityDatesKey, Object.fromEntries(dates))
}

/**
 * Returns the ids of the repositories with the newest activity, newest first.
 * Missing and snoozed repositories, and those without a date, are left out.
 */
export function getRepositoriesByLastActivity(
  repositories: ReadonlyArray<Repository>,
  dates: ReadonlyMap<number, number>,
  snoozedRepositories: ReadonlyMap<number, number>,
  count: number
): ReadonlyArray<number> {
  return repositories
    .flatMap(({ id, missing, alias, name }) => {
      const date = dates.get(id)
      return date === undefined || missing || snoozedRepositories.has(id)
        ? []
        : [{ id, date, title: alias ?? name }]
    })
    .sort(
      (x, y) =>
        compareDescending(x.date, y.date) ||
        caseInsensitiveCompare(x.title, y.title)
    )
    .slice(0, count)
    .map(({ id }) => id)
}
