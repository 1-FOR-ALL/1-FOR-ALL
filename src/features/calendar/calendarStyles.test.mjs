import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { Window } from 'happy-dom'

test('the 856px minimum timeline width only applies to week view', () => {
  const styles = readFileSync(new URL('./CalendarPage.css', import.meta.url), 'utf8')
  const selectors = [...styles.matchAll(/([^{}]+)\{\s*min-width:\s*856px;\s*\}/g)].map((match) => match[1].trim())
  const selector = selectors.find((value) => value.includes('.timeline-short-events'))
  assert.ok(selector)

  const window = new Window()
  try {
    window.document.body.innerHTML =
      '<div class="calendar-page"><section class="calendar-timeline"><div class="timeline-short-events"></div></section></div>'
    const row = window.document.querySelector('.timeline-short-events')
    assert.ok(row)
    assert.equal(row.matches(selector), false)
    row.parentElement.classList.add('is-week')
    assert.equal(row.matches(selector), true)
  } finally {
    window.happyDOM.close()
  }
})
