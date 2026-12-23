import { config } from "./config";

export const formatMoney = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);

export const usDate = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8, 10)}/${iso.slice(0, 4)}`;

export const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: config.timeZone }).format(new Date());

export const clockTime = (iso: string) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone: config.timeZone }).format(new Date(iso));
