export enum RecentRepositoriesSortOrder {
  Default = 'Default',
  LastCommit = 'LastCommit',
  /** The last commit or uncommitted change, whichever is newer */
  LastChange = 'LastChange',
}

export const DEFAULT_RECENT_REPOSITORIES_SORT_ORDER =
  RecentRepositoriesSortOrder.Default
