//! The native client's instance policy. It never deals in bearer tokens.
use url::Url;

pub const OFFICIAL_INSTANCE: &str = "https://trycord-api.wispbyte.app";

/// A network origin, not a page or a URL carrying credentials.
/// HTTPS is required except for loopback development.
pub fn instance_origin(input: &str) -> Result<String, &'static str> {
    let candidate = input.trim();
    if candidate.len() > 512 || candidate.chars().any(|c| c.is_control() || c == '\\') {
        return Err("Enter a valid server address.");
    }
    let (_, raw_address) = candidate
        .split_once("://")
        .ok_or("Enter a full HTTPS server address.")?;
    let authority = raw_address.strip_suffix('/').unwrap_or(raw_address);
    let url = Url::parse(candidate).map_err(|_| "Enter a full HTTPS server address.")?;
    if authority.is_empty()
        || authority.contains(['@', '/', '?', '#'])
        || url.host().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.query().is_some()
        || url.fragment().is_some()
        || url.path() != "/"
    {
        return Err("Enter just the server origin, without credentials or a page path.");
    }
    match (url.scheme(), url.host()) {
        ("https", _) => {}
        ("http", Some(url::Host::Domain("localhost"))) => {}
        ("http", Some(url::Host::Ipv4(ip))) if ip.is_loopback() => {}
        ("http", Some(url::Host::Ipv6(ip))) if ip.is_loopback() => {}
        _ => return Err("Use HTTPS for self-hosted servers. HTTP is for local development only."),
    }
    Ok(url.origin().ascii_serialization())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_exact_origins_and_ports() {
        assert_eq!(
            instance_origin(OFFICIAL_INSTANCE),
            Ok(OFFICIAL_INSTANCE.into())
        );
        assert_eq!(
            instance_origin(" HTTPS://chat.EXAMPLE.com:8443/ "),
            Ok("https://chat.example.com:8443".into())
        );
        assert_eq!(
            instance_origin("https://chat.example.com:443"),
            Ok("https://chat.example.com".into())
        );
        assert_eq!(
            instance_origin("http://[::1]:9971"),
            Ok("http://[::1]:9971".into())
        );
    }

    #[test]
    fn rejects_credentials_pages_redirect_like_inputs_and_remote_plaintext() {
        for value in [
            "chat.example.com",
            "https://user:pass@chat.example.com",
            "https://@chat.example.com",
            "https://chat.example.com/path",
            "https://chat.example.com/?invite=code",
            "https:chat.example.com",
            "https://chat.example.com/a/..",
            "https://chat.example.com/#invite",
            "https://chat.example.com\\@other.example",
            "file:///test",
            "//chat.example.com",
            "http://localhost.example.com",
            "http://192.168.1.2:9971",
            "http://[::]:9971",
        ] {
            assert!(instance_origin(value).is_err(), "{value}");
        }
    }
}
