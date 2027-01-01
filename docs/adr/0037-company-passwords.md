# ADR 0037: Company sign-in with Google, a password or an emailed code

- Status: accepted (2027-01-01). Changes ADR 0005 ("email codes, no passwords") for partner company people only.

## Context

Del asked why companies cannot sign in with a username and password or with Google, and approved a new sign-in page for the partner panel with all three ways: "Continue with Google", email + password with "Forgot password?", and "Email me a code instead". Companies are used to passwords; the emailed code stays as the way that always works.

## Decision

- **Who may have a password:** an active member of a partner company (`partner_member`, not removed) and nobody on the admin team (`staff_member`). Travellers keep the email code, Google and Apple; the admin team keeps email code + device (ADR 0010). On a test server that accepts the sample code, only members of sample companies, so the sample code can never set a real company's password.
- **Better Auth `emailAndPassword`** (no hand-made crypto; its scrypt hashing): sign-up off, email must be confirmed, 12 to 128 characters.
- **A password is made or changed only with six numbers by email:** `/email-otp/request-password-reset`, then `/email-otp/reset-password` (the emailOTP plugin, type `forget-password`, its own codes). This is also how a member makes their first password, and the same step marks the email confirmed, so a password is never tied to an email whose owner has not proven it. Someone invited to a company who never signed in gets an unconfirmed account at that moment, so the numbers can be sent.
- **Closed:** `/sign-up/email`, `/change-password`, `/verify-password`, `/request-password-reset`, `/reset-password` (and its token link), `/send-verification-email` and the old `/forget-password/email-otp` answer 404. `/delete-user` and `/change-email` stay as they are (they need a session and the emailed code), and no partner step that asks for a fresh check may accept a password alone where it needs the emailed code.
- **Same answers for everyone:** asking for reset numbers always answers `{ success: true }`; numbers go only to a company member. A wrong password and an email with no company get the same 401 `INVALID_EMAIL_OR_PASSWORD`, and the refusal for an email with no company runs a password hash too, so the answer time does not tell them apart.
- **Limits:** per address (the same client address Better Auth reads for all its limits), password sign-in 10 a minute against spraying one password over many emails, reset numbers 5, new password 10). Per email, whatever address the tries come from (`sign_in_try`, migration 0036, rows kept one day): after 8 wrong passwords in 15 minutes the password waits (the emailed code still works); reset numbers at most 5 an hour. Codes themselves keep 5 tries and 10 minutes.
- **Leaked passwords** are refused on `/email-otp/reset-password` (Better Auth's `isPasswordCompromised`, Have I Been Pwned; only 5 characters of the SHA-1 leave the server). If that service does not answer, the check fails open: the password is accepted, the miss is logged, and the 12-character minimum still holds. `PASSWORD_LEAK_CHECK=0` turns the check off, for tests only.
- **After a new password:** every session of that person ends (other devices are signed out), wrong-try counts for the email are cleared, and the person gets an email saying the password changed.
- **Google** is the existing Google sign-in (ADR 0005 account linking on the same email). The button shows only when `/api/v1/sign-in-ways` says Google is on. The panel then opens only if that email is on a company's team; otherwise "This email has no company yet".
- **The page:** the approved design is imported as it is. Its preview opens the panel straight from the password form, the Google button and the new-password form; `live/partner-start.js` listens first and hands each to `live/partner.js`, which opens the panel only after the server says yes.

## Open

- The Google app is still in Testing mode: only its listed test users can use Google until Del publishes it.
- A member locked out of the password by someone guessing it can still use the emailed code; an email to the member when the limit is hit can come later.
