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
        <li><strong>What you post</strong>: posts, photos, videos, files, stories, comments, likes, reposts, listings and events, visible only to students at your school (or only to your friends, if you choose).</li>
        <li><strong>Messages</strong> you send in direct and group chats. Nobody outside the chat can read them, including ambassadors and the owner, unless someone in the chat reports a message. Then moderators see that message and a few around it, and the lookup is logged.</li>
        <li><strong>Safety records</strong>: reports you make or receive, blocks, and moderation actions.</li>
        <li><strong>Device and sign-in data</strong> needed to keep you signed in and protect your account: sign-in times, the device or browser type, and a push notification token if you allow notifications.</li>
        <li>Photos are re-saved inside the app before upload, which removes hidden location data.</li>
      </ul>
      <p>We do not sell your data, show third-party ads, or track you across other apps and websites.</p>

      <h2>Who can see what</h2>
      <p>
        Only verified students at your school can see your profile and posts. Students at other schools cannot. School
        faculty, staff and administrators have no access. Student ambassadors at your school and the owner of
        {APP_NAME} can see campus posts, and can see friends-only posts only when someone reports them or the word filter flags
        them. The owner can also see account details, such as your email address, to run and protect the service.
      </p>

      <h2>Where it is stored</h2>
      <p>Data is stored with our hosting providers (Supabase for the database and files) in the United States.</p>

      <h2>How long we keep it</h2>
      <ul>
        <li>Stories disappear after 24 hours and are deleted a week later.</li>
        <li>Notifications are deleted after 90 days once read, and after 180 days otherwise.</li>
        <li>Closed reports are deleted after one year. Moderation logs are deleted after two years.</li>
        <li>Sold or removed listings are deleted after one year.</li>
        <li>Everything else stays until you delete it or delete your account.</li>
      </ul>

      <h2>Keeping your account safe</h2>
      <ul>
        <li>You can turn on two-step sign-in with an authenticator app under Settings. Ambassadors and the owner must use it.</li>
        <li>Settings, then Signed-in devices, shows every device signed in to your account and lets you sign any of them out.</li>
        <li>Limits on how fast anyone can post, message or send requests help stop spam and harassment.</li>
      </ul>

      <h2>Your choices</h2>
      <ul>
        <li>Download a copy of your data in the app under Settings, then Download my data.</li>
        <li>Edit or delete your posts and profile at any time.</li>
        <li>Delete your account in the app under Settings, then Delete account. This removes your profile, posts, comments, photos and likes.</li>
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
