export const onboardingDraftKey = (userId: string) => `smartstudy-onboarding:${userId}`;

export function clearOnboardingDraft(userId: string) {
  try {
    sessionStorage.removeItem(onboardingDraftKey(userId));
  } catch {
    // Storage is optional for onboarding.
  }
}
