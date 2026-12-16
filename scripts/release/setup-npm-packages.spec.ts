import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { buildTrustConfig, hasTrustedPublisher } from './setup-npm-packages.ts'
import type { TrustConfig } from './setup-npm-packages.ts'

// Shape returned by `GET /-/package/<name>/trust`
const PUBLISH_NPM_CONFIG: TrustConfig = {
  type: 'github',
  claims: {
    repository: 'DataDog/browser-sdk',
    workflow_ref: { file: 'publish-npm.yml' },
    environment: 'npm-publish',
  },
  permissions: ['createPackage'],
}

function withClaims(claims: TrustConfig['claims']): TrustConfig {
  return { ...PUBLISH_NPM_CONFIG, claims: { ...PUBLISH_NPM_CONFIG.claims, ...claims } }
}

describe('setup-npm-packages', () => {
  describe('hasTrustedPublisher', () => {
    it('should find the publish-npm.yml trusted publisher', () => {
      assert.equal(hasTrustedPublisher([PUBLISH_NPM_CONFIG]), true)
    })

    it('should find it among other trusted publishers', () => {
      assert.equal(hasTrustedPublisher([withClaims({ environment: 'other' }), PUBLISH_NPM_CONFIG]), true)
    })

    it('should not find it when there is no trusted publisher', () => {
      assert.equal(hasTrustedPublisher([]), false)
    })

    it('should not find it when it does not allow npm publish', () => {
      assert.equal(hasTrustedPublisher([{ ...PUBLISH_NPM_CONFIG, permissions: ['createStagedPackage'] }]), false)
    })

    for (const [field, claims] of [
      ['file', { workflow_ref: { file: 'other.yml' } }],
      ['repository', { repository: 'DataDog/other' }],
      ['environment', { environment: 'other' }],
    ] as const) {
      it(`should not find it when the ${field} is different`, () => {
        assert.equal(hasTrustedPublisher([withClaims(claims)]), false)
      })
    }
  })

  describe('buildTrustConfig', () => {
    it('should build the config that hasTrustedPublisher finds', () => {
      assert.equal(hasTrustedPublisher([buildTrustConfig()]), true)
    })
  })
})
