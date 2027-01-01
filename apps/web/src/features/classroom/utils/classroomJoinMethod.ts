/**
 * Display-only join-method tag. It records how the student entered, not a
 * remote-attendance policy: PIN/QR can be used from anywhere, while the
 * dashboard entry is the one that clearly did not come from the board.
 */
export function joinMethodLabel(method: string | null | undefined): string {
  switch ((method ?? '').trim()) {
    case 'pin':
      return 'انضم برمز PIN';
    case 'qr':
      return 'انضم بـQR';
    case 'dashboard_cta':
      return 'حضور عن بعد (من لوحة الطالب)';
    case '':
      return '';
    default:
      return method ?? '';
  }
}

export function isRemoteJoin(method: string | null | undefined): boolean {
  return (method ?? '').trim() === 'dashboard_cta';
}
