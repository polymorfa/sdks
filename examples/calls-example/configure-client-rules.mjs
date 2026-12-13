import { serverCredentialType } from "./server-credential.mjs";
import { MessagingClient } from "@polymorfa/sdk";
import { CallsExampleSetupError } from "./mint-client-token-core.mjs";
import { configureCallsExampleRules } from "./configure-client-rules-core.mjs";

const key = process.env.POLYMORFA_SERVER_KEY;
const connection = process.env.POLYMORFA_CONNECTION;
const testCallee = process.env.POLYMORFA_TEST_CALLEE;
const credentialType = serverCredentialType(key);

if (!key || !connection || !testCallee) {
  process.stderr.write(
    "Set POLYMORFA_SERVER_KEY, POLYMORFA_CONNECTION and POLYMORFA_TEST_CALLEE.\n",
  );
  process.exitCode = 1;
} else if (!credentialType) {
  process.stderr.write("Enter a canonical team key or project token.\n");
  process.exitCode = 1;
} else {
  try {
    const messaging = new MessagingClient({
      credential: { type: credentialType, value: key },
      region: process.env.POLYMORFA_REGION === "br" ? "br" : "eu",
      ...(process.env.POLYMORFA_API_BASE_URL
        ? { baseUrl: process.env.POLYMORFA_API_BASE_URL }
        : {}),
    });
    await configureCallsExampleRules(messaging, connection, testCallee);
    process.stdout.write(
      "Configured bounded Calls client rules for this Number.\n",
    );
  } catch (cause) {
    process.stderr.write(
      `${cause instanceof CallsExampleSetupError ? cause.message : "Could not configure Calls client rules. Check the Number, project, key scopes and region."}\n`,
    );
    process.exitCode = 1;
  }
}
