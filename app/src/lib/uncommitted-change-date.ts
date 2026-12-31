import { lstat } from 'fs/promises'
import * as Path from 'path'
import { isErrnoException } from './errno-exception'
import { Repository } from '../models/repository'
import { WorkingDirectoryFileChange } from '../models/status'

/** Avoids queueing a file system request for every file at once */
const BatchSize = 100

/**
 * Get when the most recently modified file with uncommitted changes was
 * modified.
 *
 * @returns The date in seconds since the epoch, or null if there are no changes.
 */
export async function getLastUncommittedChangeDate(
  repository: Repository,
  files: ReadonlyArray<WorkingDirectoryFileChange>
): Promise<number | null> {
  let latest: number | null = null

  for (let i = 0; i < files.length; i += BatchSize) {
    const dates = await Promise.all(
      files
        .slice(i, i + BatchSize)
        .map(file => getModificationDate(repository.path, file.path))
    )
    for (const date of dates) {
      if (date !== null && (latest === null || date > latest)) {
        latest = date
      }
    }
  }

  return latest
}

/**
 * Deleting a file updates its directory, so the closest directory that still
 * exists tells when a deleted file was removed.
 */
async function getModificationDate(
  root: string,
  relativePath: string
): Promise<number | null> {
  try {
    const { mtimeMs } = await lstat(Path.join(root, relativePath))
    return Math.floor(mtimeMs / 1000)
  } catch (e) {
    const isDeleted =
      isErrnoException(e) && (e.code === 'ENOENT' || e.code === 'ENOTDIR')
    if (!isDeleted || relativePath === '.') {
      return null
    }
    return getModificationDate(root, Path.dirname(relativePath))
  }
}
