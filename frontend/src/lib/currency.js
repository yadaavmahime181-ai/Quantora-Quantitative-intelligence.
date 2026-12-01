/**
 * currency.js — single currency resolution for the whole app.
 * Priority: central metrics (backend-resolved) → business profile → "INR".
 * Never defaults to USD — Quantora businesses are INR-first and the backend
 * resolves the dominant currency stored in the uploaded data.
 */

const SYMBOLS = {
  INR: "₹",
  USD: "$",
  EUR: "€",
  GBP: "£",
  AED: "AED ",
  SAR: "SAR ",
  PKR: "Rs ",
  BDT: "৳",
};

export function resolveCurrencyCode(metrics, selected) {
  return metrics?.currency || selected?.currency || "INR";
}

export function currencySymbol(code) {
  return SYMBOLS[code] || `${code} `;
}

export function resolveCurrency(metrics, selected) {
  return currencySymbol(resolveCurrencyCode(metrics, selected));
}
