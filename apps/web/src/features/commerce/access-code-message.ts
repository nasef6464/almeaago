export const ACCESS_CODE_ALREADY_REDEEMED_MESSAGE = 'هذا الكود مفعل على حسابك بالفعل.';

/** Use the replay message only when the server explicitly confirms an existing active grant. */
export function accessCodeSuccessMessage(alreadyRedeemed: boolean | undefined, grantedMessage: string): string {
  return alreadyRedeemed === true ? ACCESS_CODE_ALREADY_REDEEMED_MESSAGE : grantedMessage;
}
