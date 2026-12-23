// Netlify: asks the app once a day to send any reminders that are due (15:00 UTC).
export default async () => {
  const response = await fetch(`${process.env.APP_URL.replace(/\/+$/, "")}/api/cron/reminders`, {
    headers: { authorization: `Bearer ${process.env.CRON_SECRET}` },
  });
  console.log("reminders", response.status, await response.text());
};

export const config = { schedule: "0 15 * * *" };
