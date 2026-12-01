/** Prints only the report sheet, on A4 (landscape unless told otherwise), then puts the page back. */
export function printSheet(name: string, done: () => void, landscape = true) {
  const title = document.title
  const page = document.createElement('style')
  page.textContent = `@page { size: A4${landscape ? ' landscape' : ''}; margin: 10mm; }`
  document.head.appendChild(page)
  document.body.classList.add('printing-ticket')
  document.title = name
  let finished = false
  const restore = () => {
    if (finished) return
    finished = true
    document.title = title
    page.remove()
    document.body.classList.remove('printing-ticket')
    done()
  }
  const started = Date.now()
  window.print()
  if (Date.now() - started > 1000) return restore()
  window.addEventListener('afterprint', () => setTimeout(restore, 500), { once: true })
  setTimeout(restore, 60_000)
}
