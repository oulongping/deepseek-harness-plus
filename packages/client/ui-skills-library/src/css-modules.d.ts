/** Raw stylesheet text imported by the browser half. */
declare module '*.css?inline' {
  /** Compiled stylesheet text. */
  const css: string
  export default css
}

/** CSS Modules class maps for this package's stylesheets. */
declare module '*.module.css' {
  /** Hashed class names keyed by the local name written in the stylesheet. */
  const classes: Readonly<Record<string, string>>
  export default classes
}

declare module '*.css'
