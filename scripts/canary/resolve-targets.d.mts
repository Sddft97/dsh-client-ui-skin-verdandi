export declare function extractDshVersionsFromText(text: string): string[]
export declare function selectChannelVersions(
  distTags: Record<string, string | undefined>,
  channels?: string[],
): string[]
export declare function buildUpstreamCompareUrl(version: string, releaseTags?: string[]): string
export declare function computeFingerprint(options: {
  repoRoot?: string
  dshVersions: string[]
  ecosystemVersion?: string
  presets: string[]
}): string
