import { randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import process from 'node:process';
import { expect, test, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const password = 'browser-test-password-2026';

async function register(page: Page) {
  const email = `browser-${randomUUID()}@example.test`;
  await page.goto('/register');
  await page.getByPlaceholder('Alex Student').fill('Browser Student');
  await page.getByPlaceholder('student@example.com').fill(email);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.locator('button[type=submit]').click();
  await expect(page.getByRole('heading', { name: 'Set up your academic profile' })).toBeVisible();
  return email;
}

async function fillAcademicSetup(page: Page) {
  const next = () => page.getByRole('button', { name: 'Continue', exact: true }).click();

  await page.getByRole('button', { name: /Competitive exam preparation/ }).click();
  await next();
  await page.getByPlaceholder('Enter your course or program').fill('Local Entrance Exam');
  await page.getByPlaceholder('Enter a specialization').pressSequentially('Applied Logic');
  await expect(page.getByPlaceholder('Enter a specialization')).toHaveValue('Applied Logic');
  await next();
  await next();
  await page.getByRole('searchbox', { name: 'Search suggested subjects' }).fill('reading');
  await expect(page.getByRole('button', { name: 'Reading and research' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Core concepts' })).toHaveCount(0);
  await page.getByPlaceholder('e.g. Organic chemistry').fill('Applied Mathematics');
  await page.getByRole('button', { name: 'Add subject' }).click();
  await next();
}

async function onboard(page: Page) {
  const email = await register(page);
  await fillAcademicSetup(page);
  await page.getByRole('button', { name: 'Finish setup' }).click();
  await expect(page).toHaveURL('/');
  return email;
}

function gameCard(page: Page, title: string) {
  return page.locator('.gym-game-card').filter({ has: page.getByRole('heading', { name: title }) });
}

test('standalone setup gates navigation until the server confirms the profile', async ({
  page,
}) => {
  const email = await register(page);
  const shell = page.locator('.app-shell, .sidebar, .topbar');
  const wizard = page.getByRole('heading', { name: 'Set up your academic profile' });
  await expect(shell).toHaveCount(0);
  for (const path of [
    '/',
    '/subjects',
    '/planner',
    '/settings',
    '/profile/academic',
    '/community/messages',
    '/admin',
  ]) {
    await page.goto(path);
    await expect(page).toHaveURL('/setup');
    await expect(shell).toHaveCount(0);
  }
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const theme of ['light', 'dark']) {
      await expect(wizard).toBeVisible();
      await expect(page.locator('.onboarding-layout')).toHaveClass(new RegExp(theme));
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
        .toBeLessThanOrEqual(width);
      const result = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect(
        result.violations.map(({ id, nodes }) => ({
          id,
          targets: nodes.map((node) => node.target),
        })),
      ).toEqual([]);
      await page.getByRole('button', { name: /Switch to .* theme/ }).press('Enter');
    }
  }
  await page.getByRole('button', { name: /Competitive exam preparation/ }).click();
  await page.getByRole('button', { name: 'Continue' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'What are you studying?' })).toBeFocused();
  await expect(page.locator('[aria-current=step]')).toContainText('Course');
  const course = page.getByPlaceholder('Enter your course or program');
  await course.fill('Draft Entrance Exam');
  await page.reload();
  await expect(course).toHaveValue('Draft Entrance Exam');
  await expect(shell).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/login');
  const login = async () => {
    await page.getByPlaceholder('student@example.com').fill(email);
    await page.getByPlaceholder('At least 8 characters').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  };
  await login();
  await expect(page).toHaveURL('/setup');
  await expect(wizard).toBeVisible();
  await expect(shell).toHaveCount(0);
  await fillAcademicSetup(page);

  await page.route('**/api/profile', async (route) => {
    if (route.request().method() !== 'PUT') return route.continue();
    await route.fulfill({
      status: 503,
      json: { success: false, message: 'Profile could not be saved. Try again.' },
    });
  });
  const finish = page.getByRole('button', { name: 'Finish setup' });
  await finish.click();
  await expect(page.getByRole('alert')).toHaveText('Profile could not be saved. Try again.');
  await expect(page).toHaveURL('/setup');
  await expect(shell).toHaveCount(0);
  await page.unroute('**/api/profile');

  await page.route('**/api/auth/me', async (route) => {
    await route.fulfill({ status: 503, json: { success: false } });
  });
  await finish.click();
  await expect(page.getByRole('alert')).toHaveText(
    'Your session could not be verified. Try again.',
  );
  await expect(page).toHaveURL('/setup');
  await expect(shell).toHaveCount(0);
  await page.unroute('**/api/auth/me');

  await finish.click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('button', { name: 'Open navigation' })).toBeVisible();
  await page.getByRole('button', { name: 'Open navigation' }).click();
  await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.locator('summary[aria-label^="Account for"]').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await login();
  await expect(page).toHaveURL('/');
  await page.goto('/profile');
  await page.getByRole('link', { name: 'Edit study profile' }).click();
  await expect(page).toHaveURL('/profile/academic');
  await expect(page.getByRole('heading', { name: 'Edit your academic profile' })).toBeVisible();
  for (let step = 0; step < 4; step++) await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Save profile' }).click();
  await expect(page).toHaveURL('/profile');
});

test('reconnects an existing session after temporary database unavailability', async ({ page }) => {
  await onboard(page);
  const sessionEndpoint = '**/api/auth/me';
  await page.route(sessionEndpoint, (route) =>
    route.fulfill({ status: 503, json: { success: false } }),
  );
  await page.reload();
  await expect(page.getByRole('alert')).toHaveText(/Session temporarily unavailable/);
  await page.unroute(sessionEndpoint);
  await page.getByRole('button', { name: 'Try again', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Study overview' })).toBeVisible();
});

test('onboarding and Attention Scan persist across logout and login', async ({ page }) => {
  const email = await onboard(page);
  await page.goto('/brain-gym');
  await expect(page.getByText('No saved score')).toHaveCount(4);
  await page.getByRole('button', { name: 'Hard', exact: true }).click();
  const attention = gameCard(page, 'Attention Scan');
  await attention.getByRole('button', { name: 'Play' }).click();
  const options = page.getByRole('group', { name: 'Code choices' });
  await expect(options.getByRole('button')).toHaveCount(8);
  await page.getByRole('button', { name: 'Restart scan' }).click();
  await expect(page.getByText('Round 1 of 8')).toBeVisible();
  for (let index = 0; index < 8; index++) {
    const target = await page.locator('.gym-instruction strong').innerText();
    const choice = options.getByRole('button', { name: target, exact: true });
    await choice.press('Enter');
  }
  await expect(page.getByText('Result saved to your history.')).toBeVisible();
  await page.reload();
  await expect(attention.getByText('800', { exact: true })).toBeVisible();

  await page.locator('summary[aria-label^="Account for"]').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');
  await page.getByPlaceholder('student@example.com').fill(email);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/brain-gym');
  await expect(attention.getByText('800', { exact: true })).toBeVisible();
});

test('signed-in routes fit seven widths in both themes', async ({ page }) => {
  test.setTimeout(150000);
  await onboard(page);
  await page.setViewportSize({ width: 375, height: 900 });
  await expect(page.getByRole('heading', { name: /Study overview/ })).toBeVisible();
  const menuToggle = page.locator('header.topbar [aria-controls="workspace-sidebar"]');
  const firstNavigationItem = page
    .getByRole('navigation', { name: 'Main navigation' })
    .getByRole('button')
    .first();
  await menuToggle.focus();
  for (const activation of ['Enter', 'Space']) {
    await page.keyboard.press(activation);
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(firstNavigationItem).toBeVisible();
    await expect(menuToggle).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(firstNavigationItem).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(menuToggle).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(firstNavigationItem).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menuToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(menuToggle).toBeFocused();
  }

  await page.setViewportSize({ width: 1280, height: 900 });
  const compactToggle = page.getByRole('button', { name: 'Compact navigation' });
  await compactToggle.press('Space');
  await expect(compactToggle).toHaveAttribute('aria-pressed', 'true');
  await expect(firstNavigationItem).toHaveAccessibleName('Dashboard');
  await page.reload();
  await expect(compactToggle).toHaveAttribute('aria-pressed', 'true');
  await compactToggle.press('Enter');
  await expect(compactToggle).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('link', { name: 'Skip to content' }).press('Enter');
  await expect(page.getByRole('main')).toBeFocused();
  await page.goto('/');

  const routes = [
    '/',
    '/subjects',
    '/study',
    '/planner',
    '/mood',
    '/quizzes',
    '/flashcards',
    '/brain-gym',
    '/assistant',
    '/profile',
    '/settings',
    '/profile/academic',
    '/progress',
    '/achievements',
    '/goals',
  ];
  for (const theme of ['light', 'dark']) {
    if (theme === 'dark') await page.getByRole('button', { name: 'Switch to dark theme' }).click();
    for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      for (const route of routes) {
        await page.goto(route);
        await expect(page.locator('.app-shell')).toHaveClass(new RegExp(theme));
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), {
            message: `${theme} ${width}px ${route} should fit the viewport`,
          })
          .toBe(true);
        await page.keyboard.press('Tab');
        expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('BODY');
      }
    }
    for (const route of routes) {
      await page.goto(route);
      await expect(page.locator('.app-shell')).toHaveClass(new RegExp(theme));
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze();
      expect
        .soft(
          axe.violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map(({ target, failureSummary }) => ({ target, failureSummary })),
          })),
          `${theme} accessibility check on ${route}`,
        )
        .toEqual([]);
    }
  }
});

