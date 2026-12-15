import { sourceSize, patternCount, filePresence, repoLayout } from './files.mjs'
import { workflowActions } from './ci.mjs'
import { tfStructure, tfIam, lambdaInventory } from './terraform.mjs'
import { command } from './command.mjs'
import { bundleSize } from './bundle.mjs'
import { nginxHeaders } from './web.mjs'
import { languages } from './languages.mjs'

/** @type {Record<string, { id: string, run: (ctx: { repo: any, app?: any, runChecks?: boolean }, options?: any) => any }>} */
export const COLLECTORS = Object.fromEntries(
  [sourceSize, patternCount, filePresence, repoLayout, workflowActions, tfStructure, tfIam, lambdaInventory, command, bundleSize, nginxHeaders, languages].map(c => [c.id, c])
)
