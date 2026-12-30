import { describe, it } from 'node:test'
import assert from 'node:assert'
import { exec } from 'dugite'
import { Repository } from '../../../src/models/repository'
import { getLastCommitDate } from '../../../src/lib/git/last-commit-date'
import {
  setupEmptyDirectory,
  setupEmptyRepository,
} from '../../helpers/repositories'

const oldDate = 1500000000
const newDate = 1600000000

async function run(
  repository: Repository,
  args: ReadonlyArray<string>,
  env: Record<string, string> = {}
) {
  const result = await exec([...args], repository.path, { env })
  assert.strictEqual(result.exitCode, 0, result.stderr.toString())
}

const commitAt = (repository: Repository, date: number) =>
  run(repository, ['commit', '--allow-empty', '-m', 'commit'], {
    // An unrelated author date ensures that the committer date is used
    GIT_AUTHOR_DATE: '1700000000 +0000',
    GIT_COMMITTER_DATE: `${date} +0200`,
  })

describe('git/last-commit-date', () => {
  it('finds a newer commit on a branch that is not checked out', async t => {
    const repository = await setupEmptyRepository(t)
    await commitAt(repository, oldDate)
    assert.strictEqual(await getLastCommitDate(repository), oldDate)

    await run(repository, ['checkout', '-b', 'feature'])
    await commitAt(repository, newDate)
    await run(repository, ['checkout', '-'])

    assert.strictEqual(await getLastCommitDate(repository), newDate)
  })

  it('finds a newer commit on a remote-tracking branch', async t => {
    const repository = await setupEmptyRepository(t)
    await commitAt(repository, oldDate)
    await run(repository, ['checkout', '-b', 'feature'])
    await commitAt(repository, newDate)
    await run(repository, [
      'update-ref',
      'refs/remotes/origin/feature',
      'refs/heads/feature',
    ])
    await run(repository, ['checkout', '-'])
    await run(repository, ['branch', '-D', 'feature'])

    assert.strictEqual(await getLastCommitDate(repository), newDate)
  })

  it('returns null for an empty repository', async t => {
    const repository = await setupEmptyRepository(t)
    assert.strictEqual(await getLastCommitDate(repository), null)
  })

  it('returns null for a directory that is not a repository', async t => {
    const repository = await setupEmptyDirectory(t)
    assert.strictEqual(await getLastCommitDate(repository), null)
  })
})
