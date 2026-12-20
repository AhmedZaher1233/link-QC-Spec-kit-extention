// soft-text.ts — the non-failing wording check of the smoke automation (link-qc principle 3:
// the smoke fails on function only).
//
// Copied by the link-qc setup script into qc/automation/helpers/soft-text.ts when that file is
// missing. An existing file is never replaced: the project may adapt its copy.
//
// Use it AFTER the hard assertion of the functional outcome, for the exact wording of a label or
// a message. The text is read by the page class (Page Object Model), never located in the spec:
//
//   await expect(profilePage.savedBanner).toBeVisible();                        // function: fails the test
//   await softText(() => profilePage.savedBannerText(), 'Profile saved', 'save confirmation message');
//
// A difference never fails the test. It is reported twice:
//   - a `potential-bug` annotation on the test (Playwright HTML and JSON reports);
//   - one JSON line in reports/potential-bugs.jsonl under the automation root (or the file named
//     by the environment variable SOFT_TEXT_FILE). The link-qc `smoke-automate` step logs each
//     line as a non-functional potential bug in qc/{spec-name}/Handover.md, then deletes the file.

import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';

type Text = string | null | undefined;

export type WordingDifference = {
  at: string;
  tc: string[];
  title: string;
  file: string;
  what: string;
  expected: string;
  actual: string;
};

const clean = (value: Text): string => String(value ?? '').replace(/\s+/g, ' ').trim();

/**
 * Compares a text of the application with the wording of the specification.
 * @param actual   the text, or a function that reads it through a page class (an error while
 *                 reading is reported as a difference, never thrown)
 * @param expected the exact wording (white space is normalised), or a pattern
 * @param what     what the text is, in plain words: "save confirmation message"
 * @returns true when the wording matches
 */
export async function softText(actual: Text | (() => Text | Promise<Text>), expected: string | RegExp, what: string): Promise<boolean> {
  let shown: string;
  try {
    shown = clean(typeof actual === 'function' ? await actual() : actual);
  } catch (error) {
    shown = `(could not be read: ${clean(error instanceof Error ? error.message : String(error)).slice(0, 200)})`;
  }
  const matches = typeof expected === 'string' ? shown === clean(expected) : new RegExp(expected.source, expected.flags.replace(/[gy]/g, '')).test(shown);
  if (matches) return true;

  const wanted = typeof expected === 'string' ? clean(expected) : String(expected);
  const info = test.info();
  info.annotations.push({ type: 'potential-bug', description: `non-functional — ${what}: expected "${wanted}", the application shows "${shown}"` });

  // The automation root is the folder of the Playwright configuration (rootDir is the test folder when testDir is set).
  const root = info.config.configFile ? path.dirname(info.config.configFile) : info.config.rootDir;
  const difference: WordingDifference = {
    at: new Date().toISOString(),
    tc: [...info.title.matchAll(/\[([A-Za-z][A-Za-z0-9]*-\d+[A-Za-z]?)\]/g)].map((m) => m[1]),
    title: info.title,
    file: path.relative(root, info.file).split(path.sep).join('/'),
    what,
    expected: wanted,
    actual: shown,
  };
  try {
    const out = process.env.SOFT_TEXT_FILE ? path.resolve(process.env.SOFT_TEXT_FILE) : path.join(root, 'reports', 'potential-bugs.jsonl');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.appendFileSync(out, JSON.stringify(difference) + '\n', 'utf8');
  } catch (error) {
    // The annotation above still reports the difference; a file that cannot be written never fails a smoke test.
    info.annotations.push({ type: 'potential-bug-not-saved', description: clean(error instanceof Error ? error.message : String(error)).slice(0, 200) });
  }
  return false;
}
