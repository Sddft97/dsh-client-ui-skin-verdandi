export interface HostContractRule {
  id: string
  needle: string
  kind: 'slot' | 'attr' | 'class' | 'api' | 'phrase'
  severity: 'required' | 'advisory'
  reason: string
}

export declare const HOST_CONTRACT: readonly HostContractRule[]
export declare function auditHostContract(dshPackageDir: string): {
  scannedPackages: number
  scannedFiles: number
  ok: boolean
  missingRequired: HostContractRule[]
  missingAdvisory: HostContractRule[]
  discoveredClasses: {
    markdown: string[]
    sidebarCol: string[]
  }
  checks: Array<HostContractRule & { present: boolean; matchedPackages: string[] }>
}
