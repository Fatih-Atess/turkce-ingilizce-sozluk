// Google Analytics 4. The gtag.js snippet in index.html loads GA4 and
// defines window.gtag; this helper sends our CUSTOM events through it.
// Never send personal data (names, emails, ids) to analytics.
declare global {
  interface Window {
    gtag?: (...args: unknown[]) => void;
  }
}

export function track(event: string, params: Record<string, string | number> = {}): void {
  window.gtag?.('event', event, params); // "?." = do nothing if GA is blocked (ad blockers)
}
