import { expect, test } from '@playwright/test';
import { fullTourCues } from '../src/tour';

declare global {
  interface Window {
    tourSpeech: { spoken: string[]; finish: () => void };
  }
}

test('all chapters and browser history work without page errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('One agent.');
  await expect(page.locator('canvas')).toBeVisible();
  for (let index = 0; index < 8; index++) await page.getByRole('button', { name: 'Next chapter', exact: true }).click();
  await expect(page).toHaveURL(/#read-the-failure$/);
  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Configure each layer.');
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Find the boundary.');
  expect(errors).toEqual([]);
});

test('every chapter uses an on-map step console with an inspectable moving artifact', async ({ page }) => {
  const chapters = ['the-big-picture', 'inside-the-sandbox', 'the-token-window', 'tools-and-toolboxes', 'whose-permissions', 'seeing-the-agent', 'make-it-real', 'read-the-failure'];
  for (const slug of chapters) {
    await page.goto(`/#${slug}`);
    const map = page.getByRole('region', { name: 'Interactive agent architecture', exact: true });
    const consoleRegion = map.getByRole('region', { name: 'Chapter system map simulator', exact: true });
    await expect(consoleRegion.getByRole('status', { name: 'Chapter map status', exact: true })).toBeVisible();
    const next = consoleRegion.getByRole('button', { name: 'Next chapter map step', exact: true });
    await next.click();
    await expect(consoleRegion.locator('.endpoint-map-artifact')).toContainText('·');
    await expect(consoleRegion.getByRole('button', { name: /Chapter map step 2:/ })).toHaveAttribute('aria-current', 'step');
  }
});

test('full narrated tour starts, pauses, and advances through its path cues', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Run narrated tour', exact: true }).click();
  const tour = page.getByRole('region', { name: 'Full narrated presentation run', exact: true });
  await expect(tour).toBeVisible();
  await expect(tour).toContainText('FULL PATH RUN / 1 OF');
  await tour.getByRole('button', { name: 'Mute narration', exact: true }).click();
  await tour.getByRole('button', { name: 'Pause run', exact: true }).click();
  await tour.getByRole('button', { name: 'Next tour step', exact: true }).click();
  await expect(tour).toContainText('FULL PATH RUN / 2 OF');
  await expect(tour).toContainText('Complete hosted-agent overview');
  await tour.getByRole('button', { name: 'Close narrated run', exact: true }).click();
  await expect(tour).toHaveCount(0);
});

test('narration completion advances exactly once even if the speech engine fires twice', async ({ page }) => {
  await page.addInitScript(() => {
    let utteranceCount = 0;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        cancel: () => undefined,
        speak: (utterance: SpeechSynthesisUtterance) => {
          utteranceCount += 1;
          if (utteranceCount === 1) {
            setTimeout(() => {
              utterance.onend?.(new SpeechSynthesisEvent('end', { utterance }));
              utterance.onend?.(new SpeechSynthesisEvent('end', { utterance }));
            }, 50);
          }
        },
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Run narrated tour', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Full narrated presentation run' })).toContainText('FULL PATH RUN / 2 OF');
  await page.waitForTimeout(300);
  await expect(page.getByRole('region', { name: 'Full narrated presentation run' })).toContainText('FULL PATH RUN / 2 OF');
});

