/** Everything a business changes lives in environment variables (see .env.example). */
const text = (name: string, fallback: string) => process.env[name]?.trim() || fallback;
const whole = (name: string, fallback: number) => {
  const value = Number(process.env[name]);
  return Number.isFinite(value) && value > 0 ? value : fallback;
};

export const config = {
  businessName: text("BUSINESS_NAME", "Your Business Name"),
  businessDetails: text("BUSINESS_DETAILS", "").split("|").filter(Boolean),
  businessEmail: text("BUSINESS_EMAIL", ""),
  paymentInstructions: text("PAYMENT_INSTRUCTIONS", ""),
  logoUrl: text("LOGO_URL", ""),
  rateCents: Math.round(whole("HOURLY_RATE", 150) * 100),
  firstInvoiceNumber: whole("FIRST_INVOICE_NUMBER", 1001),
  dueDays: whole("DUE_DAYS", 7),
  reminderDays: text("REMINDER_DAYS", "7,14").split(",").map(Number).filter((n) => n > 0).sort((a, b) => a - b),
  timeZone: text("TIMEZONE", "America/Los_Angeles"),
  appUrl: text("APP_URL", "http://localhost:3000").replace(/\/+$/, ""),
};

export const invoiceUrl = (token: string) => `${config.appUrl}/i/${token}`;
