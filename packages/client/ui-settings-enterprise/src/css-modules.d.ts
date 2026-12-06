/** CSS Modules class maps for this package's stylesheets. */
declare module '*.module.css' {
  /** Hashed class names keyed by the local name written in the stylesheet. */
  const classes: Readonly<Record<string, string>>
  export default classes
}
