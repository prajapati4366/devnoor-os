/**
 * DEVNOOR OS — Indian Currency Formatter Utility
 *
 * Provides centralized, consistent INR (₹) formatting using the
 * en-IN locale and the Indian numbering system (lakhs, crores).
 *
 * Usage:
 *   formatINR(124840)          → "₹1,24,840.00"
 *   formatINR(124840, 0)       → "₹1,24,840"
 *   formatINR(50000.5)         → "₹50,000.50"
 */

const INR_FORMATTER_2DP = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const INR_FORMATTER_0DP = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Formats a number as Indian Rupees.
 * @param value   — The numeric monetary value.
 * @param decimals — Number of decimal places (0 or 2). Default: 2.
 */
export function formatINR(value: number, decimals: 0 | 2 = 2): string {
  return decimals === 0
    ? INR_FORMATTER_0DP.format(value)
    : INR_FORMATTER_2DP.format(value);
}
