import { git } from './core'
import { GitError } from 'dugite'
import { Repository } from '../../models/repository'

/**
 * Get the committer date of the newest commit at the tip of any local or
 * remote-tracking branch.
 *
 * @returns The date in seconds since the epoch, or null if there are no commits.
 */
export async function getLastCommitDate(
  repository: Repository
): Promise<number | null> {
  const result = await git(
    [
      'for-each-ref',
      '--sort=-committerdate',
      '--count=1',
      '--format=%(committerdate:unix)',
      'refs/heads',
      'refs/remotes',
    ],
    repository.path,
    'getLastCommitDate',
    { expectedErrors: new Set([GitError.NotAGitRepository]) }
  )

  if (result.gitError === GitError.NotAGitRepository) {
    return null
  }

  const date = parseInt(result.stdout, 10)
  return isNaN(date) ? null : date
}