test('the entire spoken story matches captions through chapter and scenario transitions', async ({ page }) => {
  await page.addInitScript(() => {
    const spoken: string[] = [];
    let active: SpeechSynthesisUtterance | undefined;
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => [],
        cancel: () => { active = undefined; },
        speak: (utterance: SpeechSynthesisUtterance) => {
          active = utterance;
          spoken.push(utterance.text);
        },
      },
    });
    Object.defineProperty(window, 'tourSpeech', {
      value: {
        spoken,
        finish: () => {
          if (!active) throw new Error('No narration is active.');
          active.onend?.(new SpeechSynthesisEvent('end', { utterance: active }));
        },
      },
    });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Run narrated tour', exact: true }).click();
  const tour = page.getByRole('region', { name: 'Full narrated presentation run', exact: true });
  const speechState = () => page.evaluate(() => window.tourSpeech.spoken);
  for (const [index, cue] of fullTourCues.entries()) {
    await expect(tour.locator('.tour-caption')).toHaveText(cue.narration);
    await expect.poll(async () => (await speechState()).length).toBe(index + 1);
    expect((await speechState())[index]).toBe(cue.narration);
    const map = page.getByRole('region', { name: 'Interactive agent architecture', exact: true });
    await expect(map.getByRole('status', { name: cue.chapter === 1 ? 'Map request status' : 'Chapter map status', exact: true })).toContainText(cue.title);
    await page.evaluate(() => window.tourSpeech.finish());
  }
  await expect(tour.getByRole('button', { name: 'Resume run', exact: true })).toBeVisible();
  expect(await speechState()).toEqual(fullTourCues.map((cue) => cue.narration));
});

