package polymorfa

import (
	"net/url"
	"strings"
)

// MessagingRegion is the region that stores a Connection and serves its
// Messaging API.
type MessagingRegion string

const (
	RegionEU MessagingRegion = "eu"
	RegionBR MessagingRegion = "br"
)

// APIService is the Polymorfa service that answers a request.
type APIService string

const (
	ServicePlatform  APIService = "platform"
	ServiceMessaging APIService = "messaging"
)

type apiHosts struct{ platform, messaging *url.URL }

func resolveHosts(c Config, authenticated bool) (apiHosts, error) {
	region := c.Region
	if region == "" {
		region = RegionEU
	}
	if region != RegionEU && region != RegionBR {
		return apiHosts{}, configuration("region", "region must be one of: eu, br.")
	}
	origin := func(field, specific, fallback string) (*url.URL, error) {
		if specific != "" {
			return parseBaseURL(field, specific, authenticated)
		}
		if c.BaseURL != "" {
			return parseBaseURL("baseURL", c.BaseURL, authenticated)
		}
		return url.Parse(fallback)
	}
	platform, err := origin("platformBaseURL", c.PlatformBaseURL, "https://eu.platform.polymorfa.com")
	if err != nil {
		return apiHosts{}, err
	}
	messaging, err := origin("messagingBaseURL", c.MessagingBaseURL, "https://"+string(region)+".messaging.polymorfa.com")
	if err != nil {
		return apiHosts{}, err
	}
	return apiHosts{platform: platform, messaging: messaging}, nil
}

func parseBaseURL(field, value string, authenticated bool) (*url.URL, error) {
	u, err := url.Parse(value)
	if err != nil || u.Host == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return nil, configuration(field, field+" must be an HTTP(S) origin or base path without credentials, query or fragment.")
	}
	if authenticated && u.Scheme != "https" && u.Hostname() != "localhost" && u.Hostname() != "127.0.0.1" && u.Hostname() != "::1" {
		return nil, configuration(field, "Credentialed clients require HTTPS except for loopback servers.")
	}
	return u, nil
}

// serviceFor returns the service that owns an escaped API path. Segments are
// decoded one by one, so encoding a literal segment cannot change the service.
func serviceFor(method, path string) APIService {
	if method == "HEAD" {
		method = "GET"
	}
	segments := strings.Split(path, "/")
	for i, segment := range segments {
		if decoded, err := url.PathUnescape(segment); err == nil {
			segments[i] = decoded
		}
	}
	for _, route := range platformRoutes {
		if route[0] == method && matchesRoute(strings.Split(route[1], "/"), segments) {
			return ServicePlatform
		}
	}
	return ServiceMessaging
}

func matchesRoute(route, segments []string) bool {
	if len(route) != len(segments) {
		return false
	}
	for i, want := range route {
		if want == "{}" && segments[i] == "" || want != "{}" && want != segments[i] {
			return false
		}
	}
	return true
}

func (t *transport) hostFor(service APIService, method, path string) (*url.URL, error) {
	if service == "" {
		service = serviceFor(method, path)
	}
	switch service {
	case ServicePlatform:
		return t.hosts.platform, nil
	case ServiceMessaging:
		return t.hosts.messaging, nil
	default:
		return nil, configuration("service", "service must be one of: platform, messaging.")
	}
}

// uploadURL resolves an upload URL the API returned. Relative URLs belong to
// Messaging. The URL is the capability: callers send no credential to it.
func (t *transport) uploadURL(value string) (*url.URL, error) {
	u, err := url.Parse(value)
	if err != nil || value == "" {
		return nil, validation("The upload URL is not a valid URL.")
	}
	u = t.hosts.messaging.ResolveReference(u)
	loopback := u.Scheme == "http" && (u.Hostname() == "localhost" || u.Hostname() == "127.0.0.1" || u.Hostname() == "::1")
	if u.Host == "" || u.User != nil || u.Fragment != "" || u.Scheme != "https" && !loopback {
		return nil, validation("The upload URL must use HTTPS and must not contain credentials.")
	}
	return u, nil
}
