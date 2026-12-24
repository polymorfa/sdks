//! WhatsApp usernames. Errors name the field and never the value.
use crate::{errors::ErrorKind, models::ConversationReference, Error, Result};
use serde::{Deserialize, Serialize};
use std::fmt;

/// Key that protects a username: 4 digits, or 6 uppercase letters and digits.
/// `Debug` never prints it. Use [`UsernameKey::expose`] to read it.
#[derive(Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(transparent)]
pub struct UsernameKey(String);
impl UsernameKey {
    pub fn new(value: impl Into<String>) -> Self {
        Self(value.into())
    }
    pub fn expose(&self) -> &str {
        &self.0
    }
}
impl From<&str> for UsernameKey {
    fn from(value: &str) -> Self {
        Self::new(value)
    }
}
impl From<String> for UsernameKey {
    fn from(value: String) -> Self {
        Self(value)
    }
}
impl fmt::Debug for UsernameKey {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("UsernameKey([REDACTED])")
    }
}

fn invalid(param: &str, message: &str) -> Error {
    Error::local(ErrorKind::Validation, message, "invalid_parameter").with_param(param)
}
pub(crate) fn validate_username(value: &str, param: &str) -> Result<()> {
    if (3..=35).contains(&value.encode_utf16().count()) {
        return Ok(());
    }
    Err(invalid(param, "A username has 3 to 35 characters."))
}
/// Lowercase is refused because WhatsApp never uppercases a key.
pub(crate) fn validate_key(value: &str, param: &str) -> Result<()> {
    let valid = match value.len() {
        4 => value.bytes().all(|b| b.is_ascii_digit()),
        6 => value
            .bytes()
            .all(|b| b.is_ascii_digit() || b.is_ascii_uppercase()),
        _ => false,
    };
    if valid {
        return Ok(());
    }
    Err(invalid(
        param,
        "A username key is 4 digits, or 6 uppercase letters and digits.",
    ))
}
/// Applies the API's rules for selecting a conversation.
pub(crate) fn validate_conversation(conversation: &ConversationReference) -> Result<()> {
    if let Some(key) = &conversation.username_key {
        if conversation.username.is_none() {
            return Err(invalid(
                "conversation.usernameKey",
                "usernameKey requires username.",
            ));
        }
        validate_key(key.expose(), "conversation.usernameKey")?;
    }
    let selected = [
        &conversation.id,
        &conversation.phone_number,
        &conversation.bsuid,
    ]
    .into_iter()
    .flatten()
    .any(|value| !value.is_empty());
    if selected {
        return Ok(());
    }
    match &conversation.username {
        Some(username) => validate_username(username, "conversation.username"),
        None => Err(invalid(
            "conversation",
            "Supply id, phoneNumber, bsuid or username.",
        )),
    }
}
