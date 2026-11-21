import type { ReactNode } from "react";

/**
 * Public privacy policy (no sign-in). Also the page Google's OAuth consent
 * screen links to for "Connect Google Calendar"
 * (docs/01-product/google-calendar-sync-plan.md). Keep it true to what the
 * app does: change it in the same pull request as any change to data handling.
 */

const UPDATED = "Sat 21 Nov 2026";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h2 className="bb-section m-0">{title}</h2>
      {children}
    </section>
  );
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="m-0 flex list-disc flex-col gap-1.5 pl-5">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

export function PrivacyPage() {
  return (
    <article className="bb-panel flex w-full max-w-3xl flex-col gap-6 p-6 type-body sm:p-10" aria-labelledby="privacy-title">
      <header className="flex flex-col gap-2">
        <h1 id="privacy-title" className="bb-title m-0">
          Privacy policy
        </h1>
        <p className="bb-muted m-0">Big Brain, for Big-Matrix Solutions and Big-Matrix R&amp;D Lab, Dhaka. Last updated {UPDATED}.</p>
      </header>

      <p className="m-0">
        Big Brain is the internal work app of Big-Matrix Solutions and Big-Matrix R&amp;D Lab. Accounts are by invitation only. This page says what Big Brain
        stores about the people who use it, why, who else handles it, and how to have it changed or removed.
      </p>

      <Section title="What we store">
        <List
          items={[
            "Your account: name, work email, role, permission level, entity, profile photo if you add one, and your appearance and notification settings.",
            "Sign-in security: a salted, peppered hash of your password (never the password itself), your two-factor settings, recovery codes stored as hashes, and your active sessions with the device and browser that started them.",
            "Your work: projects, cards, comments, chat messages and files, meetings, Log Book entries, expense requests and documents you create or that are issued to you.",
            "Finance records that concern you, such as salary and expense requests. Only you and Superadmins can see your salary.",
            "An audit log of sensitive actions, such as role changes, finance changes, document issue, password and two-factor resets and session revocations.",
            "Push notification subscriptions for the devices where you turn notifications on.",
          ]}
        />
      </Section>

      <Section title="Why we store it">
        <p className="m-0">
          To run the companies' daily work: projects, chat, meetings, the weekly Log Book, finance and official documents. We do not sell data, show
          advertising, or use it for anything outside running the two companies.
        </p>
      </Section>

      <Section title="Google Calendar">
        <p className="m-0">If you choose to connect your Google account to sync your Big Brain meetings and deadlines to Google Calendar:</p>
        <List
          items={[
            "Big Brain asks Google only for permission to add, change and remove calendar events.",
            "It writes your Big Brain meetings, your card deadlines and the weekly Log Book deadline to your main Google calendar, and only ever changes or removes events it created itself. It does not read, copy or store your other events.",
            "It stores the access token Google gives it, encrypted, and uses it only for this sync.",
            "Disconnect in Settings > Calendar deletes the events Big Brain added and the stored token. You can also remove Big Brain's access in your Google account settings at any time.",
            "Big Brain's use of information received from Google APIs follows the Google API Services User Data Policy, including its Limited Use requirements. Data from Google is never shared with anyone else, used for advertising, or used to train AI models.",
          ]}
        />
        <p className="m-0">If you use the calendar link instead, Google fetches your synced items from Big Brain through that private link. Anyone with the link can read those items, so keep it private and reset it in Settings &gt; Calendar if it leaks.</p>
      </Section>

      <Section title="Who else handles it">
        <List
          items={[
            "Cloudflare hosts the app and stores its data (databases, files and chat), encrypted at rest and over HTTPS.",
            "Brevo sends our emails: invitations, sign-in codes, password resets and reminders. It receives your name and email address and the message.",
            "Browser push services (Google, Apple, Mozilla, Microsoft) deliver notifications to devices where you turned them on. They receive the notification text.",
            "Google, only if you connect Google Calendar, as described above.",
          ]}
        />
      </Section>

      <Section title="Cookies and storage">
        <p className="m-0">
          Big Brain uses one sign-in cookie, sent only over HTTPS and not readable by scripts. Your browser also keeps your theme, layout and draft
          messages in local storage. There are no tracking or advertising cookies.
        </p>
      </Section>

      <Section title="How long we keep it">
        <p className="m-0">
          Work records are kept for as long as the companies need them; deleted items are marked as deleted rather than erased, so history and audits
          stay complete. When an account is deactivated, its sessions, push subscriptions, calendar link and Google connection end at once.
        </p>
      </Section>

      <Section title="Your choices">
        <List
          items={[
            "See and end your sessions in Settings > Security.",
            "Turn notifications and calendar sync on or off at any time.",
            "Ask a Superadmin to correct your details, export what Big Brain holds about you, or remove personal data that the companies do not have to keep.",
          ]}
        />
      </Section>

      <Section title="Contact">
        <p className="m-0">Questions about this policy go to the Superadmins of Big-Matrix Solutions and Big-Matrix R&amp;D Lab, through Big Brain or in person at the office in Dhaka.</p>
      </Section>
    </article>
  );
}
