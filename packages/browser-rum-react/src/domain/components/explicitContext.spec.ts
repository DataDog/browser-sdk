import { forwardRef, memo } from 'react'
import type { RelativeTime } from '@datadog/js-core/time'
import type { RumErrorEventDomainContext, RumResourceEventDomainContext } from '@datadog/browser-rum-core'
import { registerCleanupTask } from '@datadog/browser-core/test'
import type { FindActionTargetDescriptions } from './reactEventAttributes'
import { getReactEventAttributes, getReactRequestStartContext } from './reactEventAttributes'
import { resetExplicitContext, runInComponentContext, useComponentContext } from './explicitContext'
import type { FakeReactRuntime } from './reactRuntime.specHelper'
import { installFakeReactRuntime, stamp } from './reactRuntime.specHelper'

const LivePage = stamp(() => null, 'livepg01')
const OtherPage = stamp(() => null, 'otherpg1')

// A request started now, then assembled.
function requestAttribution(findActionTargetDescriptions?: FindActionTargetDescriptions) {
  const domainContext = { requestStartContext: getReactRequestStartContext(undefined) } as RumResourceEventDomainContext
  return getReactEventAttributes('resource', domainContext, 0 as RelativeTime, undefined, findActionTargetDescriptions)
    ?.a
}

function errorAttribution(error: unknown) {
  const domainContext: RumErrorEventDomainContext = { error }
  return getReactEventAttributes('error', domainContext, 0 as RelativeTime, undefined, undefined)?.a
}

function thrown(fn: () => void) {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('nothing thrown')
}

describe('runInComponentContext', () => {
  let fake: FakeReactRuntime

  beforeEach(() => {
    fake = installFakeReactRuntime()
    registerCleanupTask(resetExplicitContext)
  })

  it('attributes requests started synchronously inside it to the component', () => {
    const attribution = runInComponentContext(LivePage, () => requestAttribution())

    expect(attribution).toEqual({ c: ['livepg01'], m: 'explicit', q: 'exact' })
  })

  it('leaves requests started by module code outside it unattributed, or to the click in progress', () => {
    const clickTarget = { react: { c: ['rtlay001', 'navlink1'] } }

    expect(requestAttribution()).toBeUndefined()
    expect(requestAttribution(() => [clickTarget])).toEqual({
      c: ['rtlay001', 'navlink1'],
      m: 'action_window',
      q: 'probable',
    })
    expect(runInComponentContext(LivePage, () => requestAttribution(() => [clickTarget]))?.m).toBe('explicit')
  })

  it('returns what the function returns, and pops its context when it throws', () => {
    expect(runInComponentContext(LivePage, () => 42)).toBe(42)
    thrown(() =>
      runInComponentContext(LivePage, () => {
        throw new Error('boom')
      })
    )

    expect(fake.runtime.current()).toBeUndefined()
    expect(requestAttribution()).toBeUndefined()
  })

  it('reads the stamp of memo, forwardRef and class components', () => {
    class Legacy {}
    const components = [
      memo(stamp(() => null, 'memoized')),
      forwardRef(stamp(() => null, 'forwards')),
      stamp(Legacy, 'classcmp'),
    ] as unknown as Array<typeof LivePage>

    expect(components.map((component) => runInComponentContext(component, () => requestAttribution())?.c)).toEqual([
      ['memoized'],
      ['forwards'],
      ['classcmp'],
    ])
  })

  it('lets the innermost context win', () => {
    const attributions = runInComponentContext(LivePage, () => [
      fake.runAs(
        () => fake.runtime.i('otherpg1'),
        () => requestAttribution()
      ),
      fake.runAs(
        () => fake.runtime.i('livepg01', 'uselive1'),
        () => requestAttribution()
      ),
      runInComponentContext(OtherPage, () => requestAttribution()),
      requestAttribution(),
    ])

    expect(attributions).toEqual([
      { c: ['otherpg1'], m: 'captured', q: 'exact' },
      { c: ['livepg01'], hk: 'uselive1', m: 'captured', q: 'exact' },
      { c: ['otherpg1'], m: 'explicit', q: 'exact' },
      { c: ['livepg01'], m: 'explicit', q: 'exact' },
    ])
  })

  it('covers the part of an async function before its first await only', async () => {
    let afterAwait: unknown
    const before = await runInComponentContext(LivePage, async () => {
      const attribution = requestAttribution()
      await Promise.resolve()
      afterAwait = requestAttribution()
      return attribution
    })

    expect(before?.m).toBe('explicit')
    expect(afterAwait).toBeUndefined()
  })

  it('carries the context across awaits as `async` with `asyncContext`', async () => {
    // What `asyncContext` makes of an async function: it inherits its caller's frame on entry and
    // after each await.
    const inherit = async () => {
      const frame = fake.runtime.k()
      const before = fake.runAs(
        () => fake.runtime.j(frame),
        () => requestAttribution()
      )
      await Promise.resolve()
      const after = fake.runAs(
        () => fake.runtime.j(frame),
        () => requestAttribution()
      )
      return [before, after]
    }

    expect(await runInComponentContext(LivePage, inherit)).toEqual([
      { c: ['livepg01'], m: 'explicit', q: 'exact' },
      { c: ['livepg01'], m: 'async', q: 'exact' },
    ])
  })

  it('attributes the errors thrown inside it, unless instrumented code tagged them first', () => {
    const explicit = thrown(() =>
      runInComponentContext(LivePage, () => {
        throw new Error('explicit')
      })
    )
    const tagged = thrown(() =>
      runInComponentContext(LivePage, () =>
        fake.runAs(
          () => fake.runtime.i('otherpg1'),
          () => {
            throw new Error('tagged')
          }
        )
      )
    )
    const nested = thrown(() =>
      runInComponentContext(LivePage, () =>
        runInComponentContext(OtherPage, () => {
          throw new Error('nested')
        })
      )
    )

    // Thrown out of an effect of OtherPage, whose prologue tags errors too.
    const fromEffect = thrown(() =>
      fake.runAs(
        () => fake.runtime.i('otherpg1'),
        () =>
          runInComponentContext(LivePage, () => {
            throw new Error('from effect')
          })
      )
    )

    expect(errorAttribution(explicit)).toEqual({ c: ['livepg01'], m: 'explicit', q: 'exact' })
    expect(errorAttribution(fromEffect)).toEqual({ c: ['livepg01'], m: 'explicit', q: 'exact' })
    expect(errorAttribution(tagged)).toEqual({ c: ['otherpg1'], m: 'error_tag', q: 'exact' })
    expect(errorAttribution(nested)).toEqual({ c: ['otherpg1'], m: 'explicit', q: 'exact' })
  })

  it('attributes error events assembled inside it, even for thrown strings', () => {
    expect(runInComponentContext(LivePage, () => errorAttribution('a string'))).toEqual({
      c: ['livepg01'],
      m: 'explicit',
      q: 'exact',
    })
    expect(errorAttribution('a string')).toBeUndefined()
  })
})

