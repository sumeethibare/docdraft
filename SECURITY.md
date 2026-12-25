# Security Policy

## Supported Versions

| Version | Supported |
| ------- | --------- |
| 0.1.x   | Yes       |

## Reporting a Vulnerability

If you discover a security vulnerability in `docdraft`, please report it privately through GitHub Security Advisories rather than opening a public issue:

- [Report a vulnerability](https://github.com/sumeethibare/autodocs/security/advisories/new)

Include the following details in your report:

- A description of the vulnerability and its potential impact.
- Steps to reproduce or a minimal proof of concept.
- The `docdraft` version and Node.js version affected.

`isuh & co` maintainers will acknowledge receipt promptly, investigate the issue, and coordinate a fix and disclosure timeline with you.

## Security Model

`docdraft` runs locally using the TypeScript compiler API to parse source files statically. It does not execute scanned project code, make network requests, or send source code to external services.
