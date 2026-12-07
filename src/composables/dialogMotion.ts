/** Keep native focus trapping until the closing animation ends; reopening cancels dismissal. */
const closing = new WeakMap<HTMLDialogElement, { animation: Animation; done: Promise<void> }>()

export function cancelDialogClose(dialog?: HTMLDialogElement): void {
  if (!dialog) return
  closing.get(dialog)?.animation.cancel()
  closing.delete(dialog)
}

export function dismissDialog(dialog: HTMLDialogElement | undefined, after: () => void): Promise<void> {
  if (!dialog?.open || matchMedia('(prefers-reduced-motion: reduce)').matches) {
    dialog?.close()
    after()
    return Promise.resolve()
  }
  const pending = closing.get(dialog)
  if (pending) return pending.done
  const animation = dialog.animate([
    { opacity: 1, transform: 'translateY(0) scale(1)' },
    { opacity: 0, transform: 'translateY(8px) scale(.985)' },
  ], { duration: 130, easing: 'ease-in', fill: 'forwards' })
  const done = animation.finished.then(() => {
    dialog.close()
    after()
  }, () => { /* A new panel interrupted the close; retain its focus and content. */ }).finally(() => {
    animation.cancel()
    if (closing.get(dialog)?.animation === animation) closing.delete(dialog)
  })
  closing.set(dialog, { animation, done })
  return done
}
