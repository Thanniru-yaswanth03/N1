/**
 * Offline HTTP Status Code Registry aligned with the IANA HTTP Status Code Registry.
 * Zero external runtime requests.
 */

export type HttpStatusCategory = 'standard' | 'provisional' | 'deprecated' | 'reserved' | 'unofficial';

export interface HttpStatusEntry {
  code: number;
  name: string;
  desc: string;
  rfc: string;
  status: HttpStatusCategory;
}

export const HTTP_STATUS_CODES: HttpStatusEntry[] = [
  // 1xx Informational
  { code: 100, name: 'Continue', desc: 'The server received the request headers. The client can proceed to send the request body.', rfc: 'RFC 9110', status: 'standard' },
  { code: 101, name: 'Switching Protocols', desc: 'The server agreed to switch protocols as requested (for example, upgrading HTTP to WebSocket).', rfc: 'RFC 9110', status: 'standard' },
  { code: 102, name: 'Processing', desc: 'WebDAV informational response indicating the server is still working on the request.', rfc: 'RFC 2518 (Deprecated)', status: 'deprecated' },
  { code: 103, name: 'Early Hints', desc: 'Lets the browser start preloading resources while the server prepares the final response.', rfc: 'RFC 8297', status: 'standard' },
  { code: 104, name: 'Upload Resumption Supported', desc: 'Temporary registration indicating the server supports pausing and resuming interrupted HTTP uploads.', rfc: 'IANA Temporary (IETF Draft)', status: 'provisional' },

  // 2xx Success
  { code: 200, name: 'OK', desc: 'Standard success response. The request worked and the response contains the expected result.', rfc: 'RFC 9110', status: 'standard' },
  { code: 201, name: 'Created', desc: 'The request succeeded and created a new resource on the server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 202, name: 'Accepted', desc: 'The server accepted the request for background processing, but has not finished yet.', rfc: 'RFC 9110', status: 'standard' },
  { code: 203, name: 'Non-Authoritative Information', desc: 'Success response whose metadata was modified by a transforming proxy rather than the origin server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 204, name: 'No Content', desc: 'The request succeeded and there is no response body to return.', rfc: 'RFC 9110', status: 'standard' },
  { code: 205, name: 'Reset Content', desc: 'The request succeeded; the client should reset the document view (such as clearing a form).', rfc: 'RFC 9110', status: 'standard' },
  { code: 206, name: 'Partial Content', desc: 'The server is sending only part of a resource in response to a Range header (common for video seeking and resumed downloads).', rfc: 'RFC 9110', status: 'standard' },
  { code: 207, name: 'Multi-Status', desc: 'WebDAV response conveying separate status results for multiple independent operations.', rfc: 'RFC 4918', status: 'standard' },
  { code: 208, name: 'Already Reported', desc: 'WebDAV response avoiding repeated listing of internal members already reported earlier.', rfc: 'RFC 5842', status: 'standard' },
  { code: 226, name: 'IM Used', desc: 'The server fulfilled a GET request with one or more instance manipulations applied to the resource.', rfc: 'RFC 3229', status: 'standard' },

  // 3xx Redirection
  { code: 300, name: 'Multiple Choices', desc: 'More than one possible representation exists for the requested resource.', rfc: 'RFC 9110', status: 'standard' },
  { code: 301, name: 'Moved Permanently', desc: 'The resource has permanently moved to a new URL. Update bookmarks and links to the new address.', rfc: 'RFC 9110', status: 'standard' },
  { code: 302, name: 'Found', desc: 'The resource is temporarily available at a different URL.', rfc: 'RFC 9110', status: 'standard' },
  { code: 303, name: 'See Other', desc: 'Directs the client to fetch another URL using a GET request (commonly after submitting a form).', rfc: 'RFC 9110', status: 'standard' },
  { code: 304, name: 'Not Modified', desc: 'The cached copy is still current, so the server returned no body.', rfc: 'RFC 9110', status: 'standard' },
  { code: 305, name: 'Use Proxy', desc: 'Deprecated status originally requiring access through a specified proxy.', rfc: 'RFC 9110 (Deprecated)', status: 'deprecated' },
  { code: 306, name: '(Unused)', desc: 'Reserved and no longer used. Was previously Switch Proxy in an old draft.', rfc: 'RFC 9110 (Reserved)', status: 'reserved' },
  { code: 307, name: 'Temporary Redirect', desc: 'Temporarily moved to another URL; the client must keep the same HTTP method and body.', rfc: 'RFC 9110', status: 'standard' },
  { code: 308, name: 'Permanent Redirect', desc: 'Permanently moved to another URL; the client must keep the same HTTP method and body.', rfc: 'RFC 9110', status: 'standard' },

  // 4xx Client Error
  { code: 400, name: 'Bad Request', desc: 'The server could not understand or validate the request (for example, malformed JSON or invalid parameters).', rfc: 'RFC 9110', status: 'standard' },
  { code: 401, name: 'Unauthorized', desc: 'Authentication is required, missing, or invalid. Sign in or provide valid credentials.', rfc: 'RFC 9110', status: 'standard' },
  { code: 402, name: 'Payment Required', desc: 'Reserved for future use; sometimes returned by APIs when billing or subscription limits are hit.', rfc: 'RFC 9110 (Reserved)', status: 'reserved' },
  { code: 403, name: 'Forbidden', desc: 'The server understood the request but refuses to grant access to this resource.', rfc: 'RFC 9110', status: 'standard' },
  { code: 404, name: 'Not Found', desc: 'The requested resource does not exist at this URL (or is hidden from the requester).', rfc: 'RFC 9110', status: 'standard' },
  { code: 405, name: 'Method Not Allowed', desc: 'The HTTP method (such as POST or DELETE) is not supported for this URL.', rfc: 'RFC 9110', status: 'standard' },
  { code: 406, name: 'Not Acceptable', desc: 'The server cannot return a response matching the client Accept headers.', rfc: 'RFC 9110', status: 'standard' },
  { code: 407, name: 'Proxy Authentication Required', desc: 'Authentication with an intermediate proxy server is required first.', rfc: 'RFC 9110', status: 'standard' },
  { code: 408, name: 'Request Timeout', desc: 'The server closed the connection because the client took too long to finish sending the request.', rfc: 'RFC 9110', status: 'standard' },
  { code: 409, name: 'Conflict', desc: 'The request conflicts with the current state of the resource (such as a duplicate record or version clash).', rfc: 'RFC 9110', status: 'standard' },
  { code: 410, name: 'Gone', desc: 'The resource was permanently removed and no replacement URL is known.', rfc: 'RFC 9110', status: 'standard' },
  { code: 411, name: 'Length Required', desc: 'The server requires a valid Content-Length header on the request.', rfc: 'RFC 9110', status: 'standard' },
  { code: 412, name: 'Precondition Failed', desc: 'A conditional header (such as If-Match) did not match the resource state on the server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 413, name: 'Content Too Large', desc: 'The uploaded payload exceeds the maximum size allowed by the server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 414, name: 'URI Too Long', desc: 'The requested URL is longer than the server is willing to process.', rfc: 'RFC 9110', status: 'standard' },
  { code: 415, name: 'Unsupported Media Type', desc: 'The request body format or Content-Type is not supported by this endpoint.', rfc: 'RFC 9110', status: 'standard' },
  { code: 416, name: 'Range Not Satisfiable', desc: 'The requested byte range falls outside the actual size of the resource.', rfc: 'RFC 9110', status: 'standard' },
  { code: 417, name: 'Expectation Failed', desc: 'The server cannot meet the requirement specified in the Expect request header.', rfc: 'RFC 9110', status: 'standard' },
  { code: 418, name: '(Unused)', desc: 'Officially reserved and unused in HTTP semantics (RFC 9110 §15.5.19). Historically famous as the 1998 HTCPCP April Fools\' joke "I\'m a teapot" (RFC 2324).', rfc: 'RFC 9110 (Unused / Reserved)', status: 'reserved' },
  { code: 421, name: 'Misdirected Request', desc: 'The request was sent to a server that cannot produce a response for this host/authority.', rfc: 'RFC 9110', status: 'standard' },
  { code: 422, name: 'Unprocessable Content', desc: 'The request syntax was valid, but semantic validation failed (common for form or schema errors).', rfc: 'RFC 9110', status: 'standard' },
  { code: 423, name: 'Locked', desc: 'WebDAV response indicating the target resource is currently locked.', rfc: 'RFC 4918', status: 'standard' },
  { code: 424, name: 'Failed Dependency', desc: 'WebDAV response meaning this request failed because an earlier dependent request failed.', rfc: 'RFC 4918', status: 'standard' },
  { code: 425, name: 'Too Early', desc: 'The server refuses to risk processing a replayed TLS early-data request.', rfc: 'RFC 8470', status: 'standard' },
  { code: 426, name: 'Upgrade Required', desc: 'The client must switch to a newer or different protocol (listed in the Upgrade header).', rfc: 'RFC 9110', status: 'standard' },
  { code: 428, name: 'Precondition Required', desc: 'The server requires the request to be conditional (e.g. include If-Match) to prevent lost updates.', rfc: 'RFC 6585', status: 'standard' },
  { code: 429, name: 'Too Many Requests', desc: 'Rate limit exceeded. Wait before retrying (check Retry-After header if provided).', rfc: 'RFC 6585', status: 'standard' },
  { code: 431, name: 'Request Header Fields Too Large', desc: 'One or more request headers (often cookies or tokens) exceeded server limits.', rfc: 'RFC 6585', status: 'standard' },
  { code: 451, name: 'Unavailable For Legal Reasons', desc: 'Access is restricted due to a legal demand, takedown, or regional regulation.', rfc: 'RFC 7725', status: 'standard' },

  // 5xx Server Error
  { code: 500, name: 'Internal Server Error', desc: 'Unexpected error occurred on the server while handling the request.', rfc: 'RFC 9110', status: 'standard' },
  { code: 501, name: 'Not Implemented', desc: 'The server does not support the HTTP method or capability needed to fulfill the request.', rfc: 'RFC 9110', status: 'standard' },
  { code: 502, name: 'Bad Gateway', desc: 'A proxy or gateway received an invalid or broken response from an upstream server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 503, name: 'Service Unavailable', desc: 'The server is temporarily overloaded or down for maintenance. Try again shortly.', rfc: 'RFC 9110', status: 'standard' },
  { code: 504, name: 'Gateway Timeout', desc: 'A proxy or gateway did not receive a timely response from an upstream server.', rfc: 'RFC 9110', status: 'standard' },
  { code: 505, name: 'HTTP Version Not Supported', desc: 'The server does not support the HTTP protocol version used in the request.', rfc: 'RFC 9110', status: 'standard' },
  { code: 506, name: 'Variant Also Negotiates', desc: 'Server configuration error during transparent content negotiation.', rfc: 'RFC 2295', status: 'standard' },
  { code: 507, name: 'Insufficient Storage', desc: 'WebDAV response indicating the server cannot store the representation needed to complete the request.', rfc: 'RFC 4918', status: 'standard' },
  { code: 508, name: 'Loop Detected', desc: 'WebDAV response indicating an infinite loop was encountered while processing the request.', rfc: 'RFC 5842', status: 'standard' },
  { code: 510, name: 'Not Extended', desc: 'Further extensions to the request are required. Marked Historic/Obsolete by IANA.', rfc: 'RFC 2774 (Historic)', status: 'deprecated' },
  { code: 511, name: 'Network Authentication Required', desc: 'The client must authenticate with the network first (common on Wi-Fi captive portals).', rfc: 'RFC 6585', status: 'standard' },
];