async function practiceThreeGames(page: Page) {
  await page.goto('/brain-gym');
  const play = (name: string) => gameCard(page, name).getByRole('button', { name: 'Play' }).click();
  const saved = () => expect(page.getByText('Result saved to your history.')).toBeVisible();

  await play('Memory Match');
  await page.getByRole('button', { name: 'Restart game' }).click();
  const cards = page.locator('.memory-card');
  await expect(cards).toHaveCount(12);
  for (let first = 0; first < 12; first++) {
    if ((await cards.nth(first).getAttribute('aria-pressed')) === 'true') continue;
    for (let second = first + 1; second < 12; second++) {
      if ((await cards.nth(second).getAttribute('aria-pressed')) === 'true') continue;
      await cards.nth(first).click();
      await cards.nth(second).click();
      if ((await cards.nth(first).getAttribute('class'))?.includes('matched')) break;
      await expect(cards.nth(first)).toHaveAttribute('aria-pressed', 'false');
    }
  }
  await expect(page.getByText('All pairs found')).toBeVisible();
  await saved();
  await page.getByRole('button', { name: 'Back to Brain Gym' }).click();

  await play('Number Sequence');
  await page.getByRole('button', { name: 'Restart puzzle' }).click();
  const choices = page.getByRole('group', { name: 'Answer choices' });
  for (let round = 0; round < 5; round++) {
    const sequence = (
      await page.locator('.puzzle-sequence span:not(.puzzle-question)').allTextContents()
    ).map(Number);
    const answer = sequence.at(-1)! + sequence[1] - sequence[0];
    if (round === 0) {
      await choices
        .getByRole('button')
        .filter({ hasNotText: new RegExp(`^${answer}$`) })
        .first()
        .click();
      await expect(page.getByText(/Not quite/)).toBeVisible();
    }
    await choices.getByRole('button', { name: String(answer), exact: true }).click();
  }
  await saved();
  await page.getByRole('button', { name: 'Back to Brain Gym' }).click();

  await play('Reaction Test');
  await page.clock.install();
  await page.getByRole('button', { name: 'Start test', exact: true }).click();
  await page.getByRole('button', { name: 'Wait…' }).click();
  await expect(page.getByText(/That click was before the signal/)).toBeVisible();
  await page.getByRole('button', { name: 'Restart test' }).click();
  await page.getByRole('button', { name: 'Start test', exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
    Reflect.deleteProperty(document, 'hidden');
  });
  await expect(page.getByText('Test interrupted. Start a new attempt.')).toBeVisible();

  for (let round = 0; round < 5; round++) {
    await page
      .getByRole('button', { name: round === 0 ? 'Start test' : 'Next signal', exact: true })
      .click();
    for (
      let step = 0;
      step < 30 && !(await page.getByRole('button', { name: 'NOW', exact: true }).count());
      step++
    ) {
      await page.clock.runFor(180);
    }
    await page.clock.runFor(140);
    await page.getByRole('button', { name: 'NOW', exact: true }).click();
  }
  await expect(page.getByText('Five signals completed')).toBeVisible();
  await saved();
  await page.reload();
  for (const game of ['Memory Match', 'Number Sequence', 'Reaction Test']) {
    await expect(gameCard(page, game).getByText(/Best · Easy/)).toBeVisible();
  }
}

