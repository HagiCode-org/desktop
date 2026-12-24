import { registerHooks, setSourceMapsSupport } from 'node:module'

import { load, resolve } from './ts-source-loader.mjs'

setSourceMapsSupport(true)
registerHooks({ resolve, load })
