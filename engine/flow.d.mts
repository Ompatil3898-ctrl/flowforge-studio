import type { Graph, Sheet, Run } from '../src/model'
export function execute(
  payload: Pick<Sheet, 'columns' | 'rows'> & {
    nodes: Graph['steps']
    links: Graph['links']
  },
): Run
export class InputError extends Error {
  constructor(message:string,nodeId?:string)
  nodeId?: string
}