test('Memory Match, Number Sequence, and Reaction Test save completed games', async ({ page }) => {
  await onboard(page);
  await practiceThreeGames(page);
});

test('goals, earned XP, and private analytics persist across sessions', async ({ page }) => {
  const email = await onboard(page);
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByText('Goal saved.')).toBeVisible();
  await page.getByLabel('Period').selectOption('weekly');
  await page.getByRole('button', { name: 'Save goal' }).click();
  await expect(page.getByRole('heading', { name: 'Weekly goals' })).toBeVisible();

  await page.goto('/planner');
  await page.getByPlaceholder('e.g. Review organic chemistry').fill('Review V7 notes');
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('button', { name: 'Complete Review V7 notes' }).click();
  await expect(page.getByRole('button', { name: 'Complete Review V7 notes' })).toHaveCount(0);

  await page.goto('/progress');
  await expect(page.getByText('110 total XP · 190 XP to the next level')).toBeVisible();
  await page.getByLabel('Date range').selectOption('today');
  await expect(
    page.getByRole('region', { name: 'Selected period totals' }).getByText('110', { exact: true }),
  ).toBeVisible();
  const subjectFilter = page.getByRole('combobox', { name: 'Subject', exact: true });
  await subjectFilter.focus();
  await subjectFilter.selectOption({ label: 'Applied Mathematics' });
  await expect(subjectFilter).toBeFocused();
  await expect(
    page.getByRole('region', { name: 'Selected period totals' }).getByText('110', { exact: true }),
  ).toHaveCount(0);
  await subjectFilter.selectOption('');
  await expect(
    page.getByRole('region', { name: 'Selected period totals' }).getByText('110', { exact: true }),
  ).toBeVisible();
  await page.goto('/goals');
  await expect(page.getByText('Completed · 1 of 1')).toHaveCount(2);
  await page.goto('/achievements');
  await expect(page.getByText('1 of 13 unlocked')).toBeVisible();
  await page.reload();
  await expect(page.getByText('1 of 13 unlocked')).toBeVisible();
  await page.locator('summary[aria-label^="Account for"]').click();
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL('/login');
  await page.getByPlaceholder('student@example.com').fill(email);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByText('110 total XP · 190 XP to the next level')).toBeVisible();
  await page.context().clearCookies();
  const visitorEmail = await onboard(page);
  expect(visitorEmail).not.toBe(email);
  await page.goto('/progress');
  await expect(
    page.getByText('0 total XP · 100 XP to the next level', { exact: true }),
  ).toBeVisible();
});

