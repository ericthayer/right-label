/**
 * Output for a terminal or CI log. A scanned page chooses its own variable
 * names, selectors and error texts, and these must not move the cursor, hide
 * lines or issue GitHub Actions commands (`::add-mask::`, `##[error]`).
 */
export function plainText(text: string): string {
  return text
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '\ufffd')
    .replace(/^([^\S\n]*):(?=:)/gm, '$1: ')
    .replace(/##(?=\[)/g, '# #');
}
