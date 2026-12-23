// Minimal async dialogs (the Synthyy desktop fork has styled ones; here the
// browser's own prompt/confirm do the job). Same signatures, so shared UI
// code (the Bank panel) is identical in both apps.

export async function promptDialog(title: string, initial = ''): Promise<string | null> {
  const v = window.prompt(title, initial)
  return v === null ? null : v.trim() || null
}

export async function confirmDialog(message: string, _opts: { danger?: boolean } = {}): Promise<boolean> {
  return window.confirm(message)
}
