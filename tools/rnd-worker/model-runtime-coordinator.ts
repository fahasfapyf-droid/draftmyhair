export async function withLocalHindsightRuntime<T>(
  action: () => Promise<T>,
  ensureHindsight: () => Promise<void>,
  ensureQwen: () => Promise<void>,
): Promise<T> {
  let result!: T;
  let actionFailed = false;
  let actionError: unknown;

  try {
    await ensureHindsight();
    result = await action();
  } catch (error) {
    actionFailed = true;
    actionError = error;
  }

  let restoreFailed = false;
  let restoreError: unknown;
  try {
    // Always attempt to restore the visual-QA runtime, even if Hindsight startup
    // or outcome retention failed partway through the exclusive-model handoff.
    await ensureQwen();
  } catch (error) {
    restoreFailed = true;
    restoreError = error;
  }

  if (actionFailed && restoreFailed) {
    throw new AggregateError(
      [actionError, restoreError],
      "Local Hindsight operation failed and Qwen runtime restoration also failed.",
    );
  }
  if (restoreFailed) throw restoreError;
  if (actionFailed) throw actionError;
  return result;
}
