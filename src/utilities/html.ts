/**
 * Politics & War converts newlines in a message body to `<br>` before it
 * renders them. That turns ordinary source indentation into visible blank
 * lines, inflates the spacing between sections, and can split an inline
 * element's background (the orange tab above a padded link).
 *
 * Compacting removes every source newline and run of indentation, replacing
 * them with a single space. Explicit `<br>` tags are untouched, so intentional
 * line breaks still render.
 */
export function compactHtml(html: string): string {
  return html
      .replace(/\r\n?/g, '\n')
      .replace(/\n+/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
}
