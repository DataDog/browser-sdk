import { onTestFinished } from 'vitest'

type CleanupTask = () => unknown

export function registerCleanupTask(task: CleanupTask) {
  onTestFinished(async () => {
    await task()
  })
}

let errorsOfCurrentTest: Error[] = []

/**
 * Fails the current test once it ended, after its cleanup tasks ran. Use it instead of throwing when the
 * code under test could catch the error, or when cleanup tasks registered earlier could detect more.
 */
export function failTestOnceEnded(error: Error) {
  errorsOfCurrentTest.push(error)
}

/**
 * Called from forEach.ts before each test: registered before the cleanup tasks of the test, the check
 * runs after them.
 */
export function checkErrorsOnceTestEnded() {
  registerCleanupTask(() => {
    const [firstError] = errorsOfCurrentTest
    errorsOfCurrentTest = []
    if (firstError) {
      throw firstError
    }
  })
}
