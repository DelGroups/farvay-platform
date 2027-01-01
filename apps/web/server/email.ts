import { MAIL_DOMAIN } from '@/lib/site';

/** Sender: EMAIL_FROM, or hello@ Ride2Room's own verified domain. Never a domain Ride2Room does not own. */
function sender(): string | null {
  return process.env.EMAIL_FROM ?? (MAIL_DOMAIN ? `Ride2Room <hello@${MAIL_DOMAIN}>` : null);
}

/**
 * Outgoing email. No provider is chosen yet (Resend or Postmark, ADR 0001); until then codes are
 * only logged on the server, and test deployments accept the sample code (see auth.ts).
 */
export async function sendSignInCode(email: string, code: string, why: 'sign-in' | 'password' = 'sign-in'): Promise<void> {
  const key = process.env.EMAIL_API_KEY;
  if (!key) {
    if (process.env.NODE_ENV !== 'production') console.info(`[email] sign-in code for ${email}: ${code}`);
    return;
  }
  const from = sender();
  if (!from) throw new Error('No sender address: set MAIL_DOMAIN (a domain Ride2Room owns and verified with the email service) or EMAIL_FROM');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from,
      to: email,
      subject: why === 'password' ? `${code} is your code for a new Ride2Room password` : `${code} is your Ride2Room code`,
      text:
        why === 'password'
          ? `Type ${code} on the Ride2Room sign-in page, then choose your new password. It works for 10 minutes. If you did not ask for it, you can ignore this email: your password stays as it is.`
          : `Your Ride2Room code is ${code}. It works for 10 minutes. If you did not ask for it, you can ignore this email.`,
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
  const from = sender();
  if (!from) {
    console.error(`[email] notice "${subject}" not sent: no sender address (MAIL_DOMAIN or EMAIL_FROM)`);
    return;
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: email, subject, text }),
    });
    if (!res.ok) console.error(`[email] notice "${subject}" not sent: the email service answered ${res.status}`);
  } catch {
    console.error(`[email] notice "${subject}" not sent: the email service did not answer`);
  }
}
