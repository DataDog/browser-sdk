import { onTestFinished } from 'vitest'

type CleanupTask = () => unknown

export function registerCleanupTask(task: CleanupTask) {
  onTestFinished(async () => {
    await task()
  })
}

let errorsOfCurrentTest: Error[] = []

/**
 * Returns a function failing the current test once it ended, after its cleanup tasks ran. Use it instead
 * of throwing when the code under test could catch the error, or when cleanup tasks registered earlier
 * could detect more. Errors reported after the test ended are ignored.
 */
export function getTestFailureReporter() {
  const errors = errorsOfCurrentTest
  return (error: Error) => errors.push(error)
}

/**
 * Called from forEach.ts before each test: registered before the cleanup tasks of the test, the check
 * runs after them.
 */
export function checkErrorsOnceTestEnded() {
  const errors: Error[] = []
  errorsOfCurrentTest = errors
  registerCleanupTask(() => {
    errorsOfCurrentTest = []
    if (errors.length) {
      throw errors[0]
    }
  })
}
