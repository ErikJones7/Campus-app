import { APP_NAME, SUPPORT_EMAIL } from "@/lib/config";

export const metadata = { title: `Contact · ${APP_NAME}` };

export default function Contact() {
  return (
    <div className="mx-auto max-w-3xl px-5 py-14 prose-page">
      <h1 className="text-3xl font-bold mb-6">Contact {APP_NAME}</h1>
      <p>
        Email <a className="text-evergreen underline" href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> for safety concerns,
        ban appeals, account or data requests, press, or anything else. We reply within 24 hours.
      </p>
      <p>To report a specific post, comment, suggestion or profile, use the report option on it inside the app so moderators see it right away.</p>
      <p>If someone is in immediate danger, call 911 or campus security. In the US you can call or text 988 for the Suicide and Crisis Lifeline.</p>
    </div>
  );
}
