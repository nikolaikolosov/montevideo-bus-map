/**
 * Destination picker (ux-review-001 R4 + X1).
 *
 * The panel used to answer "which way does this bus go?" with the row
 * "Variantes de recorrido: 7" — the pipeline's word for it, and nothing the
 * rider could act on. It is replaced by the headsigns the line actually serves,
 * each of which renders only the variants that get there.
 */
import { test, expect } from '@playwright/test';
import { formatPlaceName } from '../../src/utils.js';
import { openMap, renderLine, datasetHeadsigns } from './helpers.js';

const chips = (page) => page.locator('#destinationChips .destination-chip');
const renderState = (page) => page.evaluate(() => window.__mvdGetRenderState());

/**
 * The headsign of line 104 the narrowing tests pick. A fixture, not a count, so
 * it cannot follow the data on its own: when a feed retires it, the guard says
 * so up front instead of a click waiting out the timeout for a chip that cannot
 * appear — pick another of the line's headsigns ("Pocitos" went with the summer
 * timetable of 2026-12-28). direction-arrows.spec.js picks the same one.
 */
const PICK = 'Plaza Independencia';

async function expectPickInData(page) {
    expect(
        await datasetHeadsigns(page, '104'),
        `line 104 no longer carries "${PICK}" in the data`,
    ).toContain(PICK);
}

test('a selected line offers its destinations, and the old variants row is gone', async ({
    page,
}) => {
    await openMap(page, { theme: 'dark' });
    await renderLine(page, '104');

    await expect(page.locator('#destinations')).toBeVisible();
    // The "all" chip, then one per headsign the data gives line 104 — which a
    // feed update moves (7 → 6 when "Playa Malvín" went on 2026-10-09). Compared
    // as shown: the feed's "18 De Julio Y …" reads "18 de Julio y …" on the chip,
    // by a rule tests/js/utils.test.js pins.
    const headsigns = await datasetHeadsigns(page, '104');
    await expect(chips(page)).toHaveCount(headsigns.length + 1);
    const shown = (await chips(page).allTextContents()).slice(1).sort();
    expect(shown).toEqual(headsigns.map((h) => formatPlaceName(h)).sort());
    await expect(chips(page).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#statVariants')).toHaveCount(0);
});

test('picking a destination renders only the buses going there', async ({ page }) => {
    await openMap(page, { theme: 'dark' });
    await renderLine(page, '104');
    await expectPickInData(page);
    const whole = await renderState(page);

    await chips(page).filter({ hasText: PICK }).click();
    await page.waitForFunction(
        (before) => window.__mvdGetRenderState().stops < before,
        whole.stops,
    );

    const narrowed = await renderState(page);
    expect(narrowed.stops).toBeLessThan(whole.stops);
    expect(narrowed.sections).toBeGreaterThan(0); // still a route, not an empty map
    expect(page.url()).toContain(`#/linea/104/destino/${encodeURIComponent(PICK)}`);
    await expect(chips(page).filter({ hasText: PICK })).toHaveAttribute('aria-pressed', 'true');
    await expect(chips(page).first()).toHaveAttribute('aria-pressed', 'false');
});

test('the choice survives a reload and back returns to the whole line', async ({ page }) => {
    await openMap(page, { theme: 'dark' });
    await renderLine(page, '104');
    await expectPickInData(page);
    const whole = await renderState(page);

    await chips(page).filter({ hasText: PICK }).click();
    await page.waitForFunction((b) => window.__mvdGetRenderState().stops < b, whole.stops);
    const narrowed = await renderState(page);

    // A shared link has to land on the same view (R2 applies to this state too).
    await page.reload();
    await page.waitForFunction(() => window.__mvdGetRenderState().sections > 0);
    expect((await renderState(page)).stops).toBe(narrowed.stops);
    await expect(chips(page).filter({ hasText: PICK })).toHaveAttribute('aria-pressed', 'true');

    await page.goBack();
    await page.waitForFunction((w) => window.__mvdGetRenderState().stops === w, whole.stops);
    await expect(chips(page).first()).toHaveAttribute('aria-pressed', 'true');
});

test('a line with one destination offers no choice at all', async ({ page }) => {
    // L5 has a single headsign; a lone chip would imply there is something to
    // pick between.
    await openMap(page, { theme: 'dark' });
    await renderLine(page, 'L5');
    await expect(page.locator('#destinations')).toBeHidden();
});

test('the picker does not linger on views that are not a line', async ({ page }) => {
    await openMap(page, { theme: 'dark' });
    await renderLine(page, '104');
    await expect(page.locator('#destinations')).toBeVisible();

    await page.evaluate(() => {
        location.hash = '#/';
    });
    await expect(page.locator('#destinations')).toBeHidden();
});
