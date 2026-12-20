import { APP_NAME, LAST_UPDATED, OPERATOR, SUPPORT_EMAIL } from "@/lib/config";

export const metadata = { title: `Terms and Community Guidelines · ${APP_NAME}` };

// Draft for review by a lawyer before launch.
export default function Terms() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14 prose-page">
      <h1 className="text-[28px] leading-tight sm:text-3xl font-bold">Terms of Use and Community Guidelines</h1>

      <h2>Who can use {APP_NAME}</h2>
      <p>
        {APP_NAME} is operated by {OPERATOR}. It is for current college students who are at least 18 years old and can verify a
        student email address at a participating school. School faculty, staff and administrators may not create accounts. One
        account per person and per school email.
      </p>

      <h2>Zero tolerance for objectionable content and abusive users</h2>
      <p>You agree not to post, and we remove, content that:</p>
      <ul>
        <li>harasses, bullies, threatens, doxxes or intimidates anyone;</li>
        <li>attacks people based on race, ethnicity, religion, gender, sexual orientation, disability or similar traits;</li>
        <li>is sexually explicit, or shares intimate images of anyone without consent;</li>
        <li>promotes violence, self-harm, or illegal activity, including selling drugs, weapons or fake IDs;</li>
        <li>impersonates another person, or is spam or a scam;</li>
        <li>infringes someone else&apos;s copyright, trademark or privacy.</li>
      </ul>
      <p>
        Accounts that break these rules are muted, suspended or permanently banned, and a banned school email cannot create a
        new account. We act on reports within 24 hours.
      </p>

      <h2>Anonymous suggestions</h2>
      <p>
        Suggestions can be posted without your name showing to other students, including student ambassadors. Anonymous posts
        are still linked to your account privately, follow the same rules, and can lead to a ban. We may disclose account
        information when required by law or to prevent serious harm.
      </p>

      <h2>Reporting and blocking</h2>
      <p>Every post, comment, suggestion and profile can be reported from inside the app. You can block anyone; blocked people can&apos;t see you and you can&apos;t see them.</p>

      <h2>Your content</h2>
      <p>
        You own what you post. You give {APP_NAME} permission to store and show it to students at your school so the service
        works. You can delete your posts at any time, and you can delete your whole account from Settings in the app.
      </p>

      <h2>No affiliation with schools</h2>
      <p>{APP_NAME} is independent and student-run. It is not endorsed by, affiliated with, or controlled by any school, and school names are used only to describe which students a space is for.</p>

      <h2>Disclaimers</h2>
      <p>The service is provided as is. Content is posted by students, not by {APP_NAME}, and we don&apos;t guarantee it is accurate.</p>

      <h2>Contact</h2>
      <p>Questions: <a className="text-evergreen underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
      <p className="mt-12 pt-6 border-t border-line text-sm text-muted">Last updated {LAST_UPDATED}. Draft pending legal review.</p>
    </div>
  );
}
