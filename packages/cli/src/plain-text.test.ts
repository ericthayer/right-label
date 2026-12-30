import { describe, expect, it } from 'vitest';
import { plainText } from './plain-text.js';

describe('plainText', () => {
  it('neutralizes terminal escapes, bidi overrides and carriage returns', () => {
    expect(plainText('a\u001b[2Jb\u202ec\rd\u0007')).toBe('a\ufffd[2Jb\ufffdc\nd\ufffd');
  });
  it('breaks GitHub Actions commands, wherever a page puts them', () => {
    expect(plainText('x\n::error::pwned\n  ::add-mask::y\r::stop-commands::z\n##[error]q')).toBe('x\n: :error::pwned\n  : :add-mask::y\n: :stop-commands::z\n# #[error]q');
  });
  it('leaves normal output alone', () => {
    const text = '--brand  :root  #1d4ed8\n\ta::before { }\n';
    expect(plainText(text)).toBe(text);
  });
});
