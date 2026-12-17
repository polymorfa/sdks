"use client";
import { useEffect, useRef, useState } from "react";

const path = "/api/webhooks/polymorfa";
export const command = [
  'polymorfa listen --project "$PROJECT_ID"',
  "  --event message.received",
  "  --forward-to http://127.0.0.1:3000" + path,
  "  --forward-secret-out ./local-forwarding.secret",
].join(" \\\n");

export default function Setup({ development }: { development: boolean }) {
  const [local, setLocal] = useState(development);
  const [origin, setOrigin] = useState("");
  const [result, setResult] = useState("Copy");
  const code = useRef<HTMLElement>(null);
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const value = local ? command : origin + path;
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setResult("Copied");
    } catch {
      const selection = window.getSelection();
      if (code.current && selection) {
        selection.selectAllChildren(code.current);
        setResult("Selected");
      } else setResult("Copy failed");
    }
    setTimeout(() => setResult("Copy"), 2200);
  }
  return (
    <section className="setup">
      <div className="row">
        <h2>Receive messages</h2>
        <div className="switch" role="group" aria-label="Webhook setup">
          {["Hosted", "Local"].map((label, index) => (
            <button
              key={label}
              aria-pressed={local === !!index}
              onClick={() => {
                setLocal(!!index);
                setResult("Copy");
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {local ? (
        <p>
          Set <code>PROJECT_ID</code> and export your CLI key. Run this command
          beside <code>npm run dev</code> in the project root.
        </p>
      ) : (
        <p>
          In Polymorfa, add this HTTPS endpoint as a native webhook. Subscribe
          to <code>message.received</code> and save its signing secret in your
          environment.
        </p>
      )}
      <div className="terminal">
        <pre>
          <code ref={code}>{value}</code>
        </pre>
        <button
          onClick={copy}
          aria-label={result + " " + (local ? "listener command" : "endpoint")}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="none"
            stroke="currentColor"
            aria-hidden="true"
          >
            <rect x="5" y="5" width="9" height="9" rx="2" />
            <path d="M3 11H2a1 1 0 0 1-1-1V2a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v1" />
          </svg>
          <span aria-live="polite">{result}</span>
        </button>
      </div>
      <p className="hint">
        {local
          ? "Use a test connection with event bodies available. The dev server reads the per-run secret file automatically."
          : "Use your stable production domain. Keep the route publicly reachable for signature verification."}
      </p>
    </section>
  );
}
