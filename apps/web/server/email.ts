/**
 * Outgoing email. No provider is chosen yet (Resend or Postmark, ADR 0001); until then codes are
 * only logged on the server, and test deployments accept the sample code (see auth.ts).
 */
export async function sendSignInCode(email: string, code: string): Promise<void> {
  const key = process.env.EMAIL_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== 'production') console.info(`[email] sign-in code for ${email}: ${code}`);
    return;
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? 'Farvay <hello@farvay.com>',
      to: email,
      subject: `${code} is your Farvay code`,
      text: `Your Farvay code is ${code}. It works for 10 minutes. If you did not ask for it, you can ignore this email.`,
    }),
  });
  if (!res.ok) throw new Error(`Email service answered ${res.status}`);
}

/** A short notice to a team member (for example: a backup code was used). Logged only until an email service is set. */
export async function sendNotice(email: string, subject: string, text: string): Promise<void> {
  const key = process.env.EMAIL_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== 'production') console.info(`[email] notice to ${email}: ${subject}`);
    return;
  }
  // A notice is sent after the change is saved: a failed email is logged, and never fails or undoes the change.
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: process.env.EMAIL_FROM ?? 'Farvay <hello@farvay.com>', to: email, subject, text }),
    });
    if (!res.ok) console.error(`[email] notice "${subject}" not sent: the email service answered ${res.status}`);
  } catch {
    console.error(`[email] notice "${subject}" not sent: the email service did not answer`);
  }
}
