#![doc = include_str!("../README.md")]
#![forbid(unsafe_code)]

#[cfg(target_arch = "wasm32")]
compile_error!("polymorfa-sdk is server-only. Use @polymorfa/ui-kit in browser/WASM applications.");

pub mod account;
pub mod audience_segments;
pub mod audiences;
pub mod billing;
pub mod bridge;
pub mod business;
pub mod business_account_modes;
pub mod call_consent;
pub mod calls;
pub mod calls_protocol;
pub mod campaign_contract_resources;
mod campaign_contract_validation;
pub mod campaign_contracts;
pub mod campaigns;
pub mod channels;
pub mod cloud_graph;
pub mod configuration;
pub mod connection_calls;
pub mod connections;
pub mod customers;
pub mod developer;
pub mod direct_media;
pub mod errors;
pub mod groups;
pub mod history;
pub mod history_chunks;
pub mod hosts;
pub mod media;
pub mod media_encrypt;
pub mod media_stream;
pub mod message_content;
pub mod messaging;
pub mod models;
pub mod observation;
pub mod official_api;
pub mod official_groups;
pub mod onboarding;
pub mod operations;
pub mod pagination;
pub mod passkeys;
pub mod platform;
pub mod platform_connections;
pub mod policies;
pub mod raw;
pub mod settings;
pub mod signal;
pub mod sip;
pub mod stickers;
pub mod stream;
pub mod system;
pub mod team;
pub mod team_controls;
pub mod templates;
pub mod testing;
pub mod transport;
pub mod usage;
pub mod voip;
pub mod webhook_payloads;
pub mod webhooks;

pub use bridge::BridgeClient;
pub use errors::{is_known_error_code, Error, ErrorKind, Result, POLYMORFA_ERROR_CODES};
pub use hosts::{ApiService, MessagingRegion};
pub use messaging::MessagingClient;
pub use platform::{ProjectClient, TeamClient};
pub use system::SystemClient;
pub use transport::{ApiResponse, ClientOptions, Credential, RequestOptions, ResponseMetadata};

pub const SDK_VERSION: &str = env!("CARGO_PKG_VERSION");
pub const NATIVE_API_VERSION: &str = "2026-09-22";

pub mod bansafe;

pub mod functions;

pub mod data_rights;
pub mod feature_terms;
pub mod flows;

pub mod voice;

pub mod call_records;

pub mod analytics;

pub mod calls_token;

pub mod calls_runtime;

pub mod request_logs;

pub mod calls_diagnostics;

pub mod media_upload;
pub mod media_upload_transport;

pub mod media_descriptor;

pub mod storage;

#[cfg(feature = "storage-s3")]
pub mod s3;

pub mod storage_sync;

mod campaign_existing;
// Generated file: its layout must match the generator, not rustfmt.
#[rustfmt::skip]
mod platform_routes;
