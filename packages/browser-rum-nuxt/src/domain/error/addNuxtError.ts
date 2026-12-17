import type { ComponentPublicInstance } from 'vue'
import { onRumInit } from '../nuxtPlugin'
import { reportNuxtError } from './setupNuxtErrorHandling'

export function addNuxtError(error: unknown, instance: ComponentPublicInstance | null, info: string) {
  reportNuxtError((...args) => onRumInit((publicApi) => publicApi.addError(...args)), error, instance, info)
}
