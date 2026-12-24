export declare const FIXTURE_SESSION_ID: string
export declare const FIXTURE_PROMPT_MARKER: string
export declare function encodeSegment(raw: string): string
export declare function projectKey(cwd: string): string
export declare function buildFixtureParts(options: {
  workspaceDir: string
  sessionId?: string
  baseTime?: number
}): { headerLine: string; eventsBlock: string }
export declare function buildFixtureJsonl(options: {
  workspaceDir: string
  sessionId?: string
  baseTime?: number
}): string
export declare function writeFixtureSession(options: {
  dshHome: string
  workspaceDir: string
  sessionId?: string
}): { filePath: string; sessionId: string; workspaceDir: string; promptMarker: string }
