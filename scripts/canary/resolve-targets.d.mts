export declare function extractDshVersionsFromText(text: string): string[]
export declare function selectChannelVersions(
  distTags: Record<string, string | undefined>,
  channels?: string[],
): string[]
export declare function filterMatureVersions(
  versions: string[],
  publishTimes?: Record<string, string | undefined>,
  options?: { nowMs?: number; minAgeMinutes?: number },
): {
  ready: string[]
  deferred: Array<{ version: string; publishedAt: string; ageMinutes: number }>
}
export declare function buildUpstreamCompareUrl(version: string, releaseTags?: string[]): string
export declare function computeFingerprint(options: {
  repoRoot?: string
  dshVersions: string[]
  presets: string[]
}): string
