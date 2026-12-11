import fs from 'node:fs'
import { printLog, runMain } from '../lib/executionUtils.ts'
import { command } from '../lib/command.ts'
import { CI_FILE, replaceCiFileVariable, readCiFileVariable } from '../lib/filesUtils.ts'
import { forceUpdateBranchRef, initGitConfig, pushSignedCommit } from '../lib/gitUtils.ts'

const REPOSITORY = process.env.GIT_REPOSITORY
const MAIN_BRANCH = process.env.MAIN_BRANCH

const CURRENT_STAGING_BRANCH = readCiFileVariable('CURRENT_STAGING')
const NEW_STAGING_NUMBER = getWeekNumber().toString().padStart(2, '0')
const NEW_STAGING_BRANCH = `staging-${NEW_STAGING_NUMBER}`

runMain(async () => {
  if (!REPOSITORY || !MAIN_BRANCH) {
    throw new Error('Missing required environment variables')
  }

  if (!CURRENT_STAGING_BRANCH) {
    throw new Error('Could not read CURRENT_STAGING from CI file')
  }

  // used to share the new staging name to the notification jobs
  fs.appendFileSync('build.env', `NEW_STAGING=${NEW_STAGING_BRANCH}`)

  initGitConfig(REPOSITORY)
  command`git fetch --no-tags origin ${MAIN_BRANCH} ${CURRENT_STAGING_BRANCH}`.run()
  command`git checkout ${MAIN_BRANCH} -f`.run()
  command`git pull origin ${MAIN_BRANCH}`.run()

  const isNewBranch = CURRENT_STAGING_BRANCH !== NEW_STAGING_BRANCH
  if (isNewBranch) {
    printLog(`Changing staging branch in ${CI_FILE}...`)

    await replaceCiFileVariable('CURRENT_STAGING', NEW_STAGING_BRANCH)
    // `staging` is a hidden type in release-please-config.json: this weekly commit stays out of the
    // changelog and doesn't open a release pull request on its own.
    command`git commit ${CI_FILE} -m ${`staging(ci): Bump staging to ${NEW_STAGING_BRANCH}`}`.run()
    pushSignedCommit(MAIN_BRANCH, { createBranch: false })
  } else {
    printLog(`Staging branch already up to date in ${CI_FILE}. Skipping.`)
  }

  printLog('Creating the new staging branch...')
  const mainHeadSha = command`git rev-parse HEAD`.run().trim()
  await forceUpdateBranchRef(NEW_STAGING_BRANCH, mainHeadSha)

  command`git checkout ${CURRENT_STAGING_BRANCH}`.run()
  command`git pull origin ${CURRENT_STAGING_BRANCH}`.run()

  if (isNewBranch && fs.existsSync(CI_FILE)) {
    printLog('Disabling CI on the old branch...')
    command`git rm ${CI_FILE}`.run()
    command`git commit ${CI_FILE} -m ${`Remove ${CI_FILE} on old branch so pushes are noop`}`.run()
    pushSignedCommit(CURRENT_STAGING_BRANCH, { createBranch: false })
  } else {
    printLog('CI already disabled on the old branch. Skipping.')
  }

  printLog('Reset done.')
})

function getWeekNumber(): number {
  const today = new Date()
  const yearStart = new Date(Date.UTC(today.getUTCFullYear(), 0, 1))
  return Math.ceil(((today.getTime() - yearStart.getTime()) / 86400000 + yearStart.getUTCDay() + 1) / 7)
}
