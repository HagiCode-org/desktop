import { accessSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const JAVASCRIPT_SPECIFIER_PATTERN = /\.(?:[cm]?js)$/
const TYPESCRIPT_FALLBACK_EXTENSIONS = ['.ts', '.tsx', '.mts', '.cts']
const TRANSPILED_URL_PATTERN = /^file:.*\.(?:m?ts|tsx)$/
const TRANSPILE_OPTIONS = {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.ESNext,
  jsx: ts.JsxEmit.ReactJSX,
  // Same class field semantics as the tsc build (tsconfig target ES2020).
  useDefineForClassFields: false,
  inlineSourceMap: true,
}

function isModuleNotFoundError(error) {
  return error && typeof error === 'object' && 'code' in error && error.code === 'ERR_MODULE_NOT_FOUND'
}

function isRelativeOrAbsoluteSpecifier(specifier) {
  return specifier.startsWith('./') || specifier.startsWith('../') || specifier.startsWith('/') || specifier.startsWith('file://')
}

function buildTypescriptFallbackSpecifiers(specifier) {
  return TYPESCRIPT_FALLBACK_EXTENSIONS.map((extension) => specifier.replace(JAVASCRIPT_SPECIFIER_PATTERN, extension))
}

function canResolveSpecifier(specifier, context, nextResolve) {
  const resolved = nextResolve(specifier, context)

  if (resolved.url.startsWith('file://')) {
    accessSync(new URL(resolved.url))
  }

  return resolved
}

export function resolve(specifier, context, nextResolve) {
  try {
    return nextResolve(specifier, context)
  } catch (error) {
    if (!isModuleNotFoundError(error) || !isRelativeOrAbsoluteSpecifier(specifier) || !JAVASCRIPT_SPECIFIER_PATTERN.test(specifier)) {
      throw error
    }

    for (const candidateSpecifier of buildTypescriptFallbackSpecifiers(specifier)) {
      try {
        return canResolveSpecifier(candidateSpecifier, context, nextResolve)
      } catch (candidateError) {
        if (!isModuleNotFoundError(candidateError)) {
          throw candidateError
        }
      }
    }

    throw error
  }
}

// Node's built-in type stripping rejects enums and constructor parameter properties,
// so TypeScript sources are transpiled with the compiler the build uses.
export function load(url, context, nextLoad) {
  if (!TRANSPILED_URL_PATTERN.test(url) || url.includes('/node_modules/')) {
    return nextLoad(url, context)
  }

  const fileName = fileURLToPath(url)
  const { outputText } = ts.transpileModule(readFileSync(fileName, 'utf8'), { compilerOptions: TRANSPILE_OPTIONS, fileName })

  return { format: 'module', source: outputText, shortCircuit: true }
}