test('the labeled AI fixture supports private chat and explicit artifact confirmation', async ({
  page,
}) => {
  const ownerEmail = await onboard(page);
  await page.goto('/assistant');
  await expect(page.getByText(/Test fixture provider/)).toBeVisible();
  await page.getByLabel('Import plain text').setInputFiles({
    name: 'fake.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('not a text import'),
  });
  await expect(page.getByRole('alert')).toHaveText(/Choose a UTF-8/);
  await page.getByLabel('Import plain text').setInputFiles({
    name: 'fractions.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('One half is one of two equal parts.'),
  });
  await expect(page.getByText('Selected text · fractions.txt')).toBeVisible();
  const prompt = page.getByRole('textbox', { name: 'Message', exact: true });
  await prompt.fill('Explain one half');
  await prompt.press('Enter');
  await expect(page.getByRole('button', { name: 'Copy response' })).toBeVisible();
  await expect(
    page.getByText('Test fixture response. A fraction describes equal parts of a whole.', {
      exact: true,
    }),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Regenerate response' }).click();
  await expect(page.getByRole('button', { name: 'Regenerate response' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Copy response' })).toHaveCount(1);
  await page.getByRole('button', { name: 'Edit message' }).click();
  await prompt.fill('Explain one half using a pizza');
  await prompt.press('Enter');
  await expect(page.getByRole('article', { name: 'Your message', exact: true })).toHaveText(
    /Explain one half using a pizza/,
  );
  await expect(page.getByRole('button', { name: 'Copy response' })).toHaveCount(1);
  await page.getByText('Conversation actions', { exact: true }).click();
  await page.getByRole('textbox', { name: 'Conversation title' }).fill('My fraction notes');
  await page.getByRole('button', { name: 'Rename chat' }).click();
  await expect(page.getByRole('button', { name: 'My fraction notes' })).toBeVisible();
  await page.reload();
  await page.getByRole('searchbox', { name: 'Search chats' }).fill('pizza');
  await expect(page.getByRole('button', { name: 'My fraction notes' })).toBeVisible();
  await page.getByRole('button', { name: 'My fraction notes' }).click();
  await expect(page.getByRole('button', { name: 'Copy response' })).toBeVisible();

  for (const [mode, topic, savedPage] of [
    ['quiz', 'Fractions quiz', '/quizzes'],
    ['flashcards', 'Fractions cards', '/flashcards'],
    ['plan', 'Fractions plan', '/planner'],
  ]) {
    const request =
      mode === 'quiz'
        ? 'Create 1 quiz about fractions'
        : mode === 'flashcards'
          ? 'Create 1 flashcard about fractions'
          : 'Create a 1-day study plan about fractions';
    await prompt.fill(request);
    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.getByRole('heading', { name: 'Review AI draft' })).toBeVisible();
    await page.getByRole('textbox', { name: 'Draft title' }).fill(topic);
    await page.getByRole('button', { name: 'Save selected items' }).click();
    await expect(page.getByRole('heading', { name: 'Saved AI draft' })).toBeVisible();
    await page.getByRole('link', { name: 'Open saved work' }).click();
    await expect(page).toHaveURL(savedPage);
    if (mode === 'quiz') {
      await expect(page.getByText('AI-generated quiz')).toBeVisible();
      await page.getByRole('button', { name: 'Start quiz' }).click();
      await page.getByRole('radio', { name: 'One', exact: true }).check();
      await page.getByRole('button', { name: 'Submit answers' }).click();
      await expect(page.getByRole('heading', { name: '100%' })).toBeVisible();
    }
    if (mode === 'flashcards') await expect(page.getByText('AI-generated deck')).toBeVisible();
    if (mode === 'plan')
      await expect(page.getByText('Fixture task 1', { exact: true })).toBeVisible();
    await page.goto('/assistant');
  }
  await page.context().clearCookies();
  await onboard(page);
  await page.goto('/assistant');
  await expect(page.getByText('No conversations found.')).toBeVisible();
  await page.getByText('Saved drafts', { exact: true }).click();
  await expect(page.getByText('No drafts yet.')).toBeVisible();
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByPlaceholder('student@example.com').fill(ownerEmail);
  await page.getByPlaceholder('At least 8 characters').fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page).toHaveURL('/');
  await page.goto('/assistant');
  await page.getByRole('button', { name: 'My fraction notes' }).click();
  await page.getByText('Conversation actions', { exact: true }).click();
  await page.getByRole('button', { name: 'Delete chat', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm deletion' }).click();
  await expect(page.getByRole('button', { name: 'My fraction notes' })).toHaveCount(0);
});

test('the owner eligibility form requires a checkbox and keeps hosted consent separate', async ({
  page,
}) => {
  await onboard(page);
  await page.setViewportSize({ width: 390, height: 844 });
  let attested = false;
  await page.route('**/assistant/status', (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          provider: 'compatible',
          eligible: attested,
          needsAdultAttestation: !attested,
          hostedTarget: attested ? 'Groq · fixture model · processing notice v2' : null,
          health: 'ready',
          used: 0,
          limit: 10,
        },
      },
    }),
  );
  await page.route('**/assistant/eligibility', async (route) => {
    expect(route.request().postDataJSON()).toEqual({ adult: true, password: 'synthetic-password' });
    attested = true;
    await route.fulfill({ json: { success: true, data: null } });
  });
  await page.goto('/assistant');
  const checkbox = page.getByRole('checkbox', { name: 'I confirm that I am 18 or older.' });
  await expect(checkbox).not.toBeChecked();
  await page.getByLabel('Confirm your Studora password').fill('synthetic-password');
  await page.getByRole('button', { name: 'Confirm eligibility' }).click();
  expect(attested).toBe(false);
  await checkbox.check();
  await page.getByRole('button', { name: 'Confirm eligibility' }).click();
  await expect(checkbox).toHaveCount(0);
  const consent = page.getByRole('checkbox', {
    name: 'I consent to hosted processing for this session',
  });
  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();
});

test('assistant drawer, stopped stream and Markdown remain safe on mobile', async ({ page }) => {
  await onboard(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/assistant');
  const history = page.getByRole('button', { name: 'Chat history' });
  await expect(history).toHaveAttribute('aria-expanded', 'false');
  await history.click();
  await page.getByRole('searchbox', { name: 'Search chats' }).focus();
  await page.keyboard.press('Escape');
  await expect(history).toBeFocused();
  await expect(history).toHaveAttribute('aria-expanded', 'false');
  const text = page.getByRole('textbox', { name: 'Message', exact: true });
  await text.fill('Check safe Markdown');
  let releaseRequest: () => void = () => {};
  const holdRequest = new Promise<void>((resolve) => {
    releaseRequest = resolve;
  });
  const dispatched = page.waitForRequest(
    (request) => request.method() === 'POST' && request.url().endsWith('/messages'),
  );
  await page.route('**/assistant/conversations/*/messages', async (route) => {
    await holdRequest;
    await route.abort().catch(() => undefined);
  });
  await page.getByRole('button', { name: 'Send message' }).click();
  try {
    await dispatched;
    await page.getByRole('button', { name: 'Stop generation' }).press('Space');
    await expect(page.getByRole('alert')).toHaveText(/Generation stopped/);
  } finally {
    releaseRequest();
  }
  await expect(page.getByRole('alert')).toHaveText(/Generation stopped/);
  await expect(text).toHaveValue('Check safe Markdown');
  await page.unrouteAll({ behavior: 'wait' });
  const markdown =
    '<custom-element>Literal markup</custom-element>\n\n- First\n- Second\n\n> **Important** and *emphasis*.\n\n| Tool | Use |\n| --- | --- |\n| Git | History |\n\n---\n\n[Groq docs](https://console.groq.com/docs/) and [unsafe](javascript:alert%281%29)\n\n```python\nreturn 1\n```\n\n\\[\\frac{1}{2}\\]';
  await page.route(/\/assistant\/conversations\/[^/?]+\?page=1$/, (route) =>
    route.fulfill({
      json: {
        success: true,
        data: {
          conversation: {
            id: new URL(route.request().url()).pathname.split('/').at(-1),
            title: 'Check safe Markdown',
            subjectId: null,
            updatedAt: new Date().toISOString(),
          },
          messages: [
            { id: 'user-fixture', role: 'user', text: 'Check safe Markdown' },
            { id: 'assistant-fixture', role: 'assistant', text: markdown },
          ],
          hasMore: false,
        },
      },
    }),
  );
  await page.route('**/assistant/conversations/*/messages', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: JSON.stringify({ text: markdown }) + '\n' + JSON.stringify({ done: true }) + '\n',
    }),
  );
  await page.getByRole('button', { name: 'Send message' }).click();
  const reply = page.getByRole('article', { name: 'Assistant response', exact: true });
  await expect(
    reply.getByText('<custom-element>Literal markup</custom-element>', { exact: true }),
  ).toBeVisible();
  await expect(reply.locator('custom-element')).toHaveCount(0);
  await expect(reply.getByRole('listitem')).toHaveCount(2);
  await expect(reply.getByRole('table')).toBeVisible();
  await expect(reply.locator('blockquote em')).toHaveText('emphasis');
  await expect(reply.getByRole('separator')).toBeVisible();
  await expect(reply.getByRole('link', { name: 'Groq docs' })).toHaveAttribute(
    'href',
    'https://console.groq.com/docs/',
  );
  await expect(reply.getByRole('link', { name: 'unsafe' })).toHaveCount(0);
  await expect(reply.locator('.hljs-keyword')).toHaveText('return');
  await expect(reply.getByRole('button', { name: 'Copy code' })).toBeVisible();
  await expect(reply.locator('math mfrac')).toHaveCount(1);
  for (const color of ['dark', 'light']) {
    await page.getByRole('button', { name: `Switch to ${color} theme` }).click();
    const audit = await new AxeBuilder({ page })
      .include('.chat-workspace')
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze();
    expect(
      audit.violations.map(({ id, nodes }) => ({ id, targets: nodes.map((node) => node.target) })),
    ).toEqual([]);
  }
  for (const width of [360, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
});

const communityApi = 'http://127.0.0.1:55468/api';

async function enableCommunity(page: Page, name: string, moderator = false) {
  const identity = await page.request.get(`${communityApi}/auth/me`);
  const userId = (await identity.json()).data.id as string;
  const env = { ...process.env, VERIFIED_ADULT: 'yes' };
  if (!env.DATABASE_URL || !new URL(env.DATABASE_URL).pathname.endsWith('_test'))
    throw new Error('Use an isolated browser test database.');
  execFileSync(
    process.execPath,
    ['scripts/community-access.mjs', moderator ? 'grant-moderator' : 'grant-adult', userId],
    { env, stdio: 'pipe' },
  );
  await page.goto('/community');
  await page
    .getByLabel('Username', { exact: true })
    .fill(`${name.toLowerCase().split(' ')[0]}_${randomUUID().slice(0, 8)}`);
  await page.getByLabel('Community display name').fill(name);
  for (const label of [
    'Appear in student search',
    'Allow friend requests',
    'Allow messages from friends',
    'Allow group and shared study invitations',
    'Allow challenge invitations',
    'Participate in opt-in XP rankings',
  ]) {
    await page.getByLabel(label).check();
  }
  await page.getByRole('button', { name: 'Save community preferences' }).click();
  await expect(page.getByRole('navigation', { name: 'Community pages' })).toBeVisible();
  return userId;
}

test('eligible students collaborate privately and a moderator can review a report', async ({
  browser,
  page,
}) => {
  test.setTimeout(150000);
  const b = await browser.newContext().then((context) => context.newPage());
  const c = await browser.newContext().then((context) => context.newPage());
  const m = await browser.newContext().then((context) => context.newPage());
  try {
    const prefix = randomUUID().slice(0, 6);
    const host = `Atlas ${prefix}`;
    const guest = `Sage ${prefix}`;
    await onboard(page);
    await onboard(b);
    await onboard(c);
    await onboard(m);
    await c.goto('/community');
    await expect(c.getByRole('heading', { name: 'Community access is restricted' })).toBeVisible();
    await enableCommunity(page, host);
    const guestId = await enableCommunity(b, guest);
    await enableCommunity(c, `Unrelated ${prefix}`);
    await enableCommunity(m, `Moderator ${prefix}`, true);

    await page.goto('/community/friends');
    await page.getByRole('textbox', { name: /Search by name/ }).fill(guest);
    await page.getByRole('button', { name: 'Search students' }).click();
    await page.getByRole('button', { name: 'Send friend request' }).click();
    await b.goto('/community/notifications');
    await expect(b.getByRole('link', { name: 'New friend request' })).toBeVisible();
    await b.getByRole('button', { name: 'Mark as read', exact: true }).click();
    await expect(b.getByText(/^Read ·/)).toBeVisible();
    await b.goto('/community/friends');
    await b.getByRole('combobox', { name: /^Show/ }).selectOption('PENDING');
    await b.getByRole('button', { name: 'Accept friend request' }).click();

    await page.goto('/community/friends');
    await page.getByRole('link', { name: 'Open messages' }).click();
    await page.getByRole('button', { name: 'Start private conversation' }).click();
    await page
      .getByLabel('Message', { exact: true })
      .fill('<script>vector</script> '.concat('unbroken'.repeat(100)));
    await page.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(page.getByText(/^<script>vector/)).toBeVisible();
    const thread = new URL(page.url()).searchParams.get('thread');
    expect(thread).toBeTruthy();
    await b.goto('/community/messages');
    await b.getByRole('link', { name: new RegExp(host) }).click();
    await expect(b.getByText(/^<script>vector/)).toBeVisible();
    await b.getByLabel('Message', { exact: true }).fill('Let’s practice vectors.');
    await b.getByRole('button', { name: 'Send message', exact: true }).click();
    await expect(b.getByText('Let’s practice vectors.')).toBeVisible();
    await page.reload();
    await expect(page.getByText('Let’s practice vectors.')).toBeVisible();
    const denied = await c.request.get(`${communityApi}/community/messages/${thread}`);
    expect(denied.status()).toBe(404);

    await page.goto('/community/groups');
    await page.getByRole('button', { name: 'New study group' }).click();
    await page.getByLabel('Group name').fill('Vector study circle');
    await page.getByLabel('Academic category').fill('Mathematics');
    await page.getByRole('button', { name: 'Create study group' }).click();
    await page.getByLabel('Group workspace view').selectOption('members');
    await page.getByLabel('Invite a friend').selectOption(guestId);
    await page.getByRole('button', { name: 'Send group invitation' }).click();
    await expect(page.getByText('Invited', { exact: true })).toBeVisible();
    const group = new URL(page.url()).searchParams.get('group');
    expect(group).toBeTruthy();
    expect((await c.request.get(`${communityApi}/community/groups/${group}`)).status()).toBe(404);
    await b.goto('/community/groups');
    await b.getByRole('button', { name: 'Accept group invitation' }).click();
    await expect(b.getByLabel('Group workspace view')).toBeVisible();
    await page.getByLabel('Group workspace view').selectOption('discussion');
    await page.getByLabel('Write a discussion post').fill('A vector has a magnitude.');
    await page.getByRole('button', { name: 'Post discussion' }).click();
    await expect(page.getByText('A vector has a magnitude.')).toBeVisible();
    await b.reload();
    await expect(b.getByText('A vector has a magnitude.')).toBeVisible();
    await b.getByRole('button', { name: 'Read or write replies' }).click();
    await b.getByLabel('Write a reply').fill('And a direction.');
    await b.getByRole('button', { name: 'Post reply' }).click();
    await expect(b.getByText('And a direction.')).toBeVisible();
    await page.getByLabel('Group workspace view').selectOption('resources');
    await page.getByLabel('Resource title').fill('Vector reference');
    await page.getByLabel('Study summary').fill('Use arrows to show direction.');
    await page.getByLabel('Share a copy of this material with group members').check();
    await page.getByRole('button', { name: 'Share study resource' }).click();
    await expect(page.getByRole('heading', { name: 'Vector reference' })).toBeVisible();
    await b.getByLabel('Group workspace view').selectOption('resources');
    await expect(b.getByText('Use arrows to show direction.')).toBeVisible();

    const quiz = await page.request.post(`${communityApi}/quizzes`, {
      data: {
        title: 'Vector Quiz',
        questions: [
          {
            questionText: 'What shows direction?',
            questionType: 'single_choice',
            options: ['Arrow', 'Circle'],
            correctAnswer: 'Arrow',
            points: 2,
          },
        ],
      },
    });
    expect(quiz.status()).toBe(201);
    await page.goto('/community/challenges');
    await page.getByRole('combobox', { name: /^Friend/ }).selectOption(guestId);
    await page.getByLabel('Your quiz').selectOption({ label: 'Vector Quiz' });
    await page.getByRole('button', { name: 'Send challenge invitation' }).click();
    await expect(page.getByText('Status · invited.', { exact: false })).toBeVisible();
    await b.goto('/community/challenges');
    await b.getByRole('link', { name: 'Open Vector Quiz' }).click();
    await b.getByRole('button', { name: 'Accept challenge' }).click();
    await b.getByRole('radio', { name: 'Arrow' }).check();
    await b.getByRole('button', { name: 'Submit challenge answers' }).click();
    await expect(b.getByText('Your score · 2/2')).toBeVisible();
    await page.reload();
    await page.getByRole('radio', { name: 'Circle' }).check();
    await page.getByRole('button', { name: 'Submit challenge answers' }).click();
    await expect(page.getByText('Your score · 0/2')).toBeVisible();
    await expect(page.getByText('Other participant’s score · 2/2')).toBeVisible();

    await page.getByRole('combobox', { name: /^Friend/ }).selectOption(guestId);
    await page.getByLabel('Challenge type').selectOption('NUMBER_SEQUENCE');
    await page.getByRole('button', { name: 'Send challenge invitation' }).click();
    await expect(page.getByText('Status · invited.', { exact: false })).toBeVisible();
    await b.goto('/community/challenges');
    await b.getByRole('link', { name: /Open Number Sequence/ }).click();
    await b.getByRole('button', { name: 'Accept challenge' }).click();
    for (const participant of [b, page]) {
      if (participant === page) await page.reload();
      const puzzles = participant
        .locator('fieldset')
        .filter({ has: participant.getByRole('radio') });
      await expect(puzzles).toHaveCount(5);
      for (let index = 0; index < 5; index++) {
        const puzzle = puzzles.nth(index);
        const values = (await puzzle.locator('legend').innerText())
          .split(',')
          .slice(0, -1)
          .map(Number);
        await puzzle
          .getByRole('radio', { name: String(values.at(-1)! + values[1] - values[0]), exact: true })
          .check();
      }
      await participant.getByRole('button', { name: 'Submit challenge answers' }).click();
      await expect(participant.getByText('Your score · 5/5')).toBeVisible();
    }
    await expect(page.getByText('Both participants earned the same score.')).toBeVisible();

    const task = await b.request.post(`${communityApi}/planner/tasks`, {
      data: { title: 'Complete vector notes' },
    });
    expect(task.status()).toBe(201);
    const taskId = (await task.json()).data.id;
    expect(
      (
        await b.request.patch(`${communityApi}/planner/tasks/${taskId}`, {
          data: { completed: true },
        })
      ).status(),
    ).toBe(200);
    await page.goto('/community/leaderboard');
    await expect(page.getByRole('cell', { name: new RegExp(guest) })).toBeVisible();

    await page.goto(`/community/leaderboard?group=${group}`);
    await expect(page.getByRole('cell', { name: new RegExp(guest) })).toBeVisible();

    await page.goto(`/community/activities?group=${group}`);
    await page.getByRole('combobox', { name: 'Group participant' }).selectOption(guestId);
    await page.getByLabel('Session topic').fill('Study vector directions');
    const start = new Date(Date.now() + 2 * 3600000);
    const localTime = new Date(start.getTime() - start.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 16);
    await page.getByLabel('Starts at (local time)').fill(localTime);
    await page.getByRole('button', { name: 'Invite to study session' }).click();
    await expect(page.getByRole('heading', { name: 'Study vector directions' })).toBeVisible();
    await b.goto(`/community/activities?group=${group}`);
    await b.getByRole('button', { name: 'Accept study session' }).click();
    await expect(b.getByText('Accepted', { exact: true })).toBeVisible();

    await b.goto('/community/friends');
    await b.getByRole('button', { name: 'Block student', exact: true }).click();
    await expect(b.getByText('No friends yet.')).toBeVisible();
    await page.goto(`/community/messages?thread=${thread}`);
    await expect(
      page.getByText('New messages are unavailable in this conversation.'),
    ).toBeVisible();
    await b.goto(`/community/messages?thread=${thread}`);
    await b.getByText('Report message', { exact: true }).click();
    await b.getByLabel('Report category').selectOption('harassment');
    await b.getByRole('button', { name: 'Send report' }).click();
    await expect(b.getByText('Report received privately.')).toBeVisible();
    expect((await c.request.get(`${communityApi}/community/moderation`)).status()).toBe(403);
    await m.goto('/community/moderation');
    await expect(m.getByRole('heading', { name: 'harassment · message' })).toBeVisible();
    await m.getByLabel('Moderation decision').selectOption('hide');
    await m.getByLabel('Review reason').fill('Hide reported browser-test content.');
    m.once('dialog', (dialog) => void dialog.accept());
    await m.getByRole('button', { name: 'Record decision' }).click();
    await expect(m.getByText('No reports with this status.')).toBeVisible();
    await b.goto('/community/reports');
    await expect(b.getByText(/^actioned ·/)).toBeVisible();

    const routes = [
      '/community',
      '/community/friends',
      `/community/messages?thread=${thread}`,
      '/community/groups',
      '/community/challenges',
      '/community/activities',
      '/community/leaderboard',
      '/community/notifications',
      '/community/privacy',
      '/community/reports',
    ];
    for (const theme of ['light', 'dark']) {
      if (theme === 'dark') await b.getByRole('button', { name: 'Switch to dark theme' }).click();
      for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
        await b.setViewportSize({ width, height: 900 });
        for (const route of routes) {
          await b.goto(route);
          await expect(b.getByRole('navigation', { name: 'Community pages' })).toBeVisible();
          await expect
            .poll(() => b.evaluate(() => document.documentElement.scrollWidth <= innerWidth), {
              message: `${theme} ${width}px ${route} overflows`,
            })
            .toBe(true);
        }
      }
      for (const route of routes) {
        await b.goto(route);
        await expect(b.getByRole('navigation', { name: 'Community pages' })).toBeVisible();
        const audit = await new AxeBuilder({ page: b })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
          .analyze();
        expect
          .soft(
            audit.violations.map(({ id, nodes }) => ({
              id,
              targets: nodes.map((node) => node.target),
            })),
            `${theme} ${route}`,
          )
          .toEqual([]);
      }
    }
  } finally {
    await Promise.all([b.context().close(), c.context().close(), m.context().close()]);
  }
});

test('public landing and information pages work with keyboard and mobile viewport', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 900 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Study smarter. Achieve more.' })).toBeVisible();
  await page.getByRole('link', { name: 'Privacy information' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Privacy information' })).toBeVisible();
  await page.getByRole('link', { name: 'Terms of use' }).press('Enter');
  await expect(page.getByRole('heading', { name: 'Use of Studora' })).toBeVisible();
  await page.getByRole('link', { name: 'Studora', exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBe(true);
  await page.getByRole('link', { name: 'Create a free account' }).click();
  await expect(page).toHaveURL('/register');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme });
    for (const route of ['/welcome', '/login', '/register', '/privacy', '/terms']) {
      await page.goto(route);
      await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeVisible();
      for (const width of [360, 390, 768, 1024, 1280, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.scrollWidth), {
            message: `${colorScheme} ${width}px ${route} should fit the viewport`,
          })
          .toBeLessThanOrEqual(width);
      }
      await page.setViewportSize({ width: 360, height: 900 });
      const axe = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      expect
        .soft(
          axe.violations.map(({ id, nodes }) => ({
            id,
            targets: nodes.map((node) => node.target),
          })),
          `${colorScheme} ${route}`,
        )
        .toEqual([]);
    }
  }
});

