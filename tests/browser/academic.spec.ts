import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const preview = 'http://127.0.0.1:55470';
const password = 'synthetic-calendar-password';

test('calendar and exam screens save extra reminders and show events on a mobile layout', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 850 });
  expect(
    (
      await page.request.post(`${preview}/api/auth/register`, {
        data: { name: 'Calendar browser fixture', email: `${randomUUID()}@example.test`, password },
      })
    ).status(),
  ).toBe(201);
  try {
    expect(
      (
        await page.request.put(`${preview}/api/profile`, {
          data: {
            educationLevel: 'undergraduate',
            course: 'Synthetic course',
            academicSystem: 'semester',
            subjectNames: ['Networks'],
          },
        })
      ).status(),
    ).toBe(200);
    await page.goto(`${preview}/calendar?new=exam`);
    await page.getByLabel('Event name').fill('Networks final');
    await page.getByLabel('Exam type').fill('Written');
    const start = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 16);
    await page.getByLabel('Start date and time').fill(start);
    await page.getByLabel('Location', { exact: true }).fill('Room 7');
    await page.getByLabel('New topic').fill('Routing protocols');
    await page.getByRole('button', { name: 'Add topic' }).click();
    await page.getByLabel('Reminder preset').selectOption('m60');
    await page.getByRole('button', { name: 'Add reminder' }).click();
    await page.getByLabel('Reminder preset').selectOption('custom');
    await page
      .getByLabel('Custom reminder date and time')
      .fill(new Date(Date.parse(start + 'Z') - 2 * 3600_000).toISOString().slice(0, 16));
    await page.getByRole('button', { name: 'Add reminder' }).click();
    await page.getByRole('button', { name: 'Save event' }).click();
    await expect(page.getByRole('heading', { name: 'Networks final' })).toBeVisible();
    const row = (
      await (await page.request.get(`${preview}/api/academic/events?onlyExams=true`)).json()
    ).data[0];
    expect(row.reminders).toHaveLength(3);
    await page.getByRole('button', { name: 'Draft revision plan' }).click();
    await page.getByRole('button', { name: 'Save to Study Planner' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Revision sessions saved' }),
    ).toBeVisible();
    await page.getByLabel('Calendar view').selectOption('week');
    await page.getByRole('button', { name: 'Next week' }).click();
    await page.getByLabel('Calendar view').selectOption('day');
    await page.getByRole('button', { name: 'Today', exact: true }).click();
    await page.goto(`${preview}/exams`);
    await expect(page.getByRole('button', { name: /Networks final/ })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    expect(
      (
        await new AxeBuilder({ page })
          .include('.academic-page')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze()
      ).violations,
    ).toEqual([]);
    await page.goto(`${preview}/notifications/settings`);
    await page.getByLabel('Time zone', { exact: true }).fill('Asia/Kolkata');
    await page.getByLabel('Quiet hours start').fill('22:00');
    await page.getByLabel('Quiet hours end').fill('07:00');
    await page.getByRole('button', { name: 'Save notification preferences' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Preferences saved.' })).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Asia/Kolkata');
    await page.goto(`${preview}/notifications`);
    await expect(page.getByText('Networks final', { exact: true })).toHaveCount(3);
  } finally {
    expect(
      (
        await page.request.post(`${preview}/api/privacy/delete`, {
          data: { password, confirmation: 'DELETE MY ACCOUNT' },
        })
      ).ok(),
    ).toBe(true);
  }
});

test('a simulated push displays only a generic lock-screen notification', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['notifications'], { origin: preview });
  const client = await context.newCDPSession(page);
  const registered = new Promise<string>((resolve) => {
    client.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      const row = registrations.find((item) => item.scopeURL === preview + '/' && !item.isDeleted);
      if (row) resolve(row.registrationId);
    });
  });
  await client.send('ServiceWorker.enable');
  await page.goto(preview);
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await client.send('ServiceWorker.deliverPushMessage', {
    origin: preview,
    registrationId: await registered,
    data: JSON.stringify({ reminderId: 'synthetic-fixture', title: 'Private hidden exam name' }),
  });
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const registration = await navigator.serviceWorker.ready;
        return (await registration.getNotifications({ tag: 'academic-synthetic-fixture' })).map(
          (notification) => [notification.title, notification.body],
        );
      }),
    )
    .toEqual([['SmartStudy AI', 'You have an academic reminder. Open SmartStudy to view it.']]);
});
