import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '~/components/LegalPage'

export const Route = createFileRoute('/privacy')({
  head: () => ({ meta: [{ title: 'Privacy policy · Monelle' }] }),
  component: Privacy,
})

function Privacy() {
  return (
    <LegalPage title="Privacy policy" updated="[date]">
      <p>
        Monelle helps you run your household money on your own. What you put in Monelle is personal, and some of it may be about a difficult time. This policy explains, in plain words, what Monelle keeps, why, who helps us run it, and the
        choices you have. Monelle is run by [legal name of the company], [address] (“we”).
      </p>

      <h2>The short version</h2>
      <ul>
        <li>Your information is used only to run Monelle for you. We don’t sell it, rent it or use it for advertising.</li>
        <li>No advertising or tracking tools, and no third-party cookies.</li>
        <li>We measure how fast pages load, without cookies or anything that identifies you.</li>
        <li>You can download everything, and “Delete my data” permanently deletes your account and all of it.</li>
        <li>Each person can only ever see their own information. This is enforced by the database itself.</li>
      </ul>

      <h2>What Monelle keeps</h2>
      <ul>
        <li>
          <b>Early access list:</b> if you join it, your email address and the date you joined. We use it only to invite you. It’s deleted from the list when you create your account, or when you tap Leave the list in your invitation.
        </li>
        <li>
          <b>Your account:</b> your email address, your first name, and how you sign in (password or Google). If you turn on two-step sign-in, the secret for your authenticator app.
        </li>
        <li>
          <b>What you enter:</b> income, support payments, budget, spending, accounts, debts, goals, shared child costs, arrangements, checklist progress and settings.
        </li>
        <li>
          <b>Bank statements you upload:</b> the transactions in the file. Monelle never asks for or stores your bank password.
        </li>
        <li>
          <b>Connected bank (Monelle Plus):</b> if you tap Connect your bank, your bank’s name, your account names and the last 4 digits of each account number, and your payments, which wait for you to check. Plaid gives us a key that lets us fetch new payments. The key is stored
          separately and only our server can use it. We never see your bank password, and we can’t move money.
        </li>
        <li>
          <b>Ask Monelle:</b> your conversations, so you can come back to them, and a usage log (amount of text and cost, not content) for fair-use limits.
        </li>
        <li>
          <b>Reminders:</b> if you turn them on, a technical address for your device so reminders can reach it.
        </li>
        <li>
          <b>Documents (Monelle Plus):</b> files you choose to upload, such as agreements, court orders and receipts, stored privately and encrypted.
        </li>
        <li>
          <b>Trusted helpers:</b> who you invited, what you chose to share with them, and when they last looked.
        </li>
        <li>
          <b>Error reports:</b> when something breaks, a short technical report. Amounts, emails and long numbers are removed before it’s saved, and reports are deleted after 90 days.
        </li>
      </ul>

      <h2>Who helps us run Monelle</h2>
      <p>These companies process information on our behalf, only to provide Monelle:</p>
      <ul>
        <li>
          <b>Supabase</b>: our database and sign-in. Your information is stored in [region, for example Tokyo, Japan].
        </li>
        <li>
          <b>Vercel</b>: hosts the app and runs it when you use it. It also measures how fast each page loads (Speed Insights): only the load times and the page’s name, without cookies, your details or anything you entered.
        </li>
        <li>
          <b>Resend</b>: sends the emails Monelle sends you, such as confirming your email address or resetting your password. It sees your email address and the email itself, never your money information.
        </li>
        <li>
          <b>Anthropic</b>: provides the AI behind Ask Monelle. When you ask a question, your message and the numbers needed to answer it are sent to Anthropic. If you ask about one of your documents, that document is sent too, for that answer only. Under its commercial terms, Anthropic doesn’t use this
          information to train its models. [Confirm current terms and data retention before launch.]
        </li>
        <li>
          <b>Plaid</b>: connects your bank, if you choose to with Monelle Plus. Many banking apps use it. You sign in to your bank on Plaid’s secure screen, not in Monelle. Plaid then sends us your accounts and payments. You can disconnect at any time, and “Delete my
          data” disconnects your bank too. Plaid’s own privacy policy is at plaid.com/legal.
        </li>
        <li>
          <b>Your device’s push service</b> (Apple, Google or Mozilla) carries reminders, if you turn them on. Reminders never contain amounts, names or details.
        </li>
        <li>
          <b>Google</b>, if you choose to sign in with it.
        </li>
      </ul>

      <h2>People you share with</h2>
      <p>
        Nobody sees your information unless you invite them as a trusted helper. A helper sees only the sections you chose, can’t change anything, and must use two-step sign-in. You can see when they last looked, and remove them
        at any time.
      </p>

      <h2>On your device</h2>
      <p>
        Monelle uses a few cookies and small pieces of storage that are needed for it to work: to keep you signed in, to remember discreet mode, to remember the app lock on this device, and to remember when you’ve dismissed a
        suggestion. PDFs you make are created on your device and aren’t uploaded.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Until you delete it or your account. “Delete my data” (More, then Your details and downloads) deletes your account and everything in it straight away. Copies may remain in our hosting providers’ encrypted backups for up to [number] days
        before they’re overwritten.
      </p>

      <h2>Your choices and rights</h2>
      <ul>
        <li>See and correct your information at any time in the app.</li>
        <li>Download it: More, then Your details and downloads. You can get a PDF summary, a spreadsheet of your spending, or a technical file for moving to another app.</li>
        <li>Delete it: More, then Your details and downloads, then Delete my data.</li>
        <li>
          Depending on where you live, you may have other rights, such as to object or to complain to a data protection authority. [List the laws that apply, for example GDPR, UK GDPR, CCPA, or the UAE PDPL.]
        </li>
      </ul>

      <h2>Safety</h2>
      <p>
        If someone may be checking your phone or controlling your money, Monelle has a quick exit button, a discreet mode, a device lock and two-step sign-in. If you’re in danger, please contact local emergency services or a
        domestic abuse helpline.
      </p>

      <h2>Children</h2>
      <p>Monelle is for adults aged 18 and over.</p>

      <h2>Changes and contact</h2>
      <p>
        If we change this policy in a way that matters, we’ll tell you in the app before it takes effect. Questions or requests: [privacy contact email].
      </p>
    </LegalPage>
  )
}
