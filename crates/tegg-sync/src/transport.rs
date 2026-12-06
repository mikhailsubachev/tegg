//! §4: requests and responses as data (D-2705). The Android shell implements `Transport`; tests use `StubTransport`.

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
/// No DELETE: no request can delete anything (FR-SYN-20 AC-3).
pub enum Method {
    Get,
    Post,
    Patch,
    Put,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HttpRequest {
    pub method: Method,
    pub url: String,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct HttpResponse {
    pub status: u16,
    pub headers: Vec<(String, String)>,
    pub body: Vec<u8>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum TransportError {
    Offline,
    Timeout,
    /// Not allowed, before any socket.
    Refused(String),
    Other(String),
}

pub trait Transport: Send + Sync {
    fn send(&self, req: &HttpRequest) -> Result<HttpResponse, TransportError>;
    /// Streams the body into `out` (downloads); the returned response has an empty body. Default: `send`, then write.
    fn send_to(&self, req: &HttpRequest, out: &mut dyn std::io::Write) -> Result<HttpResponse, TransportError> {
        let mut r = self.send(req)?;
        out.write_all(&r.body).map_err(|e| TransportError::Other(e.to_string()))?;
        r.body.clear();
        Ok(r)
    }
}
