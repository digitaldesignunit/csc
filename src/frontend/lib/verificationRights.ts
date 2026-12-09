/**
 * Verification on a withdrawn component (decision 8.190, amended 2026-12-07):
 * `PUT /evidence/{id}/verification` answers 409 "The component is withdrawn."
 * for every state change, an admin included. The web shows the state only and
 * the verification queue offers no Mark reviewed / Mark accredited.
 */

/** What the verification queue says on a card whose component is withdrawn. */
export const IDENTITY_WITHDRAWN_VERIFY =
  'This component is withdrawn: reinstate it before changing the verification of this record.'

/** Why a record has no verification controls, or null: its component is withdrawn. */
export function verificationBlockOf(input: { identityWithdrawn?: boolean | null }): string | null {
  return input.identityWithdrawn ? IDENTITY_WITHDRAWN_VERIFY : null
}

/**
 * Which controls the verification panel of a record shows (decision 8.12, I27):
 * the recorder who performed it toggles self-attestation while the state is soft;
 * a reviewer who neither recorded nor performed it reviews. Neither on a withdrawn component.
 */
export function verificationControlsOf(input: {
  state: string
  identityWithdrawn?: boolean | null
  isRecorder: boolean
  isPerformer: boolean
  reviewerRole: boolean
}): { canSelfAttest: boolean; canReview: boolean; needsSecondPerson: boolean } {
  if (input.identityWithdrawn) return { canSelfAttest: false, canReview: false, needsSecondPerson: false }
  const soft = input.state === 'unverified' || input.state === 'self_attested'
  const canSelfAttest = input.isRecorder && input.isPerformer && soft
  const canReview = input.reviewerRole && !input.isRecorder && !input.isPerformer
  const needsSecondPerson = input.reviewerRole && !canReview && input.state !== 'reviewed'
    && input.state !== 'accredited' && (input.isRecorder || input.isPerformer)
  return { canSelfAttest, canReview, needsSecondPerson }
}
