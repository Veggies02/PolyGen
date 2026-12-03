/**
 * Formats a persisted asset byte count in kilobytes, or returns a clear
 * unavailable indicator when the size has not been reported.
 */
export function formatFileSizeKB(bytes?: number | null): string {
  if (typeof bytes === 'number' && Number.isFinite(bytes) && bytes > 0) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return 'Unavailable';
}
