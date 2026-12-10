import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { hasTrustedPublisher } from './setup-npm-packages.ts'

const PUBLISH_NPM_ENTRY = `type: github
id: fc9eb734-bc68-41ba-b13e-67696d1508ba
file: publish-npm.yml
repository: DataDog/browser-sdk
environment: npm-publish`

describe('setup-npm-packages', () => {
  describe('hasTrustedPublisher', () => {
    it('should find the publish-npm.yml trusted publisher', () => {
      assert.equal(hasTrustedPublisher(PUBLISH_NPM_ENTRY), true)
    })

    it('should find it among other trusted publishers', () => {
      const otherEntry = 'type: github\nid: 1\nfile: other.yml\nrepository: DataDog/browser-sdk\nenvironment: other'
      assert.equal(hasTrustedPublisher(`${otherEntry}\n\n${PUBLISH_NPM_ENTRY}\n`), true)
    })

    it('should not find it when there is no trusted publisher', () => {
      assert.equal(hasTrustedPublisher(''), false)
    })

    for (const [field, value] of [
      ['file', 'other.yml'],
      ['repository', 'DataDog/other'],
      ['environment', 'other'],
    ]) {
      it(`should not find it when the ${field} is different`, () => {
        assert.equal(
          hasTrustedPublisher(PUBLISH_NPM_ENTRY.replace(new RegExp(`${field}: .*`), `${field}: ${value}`)),
          false
        )
      })
    }
  })
})
