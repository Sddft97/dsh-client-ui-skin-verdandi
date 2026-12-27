export declare const PR_COMMENT_MARKER: string
export declare function issueMarkerFor(dshVersion: string): string
export declare function classifyReportStatus(report: unknown): 'pass' | 'compat_fail' | 'infra_error'
export declare function loadReports(inputDir: string): unknown[]
export declare function formatMatrixTable(
  reports: unknown[],
  options?: { compareMap?: Record<string, string>; runId?: string },
): string
export declare function formatFailureIssue(
  report: unknown,
  options?: { compareUrl?: string; runUrl?: string; runId?: string; sha?: string },
): { version: string; marker: string; title: string; body: string }
export declare function planIssueActions(
  reports: unknown[],
  options?: { compareMap?: Record<string, string>; runUrl?: string; runId?: string; sha?: string },
): Array<
  | { action: 'resolve'; version: string; marker: string; comment: string }
  | { action: 'skip-infra'; version: string; marker: string; reason: string }
  | { action: 'open-or-update'; version: string; marker: string; title: string; body: string }
>
export declare function formatPrComment(
  reports: unknown[],
  options?: { compareMap?: Record<string, string>; runUrl?: string; runId?: string; sha?: string },
): string