test('auth comparator keeps client consent, audience, and roles independent', async ({ page }) => {
  await page.goto('/#two-ways-in');
  await page.getByLabel('Matching audience').uncheck();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Wrong audience');
  await page.getByLabel('Matching audience').check();
  await page.getByLabel('Interaction role').uncheck();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Interaction role missing');
  await page.getByRole('button', { name: 'AgentBlueprint ↗', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Endpoint checks aligned');
  await page.getByLabel('Client allowlisted').uncheck();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Client rejected');
  await page.getByLabel('Client allowlisted').check();
  await page.getByLabel('Client consent / preauthorization').uncheck();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Token acquisition blocked');
  await page.getByLabel('App-only caller').check();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Endpoint only');
});

test('paired comparison stays visible and synchronizes with the existing simulator', async ({ page }) => {
  await page.goto('/#two-ways-in');
  const comparison = page.getByRole('region', { name: 'Two gates, side by side.' });
  const row = comparison.getByRole('region', { name: 'Caller authorization', exact: true });
  const cells = row.locator('.access-pair > div');
  const first = await cells.nth(0).boundingBox();
  const second = await cells.nth(1).boundingBox();
  expect(first).not.toBeNull();
  expect(second).not.toBeNull();
  expect(first!.y).toBe(second!.y);
  expect(first!.x + first!.width).toBeLessThan(second!.x);
  await expect(cells.nth(0)).toContainText('Foundry Agent Consumer');
  await expect(cells.nth(1)).toContainText('No Foundry role is required');
  await comparison.getByRole('button', { name: 'Inspect AgentBlueprint in simulator' }).click();
  await expect(page.getByRole('button', { name: 'AgentBlueprint ↗', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'AzureRbac', exact: true }).click();
  await expect(comparison.getByRole('button', { name: 'Inspect AzureRbac in simulator' })).toHaveAttribute('aria-pressed', 'true');
});

test('guided request advances in sync with paired explanations and filters matching reference rows', async ({ page }) => {
  await page.goto('/#two-ways-in');
  await page.getByText('Detailed step explanations', { exact: true }).click();
  const guide = page.getByRole('region', { name: 'Guided endpoint walkthrough', exact: true });
  const paired = page.getByRole('region', { name: 'Side-by-side walkthrough', exact: true });
  await expect(guide.getByRole('button', { name: 'Step 1: Prepare client', exact: true })).toHaveAttribute('aria-current', 'step');
  for (const title of ['Acquire token', 'Validate token', 'Authorize caller', 'Enter sandbox']) {
    await guide.getByRole('button', { name: 'Next step', exact: true }).click();
    await expect(guide.getByRole('heading', { name: title, exact: true })).toBeVisible();
    await expect(paired.getByRole('heading', { name: title, exact: true })).toBeVisible();
  }
  await expect(guide.getByRole('button', { name: 'Next step', exact: true })).toBeDisabled();
  await expect(guide).toContainText('x-agent-user-id + x-agent-foundry-call-id');
  await page.getByLabel('Show only this step’s comparison rows').check();
  await expect(page.getByRole('region', { name: 'A365 observability', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Caller authorization', exact: true })).toHaveCount(0);
  await paired.getByRole('button', { name: 'Step 4: Authorize caller', exact: true }).click();
  await expect(guide.getByRole('heading', { name: 'Authorize caller', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Caller authorization', exact: true })).toBeVisible();
  await expect(page.getByRole('region', { name: 'A365 observability', exact: true })).toHaveCount(0);
});

test('guided failures block forward progress and fixes do not skip or bypass another broken check', async ({ page }) => {
  await page.goto('/#two-ways-in');
  await page.getByText('Detailed step explanations', { exact: true }).click();
  const guide = page.getByRole('region', { name: 'Guided endpoint walkthrough', exact: true });
  await guide.getByText('Try a failure or app-only request', { exact: true }).click();
  await guide.getByRole('button', { name: 'Missing role', exact: true }).click();
  await expect(guide.getByRole('heading', { name: 'Authorize caller', exact: true })).toBeVisible();
  await expect(guide).toContainText('Interaction role missing');
  await expect(guide.getByRole('button', { name: 'Step 5: Enter sandbox', exact: true })).toBeDisabled();
  await page.getByLabel('Matching audience').uncheck();
  await page.getByLabel('Client consent / preauthorization').uncheck();
  await expect(guide.getByRole('heading', { name: 'Acquire token', exact: true })).toBeVisible();
  await expect(guide.getByRole('button', { name: 'Step 3: Validate token', exact: true })).toBeDisabled();
  await guide.getByRole('button', { name: 'Apply simulated fix', exact: true }).click();
  await expect(guide.getByRole('button', { name: 'Next step', exact: true })).toBeFocused();
  await expect(guide.getByRole('heading', { name: 'Acquire token', exact: true })).toBeVisible();
  await guide.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(guide).toContainText('Wrong audience');
  await guide.getByRole('button', { name: 'Apply simulated fix', exact: true }).click();
  await guide.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(guide).toContainText('Interaction role missing');
  await guide.getByRole('button', { name: 'Apply simulated fix', exact: true }).click();
  await guide.getByRole('button', { name: 'Next step', exact: true }).click();
  await expect(guide.getByRole('heading', { name: 'Enter sandbox', exact: true })).toBeVisible();
});

test('paired experiments explain divergent gates, app-only limits, and reset the same shared state', async ({ page }) => {
  await page.goto('/#two-ways-in');
  const paired = page.getByRole('region', { name: 'Side-by-side walkthrough', exact: true });
  await paired.getByText('Try a failure or app-only request', { exact: true }).click();
  await paired.getByRole('button', { name: 'Missing role', exact: true }).click();
  await expect(paired.getByRole('article', { name: 'AzureRbac step explanation', exact: true })).toContainText('Blocked');
  await expect(paired.getByRole('article', { name: 'AgentBlueprint step explanation', exact: true })).toContainText('Aligned');
  await page.getByRole('button', { name: 'Inspect AgentBlueprint in simulator', exact: true }).click();
  await paired.getByRole('button', { name: 'Rejected client', exact: true }).click();
  await expect(paired.getByRole('article', { name: 'AgentBlueprint step explanation', exact: true })).toContainText('Client rejected');
  await paired.getByRole('button', { name: 'Apply simulated fix', exact: true }).click();
  await expect(page.getByLabel('Client allowlisted')).toBeChecked();
  await paired.getByRole('button', { name: 'App-only caller', exact: true }).click();
  await expect(page.getByLabel('App-only caller', { exact: true })).toBeChecked();
  await expect(paired).toContainText('No signed-in user context');
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Endpoint only');
  await paired.getByRole('button', { name: 'Reset walkthrough', exact: true }).click();
  await expect(page.getByLabel('App-only caller', { exact: true })).not.toBeChecked();
  await expect(paired.getByRole('button', { name: 'Step 1: Prepare client', exact: true })).toHaveAttribute('aria-current', 'step');
  await expect(page.getByRole('button', { name: 'AgentBlueprint ↗', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('system map shows Entra issuance and animates the actual token marker in 3D', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/#two-ways-in');
  const map = page.getByRole('region', { name: 'Interactive agent architecture', exact: true });
  await expect(map.locator('canvas')).toBeVisible();
  for (const name of ['Microsoft Entra', 'AzureRbac gate', 'AgentBlueprint gate', 'Hosted sandbox']) {
    await expect(map.getByRole('button', { name: `Inspect ${name} on system map`, exact: true })).toBeVisible();
  }
  await map.getByRole('button', { name: 'Inspect Microsoft Entra on system map', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Map request status', exact: true })).toContainText('Acquire token');
  const token = map.getByRole('img', { name: 'Foundry token: DELEGATED USER', exact: true });
  await expect(token).toHaveAttribute('style', /translate/);
  const initial = await token.getAttribute('style');
  await map.getByRole('button', { name: 'Trace flow', exact: true }).click();
  await expect(token).not.toHaveAttribute('style', initial!);
  const moving = await token.getAttribute('style');
  await expect(token).not.toHaveAttribute('style', moving!);
  await map.getByRole('button', { name: 'Pause flow', exact: true }).click();
  expect(errors).toEqual([]);
});

test('map failures stop at their service and clicking a gate updates the rendered branch', async ({ page }) => {
  await page.goto('/#two-ways-in');
  const map = page.getByRole('region', { name: 'Interactive agent architecture', exact: true });
  await map.getByRole('combobox', { name: 'Inject an experiment' }).selectOption('consent');
  await expect(map.getByRole('button', { name: 'Inspect Microsoft Entra on system map', exact: true })).toContainText('STOP / CONSENT MISSING');
  await expect(map.getByRole('img', { name: 'Token request: NO TOKEN ISSUED', exact: true })).toBeVisible();
  await expect(map.getByRole('button', { name: 'Next map step', exact: true })).toBeDisabled();
  await map.getByRole('button', { name: 'Repair on map', exact: true }).click();
  await expect(map.getByRole('button', { name: 'Next map step', exact: true })).toBeFocused();
  await map.getByRole('button', { name: 'Inspect AgentBlueprint gate on system map', exact: true }).click();
  await expect(map.getByRole('button', { name: 'Map AgentBlueprint', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await map.getByRole('combobox', { name: 'Inject an experiment' }).selectOption('authorization');
  await expect(map.getByRole('button', { name: 'Inspect AgentBlueprint gate on system map', exact: true })).toContainText('STOP / CLIENT REJECTED');
  await expect(map.getByRole('button', { name: 'Inspect AzureRbac gate on system map', exact: true })).not.toHaveClass(/is-blocked/);
  await map.getByRole('button', { name: '2D view', exact: true }).click();
  await expect(map.locator('[data-connection="endpoint-blueprint"]')).toHaveAttribute('data-active', 'true');
  await expect(map.locator('[data-connection="endpoint-rbac"]')).toHaveAttribute('data-active', 'false');
  await expect(map.locator('.endpoint-flat-stop')).toBeVisible();
  await map.getByRole('button', { name: 'Repair on map', exact: true }).click();
  await expect(map.locator('.endpoint-flat-stop')).toHaveCount(0);
});

test('sandbox map edge carries context instead of bearer tokens, including app-only and reduced motion', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/#two-ways-in');
  const map = page.getByRole('region', { name: 'Interactive agent architecture', exact: true });
  await map.getByRole('button', { name: 'Map step 5: Enter sandbox', exact: true }).click();
  await expect(map.getByRole('button', { name: 'Inspect AzureRbac gate on system map', exact: true })).toContainText('CALLER BEARER STOPS');
  await expect(map.getByRole('img', { name: 'Call context: NO CALLER BEARER', exact: true })).toBeVisible();
  await expect(map.getByRole('img', { name: /Foundry token|Blueprint token/ })).toHaveCount(0);
  await expect(map.getByRole('button', { name: 'Reduced motion', exact: true })).toBeDisabled();
  await map.getByRole('combobox', { name: 'Inject an experiment' }).selectOption('app-only');
  await expect(map.getByRole('button', { name: 'Inspect Hosted sandbox on system map', exact: true })).toContainText('NO SIGNED-IN USER');
  await expect(map.getByRole('status', { name: 'Map request status', exact: true })).toContainText('Work IQ turn can still fail');
});

test('comparison tabs support keyboard selection without changing chapters', async ({ page }) => {
  await page.goto('/#two-ways-in');
  await page.getByRole('tab', { name: 'Compare', exact: true }).focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('tab', { name: 'Configure', exact: true })).toBeFocused();
  await expect(page.getByRole('tabpanel', { name: 'Configure', exact: true })).toBeVisible();
  await page.keyboard.press('End');
  await expect(page.getByRole('tab', { name: 'Python', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.getByRole('tab', { name: 'Compare', exact: true })).toBeFocused();
  await expect(page).toHaveURL(/#two-ways-in$/);
});

test('configuration separates owners and explains destructive updates and empty lists', async ({ page }) => {
  await page.goto('/#two-ways-in');
  await page.getByRole('tab', { name: 'Configure', exact: true }).click();
  await expect(page.getByRole('article', { name: 'AzureRbac configuration', exact: true })).toContainText('Azure role assignment');
  await expect(page.getByRole('article', { name: 'AgentBlueprint configuration', exact: true })).toContainText('Entra / agent blueprint');
  const panel = page.getByRole('tabpanel', { name: 'Configure', exact: true });
  await expect(panel).toContainText('replaces the entire array');
  await panel.getByText('AgentBlueprint validation rules: omitted/null versus empty', { exact: true }).click();
  const clients = panel.locator('.access-rules section').filter({ has: page.getByRole('heading', { name: 'allowed_clients', exact: true }) });
  await expect(clients).toContainText('No extra delegated-client restriction. App-only access is denied.');
  await expect(clients).toContainText('Empty []: Blocks all requests.');
  const scopes = panel.locator('.access-rules section').filter({ has: page.getByRole('heading', { name: 'required_scopes', exact: true }) });
  await expect(scopes).toContainText('Empty []: Invalid configuration.');
  const entry = JSON.parse(await page.getByLabel('AgentBlueprint scheme entry (JSON)', { exact: true }).innerText());
  expect(entry.token_validation_rules.required_scopes).toEqual(['access_agent']);
  expect(entry.token_validation_rules.allowed_clients).toEqual(['<client-application-id>']);
});

test('Python callers copy complete scope-specific code and retain app-only and management caveats', async ({ page }) => {
  await page.addInitScript(() => {
    let copied = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => { copied = value; },
      readText: async () => copied,
    } });
  });
  await page.goto('/#two-ways-in');
  await page.getByRole('tab', { name: 'Python', exact: true }).click();
  for (const scheme of ['AzureRbac', 'AgentBlueprint']) {
    const label = `${scheme} delegated Python`;
    const code = await page.getByLabel(label, { exact: true }).innerText();
    expect(code).toContain('from azure.identity import InteractiveBrowserCredential, get_bearer_token_provider');
    expect(code).toContain('base_url=os.environ["AGENT_OPENAI_BASE_URL"]');
    expect(code).toContain('oauth_consent_request');
    await page.getByRole('button', { name: `Copy ${label}`, exact: true }).click();
    await expect(page.getByRole('status', { name: `${label} copy result` })).toHaveText(`${label} copied.`);
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  }
  await expect(page.getByLabel('AgentBlueprint delegated Python', { exact: true }).locator('mark')).toHaveText('scope = os.environ["AGENT_BLUEPRINT_SCOPE"]');
  await page.getByText('Read-only operator inspection / management access', { exact: true }).click();
  await expect(page.getByLabel('Operator inspection Python', { exact: true })).toContainText('project.agents.get');
  await page.getByText('App-only endpoint access / advanced, not user delegation', { exact: true }).click();
  await expect(page.getByRole('article', { name: 'AgentBlueprint app-only access', exact: true })).toContainText('nonempty allowed_clients');
  await expect(page.locator('.access-advanced')).toContainText('reject the turn before responding');
});

test('copy errors are reported and the original code remains selectable', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new DOMException('Clipboard access denied', 'NotAllowedError'); },
    } });
  });
  await page.goto('/#two-ways-in');
  await page.getByRole('tab', { name: 'Python', exact: true }).click();
  await page.getByRole('button', { name: 'Copy AzureRbac delegated Python', exact: true }).click();
  await expect(page.getByRole('alert', { name: 'AzureRbac delegated Python copy result' })).toHaveText('Copy failed. Select and copy the code manually.');
  await expect(page.getByLabel('AzureRbac delegated Python', { exact: true })).toContainText('https://ai.azure.com/.default');
});

test('mobile comparison pairs each row and has no overflow in any view or expanded code', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto('/#two-ways-in');
  const cells = page.getByRole('region', { name: 'Caller authorization', exact: true }).locator('.access-pair > div');
  await expect(cells.nth(0).locator('.access-mobile-label')).toBeVisible();
  await expect(cells.nth(1).locator('.access-mobile-label')).toBeVisible();
  const first = await cells.nth(0).boundingBox();
  const second = await cells.nth(1).boundingBox();
  expect(second!.y).toBeGreaterThanOrEqual(first!.y + first!.height);
  for (const view of ['Compare', 'Configure', 'Python']) {
    await page.getByRole('tab', { name: view, exact: true }).click();
    if (view === 'Configure') await page.getByText('AgentBlueprint validation rules: omitted/null versus empty', { exact: true }).click();
    if (view === 'Python') await page.getByText('Read-only operator inspection / management access', { exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  }
  await page.getByRole('tab', { name: 'Compare', exact: true }).click();
  const guide = page.getByRole('region', { name: 'Side-by-side walkthrough', exact: true });
  await guide.getByRole('button', { name: 'Step 3: Validate token', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(guide.getByRole('heading', { name: 'Validate token', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByText('App-only endpoint access / advanced, not user delegation', { exact: true }).click();
  await expect(page.getByLabel('AgentBlueprint workload Python', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('delegation rejects an incompatible scheme and missing caller context', async ({ page }) => {
  await page.goto('/#whose-permissions');
  await page.getByRole('button', { name: 'Agent OBO ↗', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Unsupported combination');
  await page.getByRole('button', { name: 'AgentBlueprint', exact: true }).click();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Delegation prerequisites aligned');
  await page.getByLabel('Current call ID').uncheck();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Caller context missing');
});

test('A365 follows the Foundry grant path and distinguishes ingestion from Activity', async ({ page }) => {
  await page.goto('/#seeing-the-agent');
  await expect(page.getByText('For this Foundry sample, explicitly grant', { exact: false })).toBeVisible();
  await page.getByRole('combobox').selectOption('permission');
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Permission rejection');
  await page.getByRole('combobox').selectOption('root');
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Child spans, no visible run');
  await page.getByRole('combobox').selectOption('payload');
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Privacy / conformance gap');
});

test('sources dialog traps focus, closes with Escape, and restores trigger focus', async ({ page }) => {
  await page.goto('/');
  const trigger = page.getByRole('button', { name: /Sources & evidence/ });
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Architect: agent.py' })).toHaveAttribute('href', /45984170f143/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await expect(trigger).toBeFocused();
});

test('2D view, keyboard chapters, and component inspector remain usable', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '2D view', exact: true }).click();
  await page.getByRole('button', { name: /Token service OUTSIDE THE SANDBOX/ }).click();
  await expect(page.getByRole('region', { name: 'Token service details' })).toBeVisible();
  await page.getByRole('button', { name: 'Close component details' }).click();
  await page.locator('h1').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page).toHaveURL(/#two-ways-in$/);
  await page.keyboard.press('End');
  await expect(page).toHaveURL(/#read-the-failure$/);
});

test('narrow screen has no horizontal overflow and keeps controls reachable', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#the-token-window');
  await page.getByRole('button', { name: 'Agent 365', exact: true }).click();
  await expect(page.locator('.token-card')).toContainText('9b975845-388f-4429-889e-eab1ef63949c');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Next chapter', exact: true }).click();
  await expect(page).toHaveURL(/#tools-and-toolboxes$/);
  await expect(page.getByRole('heading', { level: 1 })).toBeInViewport();
});

test('compact chapter headers leave the system map most of the opening screen', async ({ page }) => {
  const slugs = ['the-big-picture', 'two-ways-in', 'inside-the-sandbox', 'the-token-window', 'tools-and-toolboxes', 'whose-permissions', 'seeing-the-agent', 'make-it-real', 'read-the-failure'];
  for (const viewport of [{ width: 1440, height: 900 }, { width: 1024, height: 768 }, { width: 360, height: 800 }]) {
    await page.setViewportSize(viewport);
    for (const slug of slugs) {
      await page.goto(`/#${slug}`);
      const intro = await page.locator('.chapter-intro').boundingBox();
      const map = await page.locator('.endpoint-map-visual').boundingBox();
      if (!intro || !map) throw new Error(`Missing chapter header or map for ${slug}`);
      expect(intro.height, `${slug} header at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width < 700 ? 210 : 130);
      expect(map.y, `${slug} map position at ${viewport.width}px`).toBeLessThanOrEqual(viewport.width < 700 ? 370 : 280);
      expect(map.height, `${slug} map height at ${viewport.width}px`).toBeGreaterThanOrEqual(520);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.locator('.intro-copy > p')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    }
  }
});

test('reduced motion disables flow animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Reduced motion', exact: true })).toBeDisabled();
});

test('3D explore supports orbit and reset without losing the accessible labels', async ({ page }) => {
  await page.goto('/');
  const label = page.getByRole('button', { name: /Caller HUMAN/ });
  await expect(label).toBeVisible();
  await page.getByRole('button', { name: 'Explore 3D', exact: true }).click();
  const initial = await label.getAttribute('style');
  const box = await page.locator('canvas').boundingBox();
  if (!box) throw new Error('Architecture canvas is missing');
  await page.mouse.move(box.x + 100, box.y + box.height - 70);
  await page.mouse.down();
  await page.mouse.move(box.x + 180, box.y + box.height - 100, { steps: 10 });
  await page.mouse.up();
  await expect(label).not.toHaveAttribute('style', initial!);
  await page.getByRole('button', { name: 'Reset architecture view' }).click();
  await expect(label).toHaveAttribute('style', initial!);
});

test('runtime token service rejects an unrelated identity selection', async ({ page }) => {
  await page.goto('/#the-token-window');
  await page.getByLabel('Try an unrelated identity client ID').check();
  await expect(page.getByRole('status', { name: 'Simulation result' })).toContainText('Identity selection rejected');
});

test('unavailable WebGL exposes the complete 2D fallback', async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
      if (String(args[0]).startsWith('webgl')) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await page.goto('/');
  await expect(page.getByText('3D is unavailable.', { exact: false })).toBeVisible();
  await expect(page.getByRole('button', { name: /Work IQ DELEGATED USER ACCESS/ })).toBeVisible();
  await page.getByRole('button', { name: 'Next chapter', exact: true }).click();
  await expect(page.getByRole('group', { name: 'Endpoint authorization map', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Inspect Microsoft Entra on system map', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Foundry token: DELEGATED USER', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Inspect AgentBlueprint gate on system map', exact: true })).toBeVisible();
});
