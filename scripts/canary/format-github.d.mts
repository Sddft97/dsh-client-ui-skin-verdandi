export declare const PR_COMMENT_MARKER: string
export declare function issueMarkerFor(dshVersion: string): string
export declare function loadReports(inputDir: string): unknown[]
export declare function formatMatrixTable(
  reports: unknown[],
  options?: { compareMap?: Record<string, string>; runId?: string },
): string
export declare function formatFailureIssue(
  report: unknown,
  options?: { compareUrl?: string; runUrl?: string; runId?: string; sha?: string },
): { version: string; marker: string; title: string; body: string }
export declare function formatPrComment(
  reports: unknown[],
  options?: { compareMap?: Record<string, string>; runUrl?: string; runId?: string; sha?: string },
): string
