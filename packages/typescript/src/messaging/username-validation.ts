import { PolymorfaValidationError } from "../errors.js";

/** Lowercase is refused because WhatsApp never uppercases a key. */
const USERNAME_KEY = /^(?:[0-9]{4}|[A-Z0-9]{6})$/;

// Messages name the field and never the value: a key is a credential.
function invalid(param: string, message: string): never {
  throw new PolymorfaValidationError(message, {
    code: "invalid_parameter",
    param,
  });
}

export function validateUsername(value: unknown, param: string): void {
  if (typeof value !== "string" || value.length < 3 || value.length > 35)
    invalid(param, "A username has 3 to 35 characters.");
}

export function validateUsernameKey(value: unknown, param: string): void {
  if (typeof value !== "string" || !USERNAME_KEY.test(value))
    invalid(
      param,
      "A username key is 4 digits, or 6 uppercase letters and digits.",
    );
}

/** Applies the API's rules for selecting a conversation by username. */
export function validateConversation(conversation: unknown): void {
  if (conversation === null || typeof conversation !== "object") return;
  const { id, phoneNumber, bsuid, username, usernameKey } =
    conversation as Readonly<Record<string, unknown>>;
  if (usernameKey !== undefined) {
    if (username === undefined)
      invalid("conversation.usernameKey", "usernameKey requires username.");
    validateUsernameKey(usernameKey, "conversation.usernameKey");
  }
  if (id || phoneNumber || bsuid) return;
  if (username === undefined)
    invalid("conversation", "Supply id, phoneNumber, bsuid or username.");
  validateUsername(username, "conversation.username");
}
