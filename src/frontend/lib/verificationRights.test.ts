import test from 'node:test'
import assert from 'node:assert/strict'

import { IDENTITY_WITHDRAWN_VERIFY, verificationBlockOf, verificationControlsOf } from './verificationRights'

const reviewer = { state: 'unverified', isRecorder: false, isPerformer: false, reviewerRole: true }

test('the verification queue offers no review on a record of a withdrawn component (8.190)', () => {
  assert.equal(verificationBlockOf({ identityWithdrawn: true }), IDENTITY_WITHDRAWN_VERIFY)
  assert.match(IDENTITY_WITHDRAWN_VERIFY, /reinstate it before changing the verification/)
  assert.equal(verificationBlockOf({ identityWithdrawn: false }), null)
  assert.equal(verificationBlockOf({}), null)
})

test('the panel shows the state only on a withdrawn component, for a reviewer and for the recorder', () => {
  const none = { canSelfAttest: false, canReview: false, needsSecondPerson: false }
  assert.deepEqual(verificationControlsOf({ ...reviewer, identityWithdrawn: true }), none)
  assert.deepEqual(
    verificationControlsOf({ state: 'unverified', isRecorder: true, isPerformer: true, reviewerRole: true, identityWithdrawn: true }),
    none,
  )
})

test('the panel keeps its controls on a component that is not withdrawn', () => {
  assert.equal(verificationControlsOf(reviewer).canReview, true)
  assert.equal(verificationControlsOf({ ...reviewer, identityWithdrawn: false }).canReview, true)
  const recorder = { state: 'unverified', isRecorder: true, isPerformer: true, reviewerRole: false }
  assert.equal(verificationControlsOf(recorder).canSelfAttest, true)
  assert.equal(verificationControlsOf({ ...recorder, state: 'reviewed' }).canSelfAttest, false)
  // a reviewer who recorded it needs a second person
  const own = { state: 'unverified', isRecorder: true, isPerformer: false, reviewerRole: true }
  assert.deepEqual(verificationControlsOf(own), { canSelfAttest: false, canReview: false, needsSecondPerson: true })
})
