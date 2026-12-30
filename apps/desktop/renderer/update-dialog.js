/** Main-owned copy and responses; Escape is cancellation, never acceptance. */
const api = window.dshUpdateDialog
const svgNamespace = 'http://www.w3.org/2000/svg'
const main = document.querySelector('main')
const title = document.getElementById('title')
const detail = document.getElementById('detail')
const release = document.getElementById('release')
const releaseIcon = document.getElementById('release-icon')
const versionPill = document.getElementById('version-pill')
const releaseNotes = document.getElementById('release-notes')
const releaseNotesTitle = document.getElementById('release-notes-title')
const releaseNotesList = document.getElementById('release-notes-list')
const releaseGuidance = document.getElementById('release-guidance')
let view
let responding = false
function respond(index) {
  if (responding || view === undefined || view.busyButton !== undefined) return
  responding = true
  void api.respond(view.revision, index).catch(() => { responding = false })
}
function renderReleaseIcon(kind) {
  const svg = document.createElementNS(svgNamespace, 'svg')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('width', '22')
  svg.setAttribute('height', '22')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '2')
  svg.setAttribute('stroke-linecap', 'round')
  svg.setAttribute('stroke-linejoin', 'round')
  const paths = kind === 'rollback'
    ? ['M9 14 4 9l5-5', 'M4 9h10a6 6 0 0 1 0 12h-3']
    : ['M12 4v11', 'm8 11 4 4 4-4', 'M5 20h14']
  for (const d of paths) {
    const path = document.createElementNS(svgNamespace, 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  releaseIcon.replaceChildren(svg)
}
document.getElementById('close').addEventListener('click', () => { respond(view.cancelId) })
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && view !== undefined) { event.preventDefault(); respond(view.cancelId) }
  if (event.key !== 'Tab') return
  const controls = [...document.querySelectorAll('button:not(:disabled), details:not([hidden]) > summary, details[open]:not([hidden]) > pre')]
  if (controls.length === 0) { event.preventDefault(); return }
  const current = controls.indexOf(document.activeElement)
  const next = current < 0 ? (event.shiftKey ? controls.length - 1 : 0)
    : (current + (event.shiftKey ? -1 : 1) + controls.length) % controls.length
  event.preventDefault()
  controls[next].focus()
})
function render(state) {
  if (state === null) {
    responding = true
    document.body.classList.remove('visible')
    return
  }
  if (view !== undefined && state.revision <= view.revision) return
  responding = false
  view = state
  document.documentElement.lang = state.locale
  document.title = state.title
  const structured = state.release
  main.classList.toggle('release-dialog', structured !== undefined)
  if (structured === undefined) {
    main.removeAttribute('data-kind')
    title.textContent = state.message
    detail.textContent = state.detail
    detail.hidden = state.detail === ''
    versionPill.hidden = true
    versionPill.textContent = ''
    releaseIcon.hidden = true
    releaseIcon.replaceChildren()
    release.hidden = true
    main.setAttribute('aria-describedby', 'detail')
  } else {
    main.dataset.kind = structured.kind
    title.textContent = structured.title
    versionPill.textContent = `${structured.versionLabel} ${structured.version}`
    versionPill.hidden = structured.version === ''
    releaseIcon.hidden = false
    renderReleaseIcon(structured.kind)
    detail.hidden = true
    detail.textContent = ''
    release.hidden = false
    releaseNotesTitle.textContent = structured.notesTitle
    releaseNotes.hidden = structured.notes.length === 0
    releaseNotesList.replaceChildren(...structured.notes.map(line => {
      const item = document.createElement('li')
      item.textContent = line
      if (/^\s*(?:\d+[.)]\s+|[-*•]\s+|\d+、)/.test(line)) item.className = 'plain'
      return item
    }))
    releaseGuidance.textContent = structured.guidance
    releaseGuidance.hidden = structured.guidance === ''
    main.setAttribute('aria-describedby', 'release')
  }
  document.getElementById('close').disabled = state.busyButton !== undefined
  document.getElementById('close').setAttribute('aria-label', state.closeLabel)
  document.getElementById('technical-details').hidden = state.technicalDetails === ''
  document.getElementById('technical-details-label').textContent = state.technicalDetailsLabel
  document.getElementById('technical-details-content').textContent = state.technicalDetails
  document.getElementById('technical-details').open = false
  document.getElementById('actions').replaceChildren()
  for (const [index, label] of state.buttons.entries()) {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = label
    button.disabled = state.busyButton !== undefined
    if (state.busyButton === index) button.setAttribute('aria-busy', 'true')
    button.className = index === 0 ? 'primary' : 'secondary'
    button.addEventListener('click', () => { respond(index) })
    document.getElementById('actions').append(button)
  }
  main.hidden = false
  document.getElementById('dialog').scrollTop = 0
  document.body.classList.add('visible')
  document.getElementById('dialog').focus()
}
let received = false
const unsubscribe = api.subscribe(state => { received = true; render(state) })
window.addEventListener('pagehide', unsubscribe, { once: true })
void api.status().then(state => { if (!received) render(state) })
