import { describe, expect, it } from 'vitest';
import { isStatusName, isStatusSelector } from './status.js';

describe('isStatusName', () => {
  it.each(['--danger', '--bs-danger-rgb', '--sl-color-danger-600', '--chakra-colors-fg-error', '--el-color-warning-light-3', '--color-success', '--info'])(
    '%s names a status',
    (name) => expect(isStatusName(name)).toBe(true),
  );
  it.each(['--primary', '--sl-color-red-600', '--bs-red', '--alert-bg', '--muted', '--chart-1'])('%s does not', (name) =>
    expect(isStatusName(name)).toBe(false),
  );
});

describe('isStatusSelector', () => {
  it.each([
    '.btn-danger',
    '.btn-outline-danger:hover',
    '.ui.positive.button',
    '.ui.negative.buttons .button',
    '.is-invalid',
    '.form-control:invalid',
    '[aria-invalid="true"]',
    '.css-1i5f084:is([data-invalid], [aria-invalid="true"])',
    '[variant=danger]',
    ':host([variant="danger"]) .button',
    '.button--danger',
    '.text-bg-warning',
    '.bg-danger-subtle',
    '.alert-success .alert-link',
    '.error-message',
    '.errorText',
    '.has-text-danger-dark',
  ])('%s targets status UI', (selector) => expect(isStatusSelector(selector)).toBe(true));

  it.each([
    '.btn-primary',
    '.alert-primary',
    '.featured-success-story .success-quote',
    '.terrors',
    '.information',
    '.ui.green.button',
    '.toast',
    ':root',
  ])('%s does not', (selector) => expect(isStatusSelector(selector)).toBe(false));
});
