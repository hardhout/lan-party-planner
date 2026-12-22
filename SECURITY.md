# Security Policy

## Supported Versions

LAN Party Planner is distributed primarily as container images (`ghcr.io/hardhout/lan-party-planner`). Security updates are released directly to the `latest` tag and current build versions.

| Version | Supported          |
| ------- | ------------------ |
| latest  | :white_check_mark: |
| 1.0.x   | :white_check_mark: |
| < 1.0   | :x:                |

We strongly encourage running containers with `pull_policy: always` to stay current with security fixes.

## Reporting a Vulnerability

**Please do not report security vulnerabilities through public GitHub issues, discussions, or pull requests.**

To report a vulnerability privately:

1. Go to the **Security** tab of this repository.
2. Under **Reporting**, click **Report a vulnerability** to open an advisory draft.
3. Provide a clear description of the issue, including steps to reproduce, affected endpoints, and potential impact.

### What to Expect

- **Initial Response**: We aim to acknowledge reports within 48 to 72 hours.
- **Assessment**: We will evaluate the severity, confirm reproduction, and discuss potential remedies with you privately within the GitHub advisory.
- **Resolution**: Once a fix is verified, it will be committed to `main`, published automatically to GitHub Container Registry, and credited in the release advisory (unless you prefer to remain anonymous).

## Scope

### In Scope
- Authentication or session bypasses
- Privilege escalation (e.g., non-organizers bypassing permissions or approval workflows)
- Credential exposure (such as game server panel API keys or passwords)
- Stored or reflected Cross-Site Scripting (XSS)
- Unauthorized data access or SQL injection

### Out of Scope
- Attacks requiring physical or root access to the host operating system or raw SQLite database file
- Denial-of-service against a local home network or private LAN instance
- Vulnerabilities in third-party services or panels (e.g., AMP or Pterodactyl) outside this application's integration code
