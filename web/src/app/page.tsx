import { APP_NAME } from "@/lib/config";

export default function Home() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-20">
      <h1 className="text-4xl font-extrabold tracking-tight">Your school&apos;s own social network.</h1>
      <p className="mt-5 text-lg text-gray-600 leading-relaxed">
        {APP_NAME} gives every college its own private space. Sign up with your school email and you only see students from your
        school: the feed, profiles, and a suggestions board where the most-upvoted ideas are taken to the administration by
        student ambassadors.
      </p>
      <p className="mt-4 text-lg text-gray-600 leading-relaxed">
        It&apos;s run by students. School administrators have no accounts, no access and no control.
      </p>
      <p className="mt-10 text-sm text-gray-500">Coming soon to the App Store and Google Play.</p>
    </div>
  );
}
