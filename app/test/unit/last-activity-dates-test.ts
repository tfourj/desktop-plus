import { afterEach, describe, it } from 'node:test'
import assert from 'node:assert'
import { Repository } from '../../src/models/repository'
import {
  getLastActivityDates,
  getRepositoriesByLastActivity,
  setLastActivityDates,
} from '../../src/lib/stores/last-activity-dates'

const storageKey = 'repository-last-commit-dates'

const repository = (
  id: number,
  name: string,
  missing = false,
  alias: string | null = null
) => new Repository(`/repositories/${name}`, id, null, missing, alias)

describe('last activity dates', () => {
  afterEach(() => localStorage.removeItem(storageKey))

  it('restores the stored dates', () => {
    const dates = new Map([
      [1, 100],
      [2, 200],
    ])
    setLastActivityDates(dates)
    assert.deepStrictEqual(getLastActivityDates(), dates)
  })

  it('tolerates missing and corrupt stored data', () => {
    assert.strictEqual(getLastActivityDates().size, 0)

    for (const value of ['{', 'null', '[1, 2]', '"text"', '3']) {
      localStorage.setItem(storageKey, value)
      assert.strictEqual(getLastActivityDates().size, 0, value)
    }

    localStorage.setItem(storageKey, '{"1":100,"2":"200","x":300,"4":null}')
    assert.deepStrictEqual(getLastActivityDates(), new Map([[1, 100]]))
  })

  it('sorts by date descending and then by displayed name', () => {
    const repositories = [
      repository(1, 'old'),
      repository(2, 'b'),
      repository(3, 'z', false, 'A'),
      repository(4, 'new'),
    ]
    const dates = new Map([
      [1, 100],
      [2, 200],
      [3, 200],
      [4, 300],
    ])

    assert.deepStrictEqual(
      getRepositoriesByLastActivity(repositories, dates, new Map(), 10),
      [4, 3, 2, 1]
    )
  })

  it('excludes unavailable repositories before applying the count', () => {
    const repositories = [
      repository(1, 'missing', true),
      repository(2, 'snoozed'),
      repository(3, 'no-commits'),
      repository(4, 'a'),
      repository(5, 'b'),
      repository(6, 'c'),
    ]
    const dates = new Map([
      [1, 600],
      [2, 500],
      [4, 400],
      [5, 300],
      [6, 200],
    ])
    const get = (count: number) =>
      getRepositoriesByLastActivity(
        repositories,
        dates,
        new Map([[2, Infinity]]),
        count
      )

    assert.deepStrictEqual(get(2), [4, 5])
    assert.deepStrictEqual(get(0), [])
  })
})
