import { APP_NAME } from "@/lib/config";

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-20">
      <h1 className="text-3xl sm:text-4xl font-bold">Your school&apos;s own social network.</h1>
      <p className="mt-5 text-lg text-muted leading-relaxed">
        {APP_NAME} gives every college its own private space. Sign up with your school email and you only see students from your
        school: posts and stories, scores and schedules for every team, events, a marketplace, messages, and pages for every club
        and class.
      </p>
      <p className="mt-4 text-lg text-muted leading-relaxed">
        It&apos;s run by students. School administrators have no accounts, no access and no control.
      </p>
      <p className="mt-10 text-sm text-muted">Coming soon to the App Store and Google Play.</p>
    </div>
  );
}