test('student journey saves private academic, study, and practice records across login', async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await onboard(page);
  const quizTitle = 'Student journey quiz';
  const deckTitle = 'Student journey deck';
  const api = 'http://127.0.0.1:55468/api';
  let quizId = '';
  let deckId = '';
  const notice = page.getByLabel('Action feedback').getByRole('status');

  try {
    await page.goto('/notifications/settings');
    await page.getByLabel('Time zone', { exact: true }).fill('Asia/Kolkata');
    await page.getByRole('button', { name: 'Save notification preferences' }).click();
    await expect(notice).toHaveText('Notification preferences saved.');

    await page.goto('/calendar?new=exam');
    await page.getByLabel('Event name').fill('Student journey exam');
    await page
      .getByLabel('Start date and time')
      .fill(new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 16));
    await page.getByText('Optional event details', { exact: true }).click();
    await page.getByLabel('New topic').fill('Triangles');
    await page.getByRole('button', { name: 'Add topic' }).click();
    await page.getByLabel('Reminder preset').selectOption('d1');
    await page.getByRole('button', { name: 'Add reminder' }).click();
    await page.getByLabel('Reminder preset').selectOption('m60');
    await page.getByRole('button', { name: 'Add reminder' }).click();
    await page.getByRole('button', { name: 'Save event' }).click();
    await expect(notice).toHaveText('Exam scheduled.');
    await expect(page.getByLabel('Event reminders').getByRole('listitem')).toHaveCount(2);
    if (process.env.STUDORA_AUDIT_SCREENSHOTS) {
      await page.screenshot({
        path: process.env.STUDORA_AUDIT_SCREENSHOTS + '/student-exam-saved.png',
      });
    }
    await page.getByRole('button', { name: 'Draft revision plan' }).click();
    await page.getByRole('button', { name: 'Save to Study Planner' }).click();
    await expect(
      page.getByRole('status').filter({ hasText: 'Revision sessions saved' }),
    ).toBeVisible();

    await page.goto('/calendar?new=event');
    await page.getByLabel('Event name').fill('Student journey workshop');
    await page.locator('form.academic-form').getByLabel('Category').selectOption('assignment');
    await page
      .getByLabel('Start date and time')
      .fill(new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 16));
    await page.getByRole('button', { name: 'Save event' }).click();
    await expect(notice).toHaveText('Event saved.');
    await expect(page.getByRole('heading', { name: 'Student journey workshop' })).toBeVisible();

    await page.goto('/goals');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.getByText('Goal saved.')).toBeVisible();
    await page.getByLabel('Period').selectOption('weekly');
    await page.getByRole('button', { name: 'Save goal' }).click();
    await expect(page.getByRole('heading', { name: 'Weekly goals' })).toBeVisible();
    await page.goto('/planner');
    await page.getByLabel('Task title').fill('Student journey task');
    await page.getByRole('button', { name: 'Add task', exact: true }).click();
    await expect(notice).toHaveText('Task created.');
    const complete = page.getByRole('button', { name: 'Complete Student journey task' });
    await page.route('**/api/planner/tasks/*', (route) => route.abort(), { times: 1 });
    await complete.click();
    await expect(page.getByRole('alert')).toHaveText('Task could not be updated. Try again.');
    await expect(complete).toBeEnabled();
    await complete.click();
    await expect(notice).toHaveText('Task completed.');
    if (process.env.STUDORA_AUDIT_SCREENSHOTS) {
      await page
        .getByRole('group', { name: 'Filter tasks' })
        .getByRole('button', { name: 'Completed' })
        .click();
      await page.screenshot({
        path: process.env.STUDORA_AUDIT_SCREENSHOTS + '/student-task-completed.png',
      });
    }

    await page.goto('/notes');
    await page.getByRole('button', { name: 'New note' }).click();
    await page.getByLabel('Note title').fill('Student journey note');
    await page.getByRole('textbox', { name: 'Note', exact: true }).fill('First draft.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(notice).toHaveText('Note saved.');
    await page.getByRole('button', { name: 'Edit note' }).click();
    await page.getByRole('textbox', { name: 'Note', exact: true }).fill('Updated draft.');
    await page.getByRole('button', { name: 'Save note' }).click();
    await expect(notice).toHaveText('Changes saved.');
    await page.reload();
    await expect(page.getByText('Updated draft.')).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Delete note' }).click();
    await expect(notice).toHaveText('Note deleted.');

    await page.goto('/study');
    await page.getByRole('button', { name: 'Start', exact: true }).click();
    await page.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.getByRole('button', { name: 'Resume', exact: true }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Finish session' }).click();
    await expect(notice).toHaveText('Study session saved.');

    await page.goto('/mood');
    await page
      .getByPlaceholder('Optional note about your study energy or mindset')
      .fill('Ready to study.');
    await page.getByRole('button', { name: 'Save check-in' }).click();
    await expect(page.getByText('Mood saved.')).toBeVisible();
    await page.goto('/profile');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Journey Student');
    await page.getByRole('button', { name: 'Save name' }).click();
    await expect(page.getByText('Display name updated.')).toBeVisible();
    await page.goto('/settings');
    await page.getByText('Appearance', { exact: true }).click();
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(notice).toHaveText('Color theme saved on this device.');

    await page.goto('/quizzes');
    await page.getByRole('button', { name: 'Create quiz', exact: true }).first().click();
    await page.getByLabel('Quiz title').fill(quizTitle);
    await page.getByLabel('First question').fill('Does a triangle have three sides?');
    await page.getByLabel('Question type').selectOption('true_false');
    await page.getByLabel('Correct answer').selectOption('true');

    const create = page.waitForResponse(
      (response) => response.url() === api + '/quizzes' && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Save quiz' }).click();
    const created = await create;
    expect(created.status()).toBe(201);
    quizId = (await created.json()).data.id;
    await expect(notice).toHaveText('Quiz created.');
    await page.reload();
    await expect(page.getByRole('heading', { name: quizTitle })).toBeVisible();
    await page.getByRole('button', { name: 'Start quiz' }).click();
    await page.getByRole('radio', { name: 'True', exact: true }).check();
    const submit = page.waitForResponse(api + '/quizzes/' + quizId + '/attempts');
    await page.getByRole('button', { name: 'Submit answers' }).click();
    expect((await submit).status()).toBe(201);
    await expect(notice).toHaveText('Quiz attempt saved.');
    if (process.env.STUDORA_AUDIT_SCREENSHOTS) {
      await page.screenshot({
        path: process.env.STUDORA_AUDIT_SCREENSHOTS + '/student-quiz-saved.png',
      });
    }

    await page.goto('/flashcards');
    await page.getByRole('button', { name: 'Create deck', exact: true }).first().click();
    await page.getByLabel('Deck title').fill(deckTitle);
    await page.getByLabel('Front', { exact: true }).fill('What is a triangle?');
    await page.getByLabel('Back', { exact: true }).fill('A polygon with three sides.');
    const saveDeck = page.waitForResponse(
      (response) =>
        response.url() === api + '/flashcard-decks' && response.request().method() === 'POST',
    );
    await page.getByRole('button', { name: 'Create deck', exact: true }).click();
    const deckResponse = await saveDeck;
    expect(deckResponse.status()).toBe(201);
    deckId = (await deckResponse.json()).data.id;
    await expect(notice).toHaveText('Flashcard deck created.');
    await page.getByRole('button', { name: 'Review due' }).click();
    await page.getByRole('button', { name: 'Reveal answer' }).click();
    await expect(page.getByText('A polygon with three sides.')).toBeVisible();
    await page.getByRole('button', { name: 'Good', exact: true }).click();
    await expect(notice).toHaveText('Flashcard review saved.');

    const visitor = await browser.newContext({ baseURL });
    try {
      await onboard(await visitor.newPage());
      expect((await visitor.request.get(api + '/quizzes/' + quizId)).status()).toBe(404);
      expect((await visitor.request.get(api + '/flashcard-decks/' + deckId)).status()).toBe(404);
    } finally {
      await visitor.request.post(api + '/privacy/delete', {
        data: { password, confirmation: 'DELETE MY ACCOUNT' },
      });
      await visitor.close();
    }

    await page.goto('/progress');
    await expect(page.getByText('1 day streak', { exact: false })).toBeVisible();
    await page.goto('/goals');
    await expect(page.getByText('Completed · 1 of 1')).toHaveCount(2);
    await page.goto('/achievements');
    await expect(page.getByText(/^[1-9] of 13 unlocked$/)).toBeVisible();

    await page.goto('/brain-gym');
    await gameCard(page, 'Attention Scan').getByRole('button', { name: 'Play' }).click();
    for (let round = 0; round < 8; round++) {
      const target = await page.locator('.gym-instruction strong').innerText();
      await page
        .getByRole('group', { name: 'Code choices' })
        .getByRole('button', {
          name: target,
          exact: true,
        })
        .click();
    }
    await expect(page.getByText('Result saved to your history.')).toBeVisible();
    await practiceThreeGames(page);

    await page.locator('summary[aria-label^="Account for"]').click();
    await page.getByRole('button', { name: 'Log out' }).click();
    await expect(page).toHaveURL('/login');
    await page.getByPlaceholder('student@example.com').fill(email);
    await page.getByPlaceholder('At least 8 characters').fill(password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page).toHaveURL('/');
    await page.goto('/profile');
    await expect(page.getByRole('heading', { name: 'Journey Student' })).toBeVisible();
    await page.goto('/planner');
    await page
      .getByRole('group', { name: 'Filter tasks' })
      .getByRole('button', { name: 'Completed' })
      .click();
    await expect(
      page.getByRole('button', { name: 'Mark Student journey task open' }),
    ).toBeVisible();
    await page.goto('/notifications/settings');
    await expect(page.getByLabel('Time zone', { exact: true })).toHaveValue('Asia/Kolkata');
    await page.goto('/exams');
    await expect(page.getByRole('button', { name: /Student journey exam/ })).toBeVisible();
    await page.goto('/flashcards');
    await expect(page.getByRole('heading', { name: deckTitle })).toBeVisible();
    await page.getByRole('button', { name: 'Review due' }).click();
    await expect(page.getByRole('button', { name: 'Reveal answer' })).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to decks' }).first().click();
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(notice).toHaveText('Flashcard deck deleted.');
    await page.reload();
    expect((await page.request.get(api + '/flashcard-decks/' + deckId)).status()).toBe(404);
    await expect(page.getByRole('heading', { name: deckTitle })).toHaveCount(0);

    await page.goto('/quizzes');
    await expect(page.getByRole('heading', { name: quizTitle })).toBeVisible();
    page.once('dialog', (dialog) => void dialog.accept());
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(notice).toHaveText('Quiz deleted.');
    await page.reload();
    expect((await page.request.get(api + '/quizzes/' + quizId)).status()).toBe(404);
    await expect(page.getByRole('heading', { name: quizTitle })).toHaveCount(0);
  } finally {
    await page.request.post(api + '/privacy/delete', {
      data: { password, confirmation: 'DELETE MY ACCOUNT' },
    });
  }
});
