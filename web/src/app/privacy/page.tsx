import { APP_NAME, LAST_UPDATED, OPERATOR, SUPPORT_EMAIL } from "@/lib/config";

export const metadata = { title: `Privacy Policy · ${APP_NAME}` };

// Draft for review by a lawyer before launch. Must match the App Store privacy labels.
export default function Privacy() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14 prose-page">
      <h1 className="text-[28px] leading-tight sm:text-3xl font-bold">Privacy Policy</h1>

      <h2>What we collect</h2>
      <ul>
        <li><strong>School email address</strong>, to verify you are a student and decide which school you belong to. It is not shown to other students.</li>
        <li><strong>Profile details you add</strong>: name, photo, class year, major and bio. Students at your school can see these.</li>
        <li><strong>What you post</strong>: posts, photos, comments, likes, suggestions and votes, visible only to students at your school.</li>
        <li><strong>Safety records</strong>: reports you make or receive, blocks, and moderation actions.</li>
        <li><strong>Basic technical data</strong> needed to keep you signed in and the service secure, such as sign-in times.</li>
      </ul>
      <p>We do not sell your data, show third-party ads, or track you across other apps and websites.</p>

      <h2>Who can see what</h2>
      <p>
        Only verified students at your school can see your profile and posts. Students at other schools cannot. School
        faculty, staff and administrators have no access. Student ambassadors at your school can see reported content to
        moderate it. The owner of {APP_NAME} can see account details to run and protect the service, and is the only person who
        can see who wrote an anonymous suggestion; every such lookup is logged.
      </p>

      <h2>Where it is stored</h2>
      <p>Data is stored with our hosting providers (Supabase for the database and files) in the United States.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Edit or delete your posts and profile at any time.</li>
        <li>Delete your account in the app under Settings, then Delete account. This removes your profile, posts, comments, photos, votes and suggestions.</li>
        <li>If an account is banned, we keep a one-way scrambled copy of the email address so it can&apos;t sign up again.</li>
      </ul>

      <h2>Age</h2>
      <p>{APP_NAME} is for college students 18 and older and is not directed to children.</p>

      <h2>Contact</h2>
      <p>{OPERATOR}. Privacy questions or data requests: <a className="text-evergreen underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.</p>
      <p className="mt-12 pt-6 border-t border-line text-sm text-muted">Last updated {LAST_UPDATED}. Draft pending legal review.</p>
    </div>
  );
}
