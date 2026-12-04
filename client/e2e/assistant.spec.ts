// The AI editor's chat (P8.3) against a fake model (e2e/fakeLlm.mjs): the
// server's real resolve places the furniture. A change is shown first and
// saved only on Apply, as one undo step; Discard leaves the home as it was.
// The conversation stays across the 2D / 3D switch. What was saved is checked
// through the API (metres).
import { expect, type Page } from '@playwright/test'
import { describeLevel } from '@xplor/home'
import { test, type Api } from './fixtures'
import { waitForSave } from './plan2d'
import { openPlanIn3D, savedItems } from './scene3d'

const NOT_AVAILABLE = /The assistant is not available right now/

async function ask(page: Page, message: string) {
  const panel = page.getByRole('region', { name: 'Assistant' })
  await panel.getByRole('textbox', { name: 'Message to the assistant' }).fill(message)
  await panel.getByRole('button', { name: 'Send' }).click()
  return panel
}

// The newest answer in the conversation.
const lastAnswer = (page: Page) =>
  page
    .getByRole('region', { name: 'Assistant' })
    .getByRole('list', { name: 'Conversation' })
    .getByRole('listitem', { name: 'Assistant' })
    .last()

async function savedCount(api: Api, projectId: string, count: number) {
  await expect
    .poll(async () => (await savedItems(api, projectId)).length, { timeout: 15_000 })
    .toBe(count)
  return savedItems(api, projectId)
}

test('2D: a sofa is shown, applied as one undo step, and the chat stays in 3D', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const projectId = await api.createProject({ name: 'Assistant in 2D' })
  await api.savePlan(projectId) // living room x 0..5, bedroom x 5..8.6 (y 0..4)
  await page.goto(`/editor/${projectId}`)
  await expect(page.locator('.save-status')).toHaveText('Saved')

  const panel = await ask(page, 'add a sofa to the living room')
  await expect(lastAnswer(page)).toContainText('I added a sofa to the living room.')
  await expect(panel.getByText('Shown in the view.')).toBeVisible()
  // Only shown: nothing to save yet.
  await expect(page.locator('.save-status')).toHaveText('Saved')
  expect(await savedItems(api, projectId)).toEqual([])

  await panel.getByRole('button', { name: 'Apply' }).click()
  await expect(lastAnswer(page)).toContainText('Applied.')
  await waitForSave(page)
  const [sofa] = await savedCount(api, projectId, 1)
  expect(sofa.position.x).toBeLessThan(5)
  expect(describeLevel(await api.level(projectId)).conflicts).toEqual([])

  // One undo takes it back.
  await page.getByRole('button', { name: 'Undo' }).click()
  await savedCount(api, projectId, 0)

  // Not in the library: the server's own sentence, never the model's "I added".
  await ask(page, 'add a piano')
  await expect(lastAnswer(page)).toContainText(/piano.*furniture library/)
  await expect(panel.getByRole('button', { name: 'Apply' })).toHaveCount(0)

  // The model busy: "not available", and the editor works on.
  await ask(page, 'busy')
  await expect(lastAnswer(page)).toContainText(NOT_AVAILABLE)

  // The conversation is still there in 3D.
  await page.getByRole('button', { name: '3D' }).click()
  await expect(page.getByRole('button', { name: '3D', pressed: true })).toBeVisible()
  const conversation = page
    .getByRole('region', { name: 'Assistant' })
    .getByRole('list', { name: 'Conversation' })
  await expect(conversation.getByRole('listitem', { name: 'You' })).toHaveCount(3)

  // Only the 503 of the "busy" request.
  expect(consoleErrors.filter((e) => !e.includes('503'))).toEqual([])
})

test('3D: Discard leaves the home; suggestions open on the room; Apply adds and selects', async ({
  page,
  api,
  user: _user,
  consoleErrors,
}) => {
  const { projectId, objects, room } = await openPlanIn3D(page, api)

  const panel = await ask(page, 'add an armchair')
  await expect(lastAnswer(page)).toContainText('I added an armchair.')
  await panel.getByRole('button', { name: 'Discard' }).click()
  await expect(lastAnswer(page)).toContainText('Discarded.')
  await expect(panel.getByRole('button', { name: 'Apply' })).toHaveCount(0)

  // "Ideas for the bedroom": the suggestions panel turns to it.
  await ask(page, 'any ideas for the bedroom?')
  await expect(lastAnswer(page)).toContainText('Here are ideas for the bedroom.')
  await expect(room.locator('option:checked')).toContainText('Bedroom')

  // Nothing was saved by the discarded armchair (autosave runs 1.5 s after an edit).
  await page.waitForTimeout(2000)
  expect(await savedItems(api, projectId)).toEqual([])

  await ask(page, 'add a sofa')
  await panel.getByRole('button', { name: 'Apply' }).click()
  const [sofa] = await savedCount(api, projectId, 1)
  expect(sofa.position.x).toBeLessThan(5)
  // Selected in the object list.
  await expect(objects.getByRole('button', { name: sofa.name })).toHaveAttribute(
    'aria-pressed',
    'true',
  )

  expect(consoleErrors).toEqual([])
})
