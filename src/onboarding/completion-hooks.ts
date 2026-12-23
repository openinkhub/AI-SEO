// Work that starts when a customer's onboarding is complete (customer pressed Submit, or the admin marked it complete). A service registers a hook here
// (no module import needed, so no circular modules); OnboardingService runs every hook once the month shells exist. Hooks are best-effort: a failing hook
// is logged and never undoes the completion.
export type CompletionHook = (customerId: string) => Promise<void>;
export const completionHooks: { name: string; run: CompletionHook }[] = [];
export const onOnboardingComplete = (name: string, run: CompletionHook): void => {
  const i = completionHooks.findIndex((h) => h.name === name);
  if (i >= 0) completionHooks[i] = { name, run }; else completionHooks.push({ name, run });
};
