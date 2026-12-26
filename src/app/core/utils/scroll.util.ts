/** Smooth-scroll helpers — single source so pages don't repeat window.scrollTo boilerplate. */
export function scrollToTop(smooth = true): void {
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
}

export function scrollToElement(id: string, block: ScrollLogicalPosition = 'start'): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block });
}
