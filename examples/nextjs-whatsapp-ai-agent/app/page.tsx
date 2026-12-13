import { stat } from "node:fs/promises";
import { configuration } from "../lib/config";
import { health } from "../lib/polymorfa";
import Setup from "./setup";

export const dynamic = "force-dynamic";

function Conversation() {
  return (
    <svg
      className="conversation"
      viewBox="0 0 264 134"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern
          id="paper"
          width="10"
          height="10"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="5" cy="5" r="1" fill="#95bdb5" />
        </pattern>
      </defs>
      <path fill="url(#paper)" d="M6 2h252v130H6z" />
      <g
        stroke="#173f37"
        strokeWidth="2.4"
        strokeLinejoin="round"
        strokeLinecap="round"
      >
        <path
          d="M55 16h80a20 20 0 0 1 20 20v28a20 20 0 0 1-20 20H76L50 99l3-15a20 20 0 0 1-18-20V36a20 20 0 0 1 20-20Z"
          fill="white"
        />
        <path d="M56 38h72m-72 13h42m-42 13h24" strokeWidth="4" />
        <path
          d="M134 50h70a19 19 0 0 1 19 19v23a19 19 0 0 1-15 19l4 14-25-14h-53a19 19 0 0 1-19-19V69a19 19 0 0 1 19-19Z"
          fill="#83e1bb"
        />
        <path d="M177 33l5-11m10 16 12-7m-39-4-2-12" />
      </g>
      {[146, 169, 192].map((x) => (
        <circle key={x} cx={x} cy="80" r="5.5" fill="#173f37" />
      ))}
    </svg>
  );
}

export default async function Home() {
  const { checks, messaging, host, local, memory } = configuration(process.env);
  const status = await health(messaging);
  const cliReady =
    local &&
    (await stat("./local-forwarding.secret")
      .then((file) => file.isFile() && file.size > 0)
      .catch(() => false));
  const rows = Object.entries(checks);
  const missing = rows.filter(
    ([name, ok]) =>
      !ok &&
      !(memory && name.startsWith("UPSTASH")) &&
      !(cliReady && name === "POLYMORFA_WEBHOOK_SECRET"),
  ).length;
  return (
    <main>
      <header>
        <strong>Polymorfa</strong>
        <a href="https://docs.polymorfa.com/development/webhooks/quickstart">
          Webhook docs ↗
        </a>
      </header>
      <div className="intro">
        <div>
          <h1>WhatsApp AI agent</h1>
          <div className="status">
            <i className={status === "Profile reachable" ? "ok" : ""} />
            {status}
          </div>
          <p>
            {host
              ? new URL(host).hostname
              : "Choose the EU or Brazil messaging region."}
          </p>
        </div>
        <Conversation />
      </div>
      <section className="env">
        <div className="row">
          <h2>Environment</h2>
          <span className="summary">
            {missing ? missing + " missing" : "Required values set"}
          </span>
        </div>
        <p>
          {local
            ? "Edit .env.local and restart the dev server."
            : "Set variables in your project settings and redeploy."}{" "}
          Only configuration status is shown.
        </p>
        <ul>
          {rows.map(([key, ok]) => {
            const fallback =
              memory && key.startsWith("UPSTASH")
                ? "In memory"
                : cliReady && key === "POLYMORFA_WEBHOOK_SECRET"
                  ? "CLI file"
                  : "Missing";
            return (
              <li key={key}>
                <code>{key}</code>
                <span className={ok ? "present" : ""}>
                  {ok ? "✓ Set" : fallback}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
      <Setup development={local} />
      <aside>
        <span aria-hidden="true">↳</span>
        <div>
          <h2>Try a direct message</h2>
          <p>
            From another number, ask “What time is it in Beirut?” The agent can
            check the clock before it replies.
          </p>
        </div>
      </aside>
      <footer>
        Next.js + Vercel AI SDK <a href="/">Recheck connection ↻</a>
      </footer>
    </main>
  );
}
