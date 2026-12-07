/// <reference types="vite/client" />

import type { Directive } from 'vue'

declare module 'vue' {
  interface GlobalDirectives {
    vTableLabels: Directive<HTMLTableElement>
  }
}

export {}
