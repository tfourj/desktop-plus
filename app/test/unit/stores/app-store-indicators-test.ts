import assert from 'node:assert'
import { after, before, describe, it, mock, TestContext } from 'node:test'
import type { AppStore } from '../../../src/lib/stores/app-store'
import type { TestStatsDatabase } from '../../helpers/databases/test-stats-database'
import {
  AppFileStatusKind,
  WorkingDirectoryFileChange,
  WorkingDirectoryStatus,
} from '../../../src/models/status'
import { DiffSelection, DiffSelectionType } from '../../../src/models/diff'
import type { WorktreeEntry } from '../../../src/models/worktree'
import type { Repository as RepositoryModel } from '../../../src/models/repository'
import { RecentRepositoriesSortOrder } from '../../../src/models/recent-repositories-sort-order'
import { rm, writeFile } from 'fs/promises'
import { join } from 'path'

describe('AppStore repository indicators', () => {
  let appStore: AppStore
  let statsDb: TestStatsDatabase | undefined
  // Loaded after mocking because Repository transitively imports main-process-proxy
  let Repository: typeof import('../../../src/models/repository').Repository
  let CloningRepository: typeof import('../../../src/models/cloning-repository').CloningRepository
  let FoldoutType: typeof import('../../../src/lib/app-state').FoldoutType
  let RepositorySectionTab: typeof import('../../../src/lib/app-state').RepositorySectionTab
  let createStatus: typeof import('../../helpers/changes-state-helper').createStatus

  after(() => {
    statsDb?.close()
    mock.restoreAll()
  })

  before(async () => {
    mock.module('../../../src/ui/main-process-proxy', {
      namedExports: {
        ...(await import('../../../src/ui/main-process-proxy')),
        getAppMenu: () => {},
        updateMenuState: () => {},
      },
    })
    ;({ Repository } = await import('../../../src/models/repository'))
    ;({ CloningRepository } = await import(
      '../../../src/models/cloning-repository'
    ))
    ;({ FoldoutType, RepositorySectionTab } = await import(
      '../../../src/lib/app-state'
    ))
    ;({ createStatus } = await import('../../helpers/changes-state-helper'))
    const { AppStore } = await import('../../../src/lib/stores/app-store')
    const { AliveStore } = await import('../../../src/lib/stores/alive-store')
    const { CopilotStore } = await import(
      '../../../src/lib/stores/copilot-store'
    )
    const { NotificationsStore } = await import(
      '../../../src/lib/stores/notifications-store'
    )
    const { PullRequestCoordinator } = await import(
      '../../../src/lib/stores/pull-request-coordinator'
    )
    const { createTestStores } = await import(
      '../../helpers/app-store-test-harness'
    )
    const { StatsStore } = await import('../../../src/lib/stats')
    const { TestStatsDatabase } = await import(
      '../../helpers/databases/test-stats-database'
    )
    const { TestActivityMonitor } = await import(
      '../../helpers/test-activity-monitor'
    )
    const { fakePost } = await import('../../fake-stats-post')
    mock.method(window, 'setTimeout', () => 0)
    mock.method(window, 'addEventListener', () => {})

    const stores = createTestStores()
    statsDb = new TestStatsDatabase()
    await statsDb.reset()
    const statsStore = new StatsStore(
      statsDb,
      new TestActivityMonitor(),
      fakePost
    )
    const pullRequestCoordinator = new PullRequestCoordinator(
      stores.pullRequestStore,
      stores.repositoriesStore
    )
    const notificationsStore = new NotificationsStore(
      stores.accountsStore,
      new AliveStore(stores.accountsStore),
      pullRequestCoordinator,
      statsStore,
      stores.repositoriesStore
    )
    appStore = new AppStore(
      stores.gitHubUserStore,
      stores.cloningRepositoriesStore,
      stores.issuesStore,
      statsStore,
      stores.signInStore,
      stores.accountsStore,
      stores.repositoriesStore,
      pullRequestCoordinator,
      stores.repositoryStateCache,
      stores.apiRepositoriesStore,
      notificationsStore,
      new CopilotStore(stores.accountsStore)
    )
  })

  it('excludes the selected repository when its instance has changed', () => {
    const repository = new Repository('/repositories/selected', 1, null, false)
    const updatedRepository = new Repository(
      repository.path,
      repository.id,
      null,
      false,
      'Updated alias'
    )
    const otherRepository = new Repository(
      '/repositories/other',
      2,
      null,
      false
    )
    appStore['repositories'] = [updatedRepository, otherRepository]
    appStore['selectedRepository'] = repository

    assert.notStrictEqual(repository, updatedRepository)
    assert.notStrictEqual(repository.hash, updatedRepository.hash)
    assert.deepStrictEqual(
      appStore['repositoryIndicatorUpdater']['getRepositories'](),
      [otherRepository]
    )
  })

  it('excludes the selected repository when its instance is unchanged', () => {
    const repository = new Repository('/repositories/selected', 1, null, false)
    appStore['repositories'] = [repository]
    appStore['selectedRepository'] = repository

    assert.deepStrictEqual(
      appStore['repositoryIndicatorUpdater']['getRepositories'](),
      []
    )
  })

  it('returns a copy of all repositories when none is selected', () => {
    const repositories = [
      new Repository('/repositories/first', 1, null, false),
      new Repository('/repositories/second', 2, null, false),
    ]
    appStore['repositories'] = repositories
    appStore['selectedRepository'] = null

    const result = appStore['repositoryIndicatorUpdater']['getRepositories']()

    assert.deepStrictEqual(result, repositories)
    assert.notStrictEqual(result, repositories)
  })

  it('keeps the changes view and repository indicator in sync when switching to Changes', async t => {
    const { seed } = await import('../../helpers/assisted-commit')
    const repository = await seed(t, { 'changed.txt': 'before\n' })
    await writeFile(join(repository.path, 'changed.txt'), 'after\n')
    const gitStore = appStore['gitStoreCache'].get(repository)
    const cache = appStore['repositoryStateCache']
    appStore['selectedRepository'] = repository
    const file = new WorkingDirectoryFileChange(
      'changed.txt',
      { kind: AppFileStatusKind.Modified },
      DiffSelection.fromInitialSelection(DiffSelectionType.All)
    )
    const status = createStatus({
      branchAheadBehind: { ahead: 2, behind: 1 },
      workingDirectory: WorkingDirectoryStatus.fromFiles([file]),
    })
    const updateDiff = appStore['updateChangesWorkingDirectoryDiff']
    const emitUpdate = appStore['emitUpdate']
    appStore['updateChangesWorkingDirectoryDiff'] = async () => {}
    const emittedCounts: Array<number | undefined> = []
    appStore['emitUpdate'] = () => {
      emittedCounts.push(
        appStore['localRepositoryStateLookup'].get(repository.id)
          ?.changedFilesCount
      )
    }
    t.after(() => {
      appStore['updateChangesWorkingDirectoryDiff'] = updateDiff
      appStore['emitUpdate'] = emitUpdate
    })
    t.mock.method(gitStore, 'loadLocalCommits', async () => {})
    const loadStatus = t.mock.method(gitStore, 'loadStatus', async () => status)

    cache.update(repository, () => ({
      selectedSection: RepositorySectionTab.History,
    }))
    await appStore._changeRepositorySection(
      repository,
      RepositorySectionTab.Changes
    )

    assert.strictEqual(
      cache.get(repository).changesState.workingDirectory.files.length,
      1
    )
    assert.deepStrictEqual(
      appStore['localRepositoryStateLookup'].get(repository.id),
      {
        changedFilesCount: 1,
        aheadBehind: { ahead: 2, behind: 1 },
        branchName: null,
        defaultBranchName: null,
        worktrees: [],
      }
    )
    assert.strictEqual(emittedCounts.at(-1), 1)

    loadStatus.mock.mockImplementation(async () => createStatus({}))
    await appStore._changeRepositorySection(
      repository,
      RepositorySectionTab.Changes
    )

    assert.strictEqual(
      cache.get(repository).changesState.workingDirectory.files.length,
      0
    )
    assert.deepStrictEqual(
      appStore['localRepositoryStateLookup'].get(repository.id),
      {
        changedFilesCount: 0,
        aheadBehind: null,
        branchName: null,
        defaultBranchName: null,
        worktrees: [],
      }
    )
    assert.strictEqual(emittedCounts.at(-1), 0)
  })

  it('clears and publishes the indicator when loading status fails', async t => {
    const repository = new Repository(
      '/repositories/unavailable',
      4,
      null,
      false
    )
    const gitStore = appStore['gitStoreCache'].get(repository)
    appStore['localRepositoryStateLookup'].set(repository.id, {
      changedFilesCount: 1,
      aheadBehind: { ahead: 1, behind: 0 },
      branchName: 'main',
      defaultBranchName: 'main',
      worktrees: [],
    })
    t.mock.method(gitStore, 'loadStatus', async () => null)
    const emitUpdate = appStore['emitUpdate']
    const emittedPresence: boolean[] = []
    appStore['emitUpdate'] = () => {
      emittedPresence.push(
        appStore['localRepositoryStateLookup'].has(repository.id)
      )
    }
    t.after(() => {
      appStore['emitUpdate'] = emitUpdate
    })

    assert.strictEqual(await appStore._loadStatus(repository), null)
    assert.strictEqual(
      appStore['localRepositoryStateLookup'].has(repository.id),
      false
    )
    assert.deepStrictEqual(emittedPresence, [false])
  })

  it('keeps the repository list worktrees when loading status', async t => {
    // Loading a non-null status inspects the real Git directory
    const { seed } = await import('../../helpers/assisted-commit')
    const repository = await seed(t, { 'file.txt': 'content\n' })
    const gitStore = appStore['gitStoreCache'].get(repository)
    const worktrees: ReadonlyArray<WorktreeEntry> = [
      {
        path: '/repositories/worktrees-linked',
        head: 'abc123',
        branch: 'refs/heads/feature',
        isDetached: false,
        type: 'linked',
        isLocked: false,
        isPrunable: false,
      },
    ]
    appStore['localRepositoryStateLookup'].set(repository.id, {
      changedFilesCount: 0,
      aheadBehind: null,
      branchName: null,
      defaultBranchName: null,
      worktrees,
    })
    const updateDiff = appStore['updateChangesWorkingDirectoryDiff']
    const emitUpdate = appStore['emitUpdate']
    appStore['updateChangesWorkingDirectoryDiff'] = async () => {}
    appStore['emitUpdate'] = () => {}
    t.after(() => {
      appStore['updateChangesWorkingDirectoryDiff'] = updateDiff
      appStore['emitUpdate'] = emitUpdate
    })
    t.mock.method(gitStore, 'loadStatus', async () => createStatus({}))

    await appStore._loadStatus(repository)

    assert.strictEqual(
      appStore['localRepositoryStateLookup'].get(repository.id)?.worktrees,
      worktrees
    )

    appStore['showWorktreesInRepoList'] = true
    appStore._setShowWorktreesInRepoList(false)

    assert.deepStrictEqual(
      appStore['localRepositoryStateLookup'].get(repository.id)?.worktrees,
      []
    )
  })

  describe('recent repositories sorted by last commit', () => {
    const recentIds = () => appStore.getState().recentRepositories

    async function setup(t: TestContext) {
      const { setupEmptyRepository } = await import(
        '../../helpers/repositories'
      )
      const { Default } = RecentRepositoriesSortOrder
      const create = async (id: number, date: number) => {
        const { path } = await setupEmptyRepository(t)
        const repository = new Repository(path, id, null, false)
        await commitAt(repository, date)
        return repository
      }
      const older = await create(101, 1500000000)
      const newer = await create(102, 1600000000)

      appStore['selectedRepository'] = null
      appStore['setRepositories']([older, newer])
      appStore['recentRepositories'] = [older.id]
      appStore['updateDisplayedRecentRepositories']()

      t.after(async () => {
        await appStore._setRecentRepositoriesSortOrder(Default)
        appStore['setRepositories']([])
        appStore['recentRepositories'] = []
        appStore['updateDisplayedRecentRepositories']()
      })
      return { older, newer }
    }

    async function commitAt(repository: RepositoryModel, date: number) {
      const { exec } = await import('dugite')
      const result = await exec(
        ['commit', '--allow-empty', '-m', 'commit'],
        repository.path,
        { env: { GIT_COMMITTER_DATE: `${date} +0000` } }
      )
      assert.strictEqual(result.exitCode, 0)
    }

    async function waitFor(condition: () => boolean) {
      for (let i = 0; i < 200 && !condition(); i++) {
        await new Promise(resolve => setTimeout(resolve, 10))
      }
      assert.ok(condition())
    }

    const enable = () =>
      appStore._setRecentRepositoriesSortOrder(
        RecentRepositoriesSortOrder.LastCommit
      )

    it('does not look up dates and shows the last opened list by default', async t => {
      const { older, newer } = await setup(t)

      await appStore['refreshIndicatorForRepository'](newer, true)
      await appStore['refreshAllLastActivityDates']()

      assert.strictEqual(appStore['lastActivityDates'].size, 0)
      assert.deepStrictEqual(recentIds(), [older.id])
    })

    it('scans all repositories when enabled and keeps the last opened list', async t => {
      const { older, newer } = await setup(t)
      const broken = new Repository('/repositories/none', 100, null, false)
      appStore['setRepositories']([broken, older, newer])

      await enable()
      await waitFor(() => recentIds().length === 2)

      assert.deepStrictEqual(recentIds(), [newer.id, older.id])
      assert.deepStrictEqual(appStore['recentRepositories'], [older.id])
    })

    it('reorders after refreshing an indicator and keeps an unchanged list', async t => {
      const { older, newer } = await setup(t)
      await enable()
      await waitFor(() => recentIds().length === 2)

      const before = recentIds()
      await commitAt(newer, 1600000001)
      await appStore['refreshIndicatorForRepository'](newer, true)
      assert.strictEqual(
        appStore['lastActivityDates'].get(newer.id),
        1600000001
      )
      assert.strictEqual(recentIds(), before)

      await commitAt(older, 1700000000)
      await appStore['refreshIndicatorForRepository'](older, true)
      assert.deepStrictEqual(recentIds(), [older.id, newer.id])
    })

    it('reorders after loading the status of the selected repository', async t => {
      const { older, newer } = await setup(t)
      await enable()
      await waitFor(() => recentIds().length === 2)

      await commitAt(older, 1700000000)
      await appStore._loadStatus(older)
      await waitFor(() => recentIds()[0] === older.id)
      assert.deepStrictEqual(recentIds(), [older.id, newer.id])
    })

    it('only considers uncommitted changes when sorting by last change', async t => {
      const { older, newer } = await setup(t)
      await writeFile(join(older.path, 'changed.txt'), 'content')

      await enable()
      await waitFor(() => recentIds().length === 2)
      assert.deepStrictEqual(recentIds(), [newer.id, older.id])

      await appStore._setRecentRepositoriesSortOrder(
        RecentRepositoriesSortOrder.LastChange
      )
      await waitFor(() => recentIds()[0] === older.id)

      await rm(join(older.path, 'changed.txt'))
      await appStore._loadStatus(older)
      await waitFor(() => recentIds()[0] === newer.id)

      await writeFile(join(older.path, 'changed.txt'), 'content')
      await appStore['refreshIndicatorForRepository'](older, true)
      assert.deepStrictEqual(recentIds(), [older.id, newer.id])
    })

    it('scans again when the setting changes during a scan', async t => {
      const { older, newer } = await setup(t)
      await writeFile(join(older.path, 'changed.txt'), 'content')

      enable()
      appStore._setRecentRepositoriesSortOrder(
        RecentRepositoriesSortOrder.LastChange
      )
      await waitFor(() => !appStore['isRefreshingAllLastActivityDates'])

      assert.deepStrictEqual(recentIds(), [older.id, newer.id])
    })

    it('refreshes when opening the repository list only if enabled', async t => {
      const { older, newer } = await setup(t)
      const open = async () => {
        await appStore._closeFoldout(FoldoutType.Repository)
        await appStore._showFoldout({ type: FoldoutType.Repository })
        await waitFor(() => !appStore['isRefreshingAllLastActivityDates'])
      }
      // Opening the list also starts refreshing the indicators, which would
      // update the dates and outlive the test
      appStore['repositoryIndicatorsEnabled'] = false
      t.after(async () => {
        appStore['repositoryIndicatorsEnabled'] = true
        await appStore._setRefreshRecentRepositoriesOnOpen(false)
        await appStore._closeFoldout(FoldoutType.Repository)
      })
      await enable()
      await waitFor(() => recentIds().length === 2)
      await waitFor(() => !appStore['isRefreshingAllLastActivityDates'])
      await commitAt(older, 1700000000)

      await open()
      assert.deepStrictEqual(recentIds(), [newer.id, older.id])

      await appStore._setRefreshRecentRepositoriesOnOpen(true)
      await open()
      assert.deepStrictEqual(recentIds(), [older.id, newer.id])
    })

    it('drops the dates of removed repositories', async t => {
      const { older, newer } = await setup(t)
      await enable()
      await waitFor(() => recentIds().length === 2)

      appStore['setRepositories']([older])

      assert.deepStrictEqual(recentIds(), [older.id])
      assert.strictEqual(appStore['lastActivityDates'].has(newer.id), false)
    })
  })

  it('keeps local repositories when a cloning repository is selected', () => {
    const selectedRepository = new CloningRepository(
      '/repositories/cloning',
      'https://github.com/desktop/cloning.git'
    )
    const repositories = [
      new Repository('/repositories/local', selectedRepository.id, null, false),
    ]
    appStore['repositories'] = repositories
    appStore['selectedRepository'] = selectedRepository

    assert.deepStrictEqual(
      appStore['repositoryIndicatorUpdater']['getRepositories'](),
      repositories
    )
  })
})
