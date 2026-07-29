import type { ObjectBuilderApi } from '../../shared/types'

declare global {
  interface Window {
    objectBuilder: ObjectBuilderApi
  }
}

export {}
