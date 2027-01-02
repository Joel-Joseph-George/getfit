import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { LINK } from "./workout-common.tsx";
import { SettingsTitle } from "./settings-title.tsx";

/**
 * Privacy note (#43). Every sentence here is a promise about what the code does, so
 * a change to what is stored, sent or logged has to change this page too.
 */

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 [&>p]:m-0">{children}</CardContent>
    </Card>
  );
}

export function PrivacyPage() {
  return (
    <section className="page" aria-labelledby="page-title">
      <SettingsTitle>Privacy</SettingsTitle>
      <div className="flex max-w-xl flex-col gap-4">
        <Part title="Without an account">
          <p>
            What you log stays in this browser, on this device. Only people who use this device can
            see it, and nothing you log is sent anywhere.
          </p>
        </Part>
        <Part title="With an account">
          <p>A copy goes to Gritleaf's server, so all your devices can have it:</p>
          <ul className="m-0 flex list-disc flex-col gap-1 pl-5">
            <li>your name, email address and account number from Google</li>
            <li>your profile: sex, birth date, height, activity, goal and targets</li>
            <li>your weight and body measurements</li>
            <li>your food diary, water, skipped and saved meals, and your own foods and recipes</li>
            <li>your workouts, templates, notes and own exercises</li>
            <li>
              your steps, active energy, exercise minutes and resting heart rate, if you connect
              Apple Health
            </li>
            <li>the times of your reminders, if you turn them on</li>
            <li>
              the feedback you send, with the version of the app and the kind of page you were on
            </li>
          </ul>
          <p>
            The server and its database run at Cloudflare. The friend who runs Gritleaf can open the
            database, so they could see what's in it. If you joined with an invite link, the app
            also shows them your name, email address and the day you joined. It shows them your
            feedback too, with your name. Your other friends see none of this.
          </p>
        </Part>
        <Part title="Other companies">
          <p>
            Google knows that you sign in to Gritleaf, and its button loads when you open the
            sign-in page. It doesn't get anything you log.
          </p>
          <p>
            When you scan a packaged food for the first time, its barcode goes to Open Food Facts,
            which can also see your internet address.
          </p>
          <p>
            Reminders reach your device through the company behind your browser: Apple, Google,
            Mozilla or Microsoft. They only learn when Gritleaf sends something. Your device writes
            the text itself.
          </p>
          <p>There are no ads and no tracking, and nothing is sold or shared.</p>
        </Part>
        <Part title="Server log">
          <p>
            For each request, Gritleaf notes the time, the kind of request, and whether it worked.
            It doesn't note who you are or what you logged. Cloudflare passes the requests on, so it
            can see your internet address.
          </p>
        </Part>
        <Part title="Getting and deleting your data">
          <p>
            Under{" "}
            <Link to="/data" className={LINK}>
              Data on this device
            </Link>{" "}
            you can save everything to a file, or delete it from the device.
          </p>
          <p>
            Under{" "}
            <Link to="/account" className={LINK}>
              Account
            </Link>{" "}
            you can delete your account, and with it all the server has of you. Cloudflare's own
            backups of the database keep it for up to 30 days more.
          </p>
        </Part>
      </div>
    </section>
  );
}
