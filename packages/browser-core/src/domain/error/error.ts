import type { ClocksState } from '@datadog/js-core/time'
import { isIndexableObject, jsonStringify } from '@datadog/js-core/util'
import type { Context } from '@datadog/js-core/util'
import { sanitize } from '../../tools/serialisation/sanitize'
import type { StackTrace } from '../../tools/stackTrace/computeStackTrace'
import { computeStackTrace } from '../../tools/stackTrace/computeStackTrace'
import { toStackTraceString } from '../../tools/stackTrace/handlingStack'
import { buildDebugIdByUrl } from '../sourceCodeContext'
import type { ErrorSource, ErrorHandling, RawError, NonErrorPrefix } from './error.types'
import { isError, NO_ERROR_STACK_PRESENT_MESSAGE } from './isError'

export { isError, NO_ERROR_STACK_PRESENT_MESSAGE }

interface RawErrorParams {
  stackTrace?: StackTrace
  originalError: unknown
  handlingStack?: string
  componentStack?: string
  startClocks: ClocksState
  nonErrorPrefix: NonErrorPrefix
  useFallbackStack?: boolean
  source: ErrorSource
  handling: ErrorHandling
}

function computeErrorBase({
  originalError,
  stackTrace,
  source,
  useFallbackStack = true,
  nonErrorPrefix,
}: {
  originalError: unknown
  stackTrace?: StackTrace
  source: ErrorSource
  useFallbackStack?: boolean
  nonErrorPrefix?: NonErrorPrefix
}) {
  return {
    source,
    type: stackTrace ? stackTrace.name : undefined,
    message: computeMessage(stackTrace, isErrorLike(originalError), nonErrorPrefix, originalError),
    stack:
      stackTrace && (stackTrace.stack.length > 0 || isError(originalError))
        ? toStackTraceString(stackTrace)
        : useFallbackStack
          ? NO_ERROR_STACK_PRESENT_MESSAGE
          : undefined,
  }
}

export function getStackTraceUrls(stackTrace: StackTrace | undefined): string[] {
  return stackTrace?.stack.map((frame) => frame.url).filter((url): url is string => !!url) ?? []
}

function getErrorDebugIds(
  stackTrace: StackTrace | undefined,
  errorCauses: Array<{ stackTrace: StackTrace | undefined }>
) {
  const errorCausesUrls = errorCauses.flatMap(({ stackTrace }) => getStackTraceUrls(stackTrace))
  return buildDebugIdByUrl(getStackTraceUrls(stackTrace).concat(errorCausesUrls))
}

export function flattenErrorCauses(error: {
  cause: unknown
}): Array<{ originalError: unknown; stackTrace: StackTrace | undefined }> {
  const chain: Array<{ originalError: unknown; stackTrace: StackTrace | undefined }> = []
  let parent: unknown = error

  while (chain.length < 10) {
    let current: unknown
    try {
      current = hasCause(parent) ? parent.cause : undefined
    } catch {
      break
    }
    if (current === undefined || current === null) {
      break
    }
    const stackTrace = isErrorLike(current) ? computeStackTrace(current) : undefined
    chain.push({ originalError: current, stackTrace })
    parent = current
  }

  return chain
}

export function computeRawError({
  stackTrace,
  originalError,
  handlingStack,
  componentStack,
  startClocks,
  nonErrorPrefix,
  useFallbackStack = true,
  source,
  handling,
}: RawErrorParams): RawError {
  const errorStackTrace = isErrorLike(originalError) ? computeStackTrace(originalError) : stackTrace
  if (errorStackTrace?.stack.length === 0 && stackTrace) {
    errorStackTrace.stack = stackTrace.stack
  }

  const errorCauses = hasCause(originalError) ? flattenErrorCauses(originalError) : []

  const errorBase = computeErrorBase({
    originalError,
    stackTrace: errorStackTrace,
    source,
    useFallbackStack,
    nonErrorPrefix,
  })

  const rawErrorCauses = errorCauses.map(({ originalError, stackTrace }) =>
    computeErrorBase({ originalError, stackTrace, source, useFallbackStack: false })
  )

  return {
    startClocks,
    handling,
    handlingStack,
    componentStack,
    originalError,
    ...errorBase,
    debugIds: getErrorDebugIds(errorStackTrace, errorCauses),
    causes: rawErrorCauses.length ? rawErrorCauses : undefined,
    fingerprint: tryToGetFingerprint(originalError),
    context: tryToGetErrorContext(originalError),
  }
}

function computeMessage(
  stackTrace: StackTrace | undefined,
  isErrorLike: boolean,
  nonErrorPrefix: NonErrorPrefix | undefined,
  originalError: unknown
) {
  // Error-like inputs can have a meaningful message even when their name is empty.
  return stackTrace?.message && (stackTrace.name || isErrorLike)
    ? stackTrace.message
    : !isErrorLike
      ? nonErrorPrefix
        ? `${nonErrorPrefix} ${jsonStringify(sanitize(originalError))!}`
        : jsonStringify(sanitize(originalError))!
      : 'Empty message'
}

export function tryToGetFingerprint(originalError: unknown) {
  try {
    return isIndexableObject(originalError) && 'dd_fingerprint' in originalError
      ? String(originalError.dd_fingerprint)
      : undefined
  } catch {
    return undefined
  }
}

export function tryToGetErrorContext(originalError: unknown) {
  if (isIndexableObject(originalError)) {
    return originalError.dd_context as Context | undefined
  }
}

export function getFileFromStackTraceString(stack: string) {
  return /@ (.+)/.exec(stack)?.[1]
}

function isErrorLike(error: unknown): error is Pick<Error, 'name' | 'message' | 'stack'> {
  if (isError(error)) {
    return true
  }
  try {
    return (
      isIndexableObject(error) &&
      typeof error.name === 'string' &&
      typeof error.message === 'string' &&
      (error.stack === undefined || typeof error.stack === 'string')
    )
  } catch {
    return false
  }
}

function hasCause(error: unknown): error is { cause: unknown } {
  return isIndexableObject(error) && 'cause' in error
}
