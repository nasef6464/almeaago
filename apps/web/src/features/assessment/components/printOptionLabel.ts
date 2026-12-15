// Printed choice letters are Latin (A B C D, then E F ...) per owner
// direction 2026-12-14, in both the student copy and the answer key so
// the two sheets always match. Past Z it continues AA, AB, ... so a
// question with many options never falls back to bare numbers.
export function printOptionLabel(index: number): string {
  let n = index;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}
