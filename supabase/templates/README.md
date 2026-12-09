# Monelle email templates for Supabase

Paste each file into Supabase: Authentication > Emails > Templates.

| Supabase template | Subject | File |
|---|---|---|
| Confirm sign up | Confirm your email for Monelle | [confirmation.html](confirmation.html) |
| Invite user | You've been invited to Monelle | [invite.html](invite.html) |
| Magic link or OTP | Your Monelle sign-in link | [magic_link.html](magic_link.html) |
| Change email address | Confirm your new email for Monelle | [email_change.html](email_change.html) |
| Reset password | Reset your Monelle password | [recovery.html](recovery.html) |
| Reauthentication | Your Monelle code | [reauthentication.html](reauthentication.html) |

Rules: no amounts, money words or account details in any subject or body, so a glance at her inbox reveals nothing. Links expire after 1 hour (Supabase's default); change the wording if that setting changes.
