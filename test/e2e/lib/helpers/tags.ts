import { test } from '@playwright/test'

export function addTag(tag: string, value: string) {
  test.info().annotations.push({
    type: `DD_TAGS[${tag}]`,
    description: value,
  })
}
