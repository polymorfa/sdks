//! Regional API origins and the service that answers each route.
use crate::{
    platform_routes::PLATFORM_ROUTES, transport::configuration, ClientOptions, Error, ErrorKind,
    Result,
};
use std::{fmt, str::FromStr};
use url::Url;

const PLATFORM_ORIGIN: &str = "https://eu.platform.polymorfa.com";

/// Region that stores a Connection and serves its Messaging API.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Hash)]
#[non_exhaustive]
pub enum MessagingRegion {
    #[default]
    Eu,
    Br,
}
impl MessagingRegion {
    pub const ALL: &'static [Self] = &[Self::Eu, Self::Br];
    pub const fn as_str(self) -> &'static str {
        match self {
            Self::Eu => "eu",
            Self::Br => "br",
        }
    }
    pub(crate) fn origin(self) -> String {
        format!("https://{self}.messaging.polymorfa.com")
    }
}
impl fmt::Display for MessagingRegion {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(self.as_str())
    }
}
impl FromStr for MessagingRegion {
    type Err = Error;
    fn from_str(value: &str) -> Result<Self> {
        Self::ALL
            .iter()
            .copied()
            .find(|region| region.as_str() == value)
            .ok_or_else(|| {
                Error::local(
                    ErrorKind::Configuration,
                    "region must be one of: eu, br.",
                    "invalid_configuration",
                )
            })
    }
}

/// The Polymorfa service that answers a request.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ApiService {
    Platform,
    Messaging,
}

#[derive(Clone)]
pub(crate) struct ApiHosts {
    pub(crate) platform: String,
    pub(crate) messaging: String,
}
impl ApiHosts {
    pub(crate) fn resolve(options: &ClientOptions) -> Result<Self> {
        let origin = |value: &Option<String>, field: &str, fallback: String| match (
            value,
            &options.base_url,
        ) {
            (Some(value), _) => validate_base(value, field),
            (None, Some(value)) => validate_base(value, "base_url"),
            (None, None) => Ok(fallback),
        };
        Ok(Self {
            platform: origin(
                &options.platform_base_url,
                "platform_base_url",
                PLATFORM_ORIGIN.into(),
            )?,
            messaging: origin(
                &options.messaging_base_url,
                "messaging_base_url",
                options.region.origin(),
            )?,
        })
    }
    pub(crate) fn url(&self, method: &str, path: &str, service: Option<ApiService>) -> Result<Url> {
        crate::transport::validate_path(path)?;
        let base = match service {
            Some(ApiService::Platform) => &self.platform,
            Some(ApiService::Messaging) => &self.messaging,
            // The URL parser removes tabs and newlines. Classify the path it produces.
            None => match service_for(
                method,
                Url::parse(&format!("{PLATFORM_ORIGIN}{path}"))
                    .map_err(|_| configuration("path"))?
                    .path(),
            ) {
                ApiService::Platform => &self.platform,
                ApiService::Messaging => &self.messaging,
            },
        };
        Url::parse(&format!("{base}{path}")).map_err(|_| configuration("path"))
    }
    /// Resolve a URL the API returned. Relative URLs belong to Messaging.
    pub(crate) fn resolve_media(&self, value: &str) -> Result<Url> {
        Url::parse(&self.messaging)
            .and_then(|base| base.join(value))
            .map_err(|_| configuration("upload URL"))
    }
}

/// Segments are decoded one by one, so encoding a literal cannot change the service.
pub(crate) fn service_for(method: &str, path: &str) -> ApiService {
    let method = if method == "HEAD" { "GET" } else { method };
    let segments: Vec<_> = path
        .split('/')
        .map(|part| percent_encoding::percent_decode_str(part).decode_utf8_lossy())
        .collect();
    let owned = PLATFORM_ROUTES.iter().any(|(verb, route)| {
        *verb == method
            && route.split('/').count() == segments.len()
            && route.split('/').zip(&segments).all(|(expected, actual)| {
                if expected == "{}" {
                    !actual.is_empty()
                } else {
                    expected == actual
                }
            })
    });
    if owned {
        ApiService::Platform
    } else {
        ApiService::Messaging
    }
}

fn validate_base(value: &str, field: &str) -> Result<String> {
    let url = Url::parse(value).map_err(|_| configuration(field))?;
    let local = matches!(url.host_str(), Some("localhost" | "127.0.0.1" | "[::1]"));
    if !(url.scheme() == "https" || (url.scheme() == "http" && local))
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
    {
        return Err(configuration(field));
    }
    Ok(value.trim_end_matches('/').into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(serde::Deserialize)]
    struct Fixture {
        hosts: Hosts,
        cases: Vec<Case>,
    }
    #[derive(serde::Deserialize)]
    struct Hosts {
        platform: String,
        messaging: std::collections::BTreeMap<String, String>,
    }
    #[derive(serde::Deserialize)]
    struct Case {
        method: String,
        path: String,
        service: String,
    }

    #[test]
    fn every_contract_route_reaches_its_regional_service() {
        let fixture: Fixture = serde_json::from_str(include_str!(
            "../../../contracts/fixtures/regional-routing.v1.json"
        ))
        .unwrap();
        assert!(fixture.cases.len() > 400);
        assert_eq!(fixture.hosts.messaging.len(), MessagingRegion::ALL.len());
        for (region, messaging) in &fixture.hosts.messaging {
            let hosts = ApiHosts::resolve(&ClientOptions {
                region: region.parse().unwrap(),
                ..Default::default()
            })
            .unwrap();
            for case in &fixture.cases {
                let expected = match case.service.as_str() {
                    "platform" => &fixture.hosts.platform,
                    "messaging" => messaging,
                    other => panic!("unknown service {other}"),
                };
                let url = hosts.url(&case.method, &case.path, None).unwrap();
                assert!(
                    url.as_str().starts_with(&format!("{expected}/")),
                    "{} {} reached {url}",
                    case.method,
                    case.path
                );
            }
        }
    }
}
