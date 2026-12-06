//! §4, NFR-SEC-01 AC-7 (D-2757): the only hosts any request may reach.

const HOSTS: [&str; 2] = ["www.googleapis.com", "oauth2.googleapis.com"];

/// True only for `https:` URLs whose host is exactly `www.googleapis.com` or `oauth2.googleapis.com` (compared
/// lower-cased), with no user info, no port other than the default (`:443` reads as no port) and no IP literal.
pub fn allowed_url(url: &str) -> bool {
    let Ok(u) = url::Url::parse(url) else { return false };
    if u.scheme() != "https" || !u.username().is_empty() || u.password().is_some() || u.port().is_some() {
        return false;
    }
    match u.host() {
        Some(url::Host::Domain(d)) => HOSTS.contains(&d.to_ascii_lowercase().as_str()),
        _ => false,
    }
}
