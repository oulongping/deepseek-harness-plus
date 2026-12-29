import { homedir } from 'node:os'
import { join } from 'node:path'

if (!process.env.DSH_HOME?.trim()) process.env.DSH_HOME = join(homedir(), '.dsh-plus')
if (!process.env.DSH_AGENTS_HOME?.trim()) process.env.DSH_AGENTS_HOME = join(homedir(), '.agents-plus')
