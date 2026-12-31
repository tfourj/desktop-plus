import { describe, it } from 'node:test'
import assert from 'node:assert'
import { mkdir, rm, utimes, writeFile } from 'fs/promises'
import { join } from 'path'
import { getStatusOrThrow } from '../helpers/status'
import { seed } from '../helpers/assisted-commit'
import { getLastUncommittedChangeDate } from '../../src/lib/uncommitted-change-date'
import { Repository } from '../../src/models/repository'

const oldDate = 1500000000
const newDate = 1600000000

const getDate = async (repository: Repository) => {
  const { workingDirectory } = await getStatusOrThrow(repository)
  return getLastUncommittedChangeDate(repository, workingDirectory.files)
}

describe('getLastUncommittedChangeDate', () => {
  it('returns null without uncommitted changes', async t => {
    const repository = await seed(t, { 'file.txt': 'content\n' })
    assert.strictEqual(await getDate(repository), null)
  })

  it('returns the newest date of the modified and untracked files', async t => {
    const repository = await seed(t, { 'a.txt': 'a\n', 'unchanged.txt': 'b\n' })
    const modified = join(repository.path, 'a.txt')
    const untracked = join(repository.path, 'untracked.txt')

    await writeFile(modified, 'changed\n')
    await utimes(modified, oldDate, oldDate)
    assert.strictEqual(await getDate(repository), oldDate)

    await writeFile(untracked, 'new\n')
    await utimes(untracked, newDate, newDate)
    assert.strictEqual(await getDate(repository), newDate)
  })

  it('uses the closest existing directory for deleted files', async t => {
    const repository = await seed(t, { 'dir/nested/a.txt': 'a\n' })
    const dir = join(repository.path, 'dir')

    await rm(join(dir, 'nested'), { recursive: true })
    await mkdir(dir, { recursive: true })
    await utimes(dir, newDate, newDate)

    assert.strictEqual(await getDate(repository), newDate)
  })
})
