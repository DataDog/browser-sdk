import React, { forwardRef, memo } from 'react'
import { appendComponent } from '../../../test/appendComponent'
import { getComponentPath, resetComponentPath } from './componentPath'

// What the build plugins' `$dd_rc.s` does.
function stamp<T extends object>(target: T, id: string): T {
  Object.defineProperty(target, '$dd', { value: { id, f: 0 } })
  return target
}

const Page = stamp(function Page({ children }: { children: React.ReactNode }) {
  return <main>{children}</main>
}, 'page0001')

// Renders no DOM of its own.
const Wrapper = stamp(function Wrapper({ children }: { children: React.ReactNode }) {
  return <>{children}</>
}, 'wrapper1')

const Card = memo(
  stamp(function Card() {
    return (
      <div className="card">
        <img />
      </div>
    )
  }, 'card0001')
)

const Input = forwardRef<HTMLInputElement>(stamp((_props, ref) => <input ref={ref} />, 'input001'))

function Unstamped({ children }: { children: React.ReactNode }) {
  return <section>{children}</section>
}

describe('getComponentPath', () => {
  afterEach(() => {
    resetComponentPath()
  })

  it('lists stamped components root first, through wrappers that render no DOM', () => {
    const container = appendComponent(
      <Page>
        <Wrapper>
          <Unstamped>
            <Card />
          </Unstamped>
        </Wrapper>
      </Page>
    )

    expect(getComponentPath(container.querySelector('img')!)).toEqual({
      ids: ['page0001', 'wrapper1', 'card0001'],
      host: 'DIV > IMG',
      truncated: false,
    })
  })

  it('reads stamps through memo() and forwardRef()', () => {
    const container = appendComponent(
      <Page>
        <Input />
      </Page>
    )

    expect(getComponentPath(container.querySelector('input')!)?.ids).toEqual(['page0001', 'input001'])
  })

  it('returns undefined when no component on the path is stamped', () => {
    const container = appendComponent(
      <Unstamped>
        <p />
      </Unstamped>
    )

    expect(getComponentPath(container.querySelector('p')!)).toBeUndefined()
  })

  it('returns undefined for elements React did not render', () => {
    expect(getComponentPath(document.createElement('div'))).toBeUndefined()
  })

  describe('on React versions the readers were not checked against', () => {
    afterEach(() => {
      delete (window as { $dd_rc?: unknown }).$dd_rc
    })

    it('returns no path', () => {
      ;(window as { $dd_rc?: unknown }).$dd_rc = { devtools: { renderers: [{ id: 1, version: '20.0.0' }] } }
      const container = appendComponent(<Page>text</Page>)

      expect(getComponentPath(container.querySelector('main')!)).toBeUndefined()
    })

    it('returns paths when every renderer is a supported major', () => {
      ;(window as { $dd_rc?: unknown }).$dd_rc = { devtools: { renderers: [{ id: 1, version: '19.3.1' }] } }
      const container = appendComponent(<Page>text</Page>)

      expect(getComponentPath(container.querySelector('main')!)?.ids).toEqual(['page0001'])
    })
  })
})
