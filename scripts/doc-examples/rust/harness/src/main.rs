//! Runs one documentation program against the recording server that generate.mjs starts.
#![deny(warnings)]

mod generated;

/// The API key and project token the SDK accepts as well formed. Neither is a real credential.
pub const API_KEY: &str = env!("DOC_EXAMPLES_API_KEY");
pub const PROJECT_TOKEN: &str = env!("DOC_EXAMPLES_PROJECT_TOKEN");

pub fn origin() -> Option<String> {
    Some(std::env::var("DOC_EXAMPLES_ORIGIN").expect("DOC_EXAMPLES_ORIGIN"))
}

fn main() -> Result<(), Box<dyn std::error::Error>> {
    let id = std::env::args().nth(1).expect("a case id");
    generated::run(&id)
}
