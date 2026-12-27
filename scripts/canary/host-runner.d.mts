export declare class CanaryInfraError extends Error {
  code: string
  constructor(message: string, options?: { code?: string; cause?: unknown })
}
export declare function isTransientRegistryError(errorOrMessage: unknown): boolean
export declare function parsePluginSpec(spec: string): { name: string; range: string }
export declare function ensureDshRuntime(options: {
  spec?: string
  cacheRoot: string
  retryDelaysMs?: number[]
}): Promise<{ spec: string; version: string; entryScript: string; packageDir: string }>
export declare function bootIsolatedHost(options: {
  runtime: { spec: string; version: string; entryScript: string; packageDir: string }
  repoRoot: string
  extraPlugins?: string[]
  keepHome?: boolean
  retryDelaysMs?: number[]
}): Promise<{
  url: string
  dshHome: string
  workspaceDir: string
  fixture: unknown
  resolvedExtraPlugins: Record<string, string>
  getLogs: () => { stdout: string; stderr: string }
  close: () => Promise<void>
}>
