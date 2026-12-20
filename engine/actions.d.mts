export const inputs: readonly string[]
export const outputs: readonly string[]
export const forks: readonly string[]
export function ports(kind: string): string[]
export const choices: Record<string, string[]>
export function outputColumns(
  columns: string[],
  step: { kind: string; config?: Record<string, string> },
): string[]
