import { expect, test } from '@playwright/test';
import { createDbServer } from '../../src/ui/server.ts';

test('database studio UI displays table list and SQL input', async ({ page }) => {
  const server = createDbServer();
  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', () => resolveListen()));
  try {
    const addr = server.address();
    if (!addr || typeof addr === 'string') {
      throw new Error('Invalid port');
    }
    await page.goto(`http://127.0.0.1:${addr.port}/`);
    await expect(page.locator('#tables-list')).toContainText('tools(1)');
    await expect(page.locator('#query-btn')).toBeVisible();
  } finally {
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
});
