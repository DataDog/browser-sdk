import { describe, expect, it, vi } from 'vitest'
import { display } from '../../tools/display'
import type { Account } from '../contexts/accountContext'
import type { User } from '../contexts/userContext'
import { checkContext } from './contextUtils'

describe('checkContext function', () => {
  it('should only accept valid objects', () => {
    vi.spyOn(display, 'error').mockReturnValue(undefined)

    const obj: any = { id: 42, name: true, email: null } // Valid, even though not sanitized
    const user: User = { id: '42', name: 'John', email: 'john@doe.com' }
    const account: Account = { id: '42', name: 'Groupe' }
    const undefUser: any = undefined
    const nullUser: any = null
    const invalidUser: any = 42

    expect(checkContext(obj)).toBe(true)
    expect(checkContext(user)).toBe(true)
    expect(checkContext(account)).toBe(true)
    expect(checkContext(undefUser)).toBe(false)
    expect(checkContext(nullUser)).toBe(false)
    expect(checkContext(invalidUser)).toBe(false)
    expect(display.error).toHaveBeenCalledTimes(3)
  })
})
