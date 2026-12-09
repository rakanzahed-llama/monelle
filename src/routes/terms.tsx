import { createFileRoute } from '@tanstack/react-router'
import { LegalPage } from '~/components/LegalPage'

export const Route = createFileRoute('/terms')({
  head: () => ({ meta: [{ title: 'Terms of use · Monelle' }] }),
  component: Terms,
})

function Terms() {
  return (
    <LegalPage title="Terms of use" updated="[date]">
      <p>
        These terms are an agreement between you and [legal name of the company] (“we”) about using Monelle. By creating an account, you agree to them. Please also read the <a href="/privacy">privacy policy</a>.
      </p>

      <h2>The short version</h2>
      <ul>
        <li>Monelle helps you keep track of your money. It isn’t a lawyer or a financial adviser, so check anything important with one.</li>
        <li>Ask Monelle can make mistakes. Nothing changes until you tap Confirm.</li>
        <li>Monelle never moves your money. You do that in your own bank.</li>
        <li>Monelle is free. Monelle Plus adds a few extras for a monthly or yearly price.</li>
        <li>You can delete your account and everything in it at any time.</li>
      </ul>

      <h2>What Monelle is, and isn’t</h2>
      <p>
        Monelle is a budgeting and record-keeping tool with general information. It is <b>not</b> financial, legal, tax or investment advice, and it doesn’t replace a lawyer, accountant or financial adviser. Numbers in Monelle are only as
        accurate as what you enter or import. Please check anything important before relying on it, especially for legal or court matters.
      </p>

      <h2>Ask Monelle</h2>
      <p>
        Ask Monelle uses artificial intelligence. Its answers can be wrong or incomplete. It never changes your information without your confirmation, and you’re responsible for what you confirm. Fair-use limits apply, and we may
        change them.
      </p>

      <h2>Trusted helpers</h2>
      <p>
        If you invite a helper, they can see the sections you choose until you remove them. They can only look, never change anything. You’re responsible for choosing who to invite. Helpers must keep what they see private and use two-step sign-in. If someone
        pressures you to share, you can remove them at any time; they aren’t told.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You must be 18 or over and give a real email address.</li>
        <li>Keep your password and authenticator app safe. We recommend two-step sign-in.</li>
        <li>You can delete your account at any time: open More, then Your details and downloads, then Delete my data.</li>
      </ul>

      <h2>Using Monelle fairly</h2>
      <p>
        Please don’t use Monelle to break the law, to access anyone else’s information, to harass anyone, or to try to break or overload the service. We may suspend accounts that do. [Add a process for appeals.]
      </p>

      <h2>Your information</h2>
      <p>What you put in Monelle stays yours. You give us permission to store and process it only to run Monelle for you, as the privacy policy describes.</p>

      <h2>Monelle Plus and codes</h2>
      <p>
        Everything you need to manage your money and reach your goals is free, including planning ahead, trusted helpers and all safety features. Monelle Plus adds the extras that cost us to run: 100 Ask Monelle questions a month
        instead of 30; a private folder for documents, which Ask Monelle can read when you ask; and, when they are available, a live bank connection and Monelle on WhatsApp.
      </p>
      <p>
        When Monelle Plus ends, you keep everything you made: you can still see, download and delete your documents. You just can’t add new ones. Codes for Monelle Plus are
        given out by us or our partners. Each one has its own length and expiry, can’t be exchanged for money, and may be withdrawn if misused.
      </p>
      <p>
        Monelle Plus costs US$4.99 a month or US$49 a year [local prices, for example in AED, to be confirmed], plus any tax that applies. It renews automatically until you cancel, and you can cancel at any time in the app; it
        stays on until the end of the period you paid for. The charge appears on your statement under a neutral name [statement name to be confirmed], not “Monelle”. [Refund terms to be confirmed.]
      </p>

      <h2>Availability and changes</h2>
      <p>We work hard to keep Monelle running and your information safe, but we can’t promise it will always be available or error-free. We may change or stop features, and we’ll tell you in advance about changes that matter.</p>

      <h2>Liability</h2>
      <p>[To be written by a lawyer for the countries Monelle is offered in, including limits of liability and consumer rights that can’t be excluded.]</p>

      <h2>Law and contact</h2>
      <p>
        These terms are governed by the laws of [jurisdiction]. Questions: [support contact email].
      </p>
    </LegalPage>
  )
}
