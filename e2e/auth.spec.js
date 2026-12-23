// Authentication and route protection, against a real build + emulators.
//
// This is the one spec that exercises signing in, so it uses `signedOutTest`
// rather than the usual `test`: the latter's storageState is worker-scoped, and
// a spec cannot override a worker fixture from inside the file — nor should a
// spec about the login form arrive already logged in.
//
// It also has its own account (e2e/accounts.js), because the wrong-password
// test below earns real `auth/too-many-requests` lockouts and those should not
// land on an account another worker is relying on.

const { signedOutTest: test, expect, login, TEST_USER } = require('./fixtures');
const { SIGNED_OUT_STATE } = require('./storage-state');

test.use({ storageState: SIGNED_OUT_STATE });

test.describe('authentication', () => {
  test('sends a signed-out visitor to the login page', async ({ page }) => {
    await page.goto('/meal-plan', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
  });

  test('signs in with valid credentials and lands on this week', async ({ page }) => {
    await login(page);

    await expect(page).toHaveURL(/\/meal-plan/);
    await expect(page.getByRole('button', { name: 'Plan my week' })).toBeVisible();
  });

  test('rejects a wrong password with a readable message, not an error code', async ({ page }) => {
    await page.goto('/login', { waitUntil: 'domcontentloaded' });

    await page.getByPlaceholder('you@example.com').fill(TEST_USER.email);
    await page.getByPlaceholder('••••••••').first().fill('definitely-not-the-password');
    await page.getByRole('button', { name: 'Sign In' }).click();

    const alert = page.locator('.alert, [role="alert"]').first();
    await expect(alert).toBeVisible();
    await expect(alert).not.toContainText('auth/');
    await expect(page).toHaveURL(/\/login/);
  });

  test('keeps the session across a reload', async ({ page }) => {
    await login(page);

    await page.reload({ waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/meal-plan/);
    await expect(page.getByRole('button', { name: 'Plan my week' })).toBeVisible();
  });

  test('redirects an already signed-in user away from the login page', async ({ page }) => {
    await login(page);

    await page.goto('/login', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/meal-plan/);
  });

  // Such a session once left the app on "Loading..." for good, with no request
  // made and nothing to tap.
  test('asks to sign in when the saved session has run out and cannot renew', async ({ page }) => {
    await login(page);
    const jar = await page.context().cookies();
    const parts = jar.filter((c) => /^hive-auth(\.\d+)?$/.test(c.name));
    const value = parts
      .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }))
      .map((c) => decodeURIComponent(c.value))
      .join('');
    const session = JSON.parse(
      Buffer.from(value.replace('base64-', ''), 'base64url').toString('utf8')
    );
    const stale = Buffer.from(
      JSON.stringify({ ...session, refresh_token: '', expires_at: 1_700_000_000 })
    ).toString('base64url');
    await page.context().clearCookies();
    const { origin } = new URL(page.url());
    await page
      .context()
      .addCookies(
        `base64-${stale}`
          .match(/.{1,3000}/g)
          .map((chunk, n) => ({ name: `hive-auth.${n}`, value: chunk, url: origin }))
      );

    await page.goto('/meal-plan', { waitUntil: 'domcontentloaded' });

    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('button', { name: 'Sign In' })).toBeVisible();
  });
});