describe('runInComponentContext pass-through', () => {
  it('only calls the function without the runtime', () => {
    expect(runInComponentContext(LivePage, () => requestAttribution() ?? 'ran')).toBe('ran')
  })

  it('only calls the function for an unstamped component', () => {
    const fake = installFakeReactRuntime()

    expect(
      runInComponentContext(
        () => null,
        () => fake.runtime.current() ?? 'ran'
      )
    ).toBe('ran')
  })

  it('only calls the function on an unsupported React', () => {
    const fake = installFakeReactRuntime({ reactVersion: '20.0.0' })

    expect(runInComponentContext(LivePage, () => fake.runtime.current() ?? 'ran')).toBe('ran')
  })
})

describe('useComponentContext', () => {
  let fake: FakeReactRuntime

  beforeEach(() => {
    fake = installFakeReactRuntime()
    registerCleanupTask(resetExplicitContext)
  })

  // What a component's render prologue does around its body.
  const renderAs = <Result>(id: string, body: () => Result) => fake.runAs(() => fake.runtime.r(id), body)

  it('binds callbacks to the component rendering when it is called', () => {
    const wrap = renderAs('livepg01', useComponentContext)
    const poll = wrap((value: number) => [value, requestAttribution()] as const)

    expect(poll(1)).toEqual([1, { c: ['livepg01'], m: 'explicit', q: 'exact' }])
  })

  it('returns the same function on every render of a component', () => {
    const first = renderAs('livepg01', useComponentContext)

    expect(renderAs('livepg01', useComponentContext)).toBe(first)
    expect(renderAs('otherpg1', useComponentContext)).not.toBe(first)
  })

  it('returns callbacks unchanged outside a render, or on an unsupported React', () => {
    const poll = () => requestAttribution()

    expect(useComponentContext()(poll)).toBe(poll)
    const unsupported = installFakeReactRuntime({ reactVersion: '20.0.0' })
    expect(unsupported.runAs(() => unsupported.runtime.r('livepg01'), useComponentContext)(poll)).toBe(poll)
  })
})
