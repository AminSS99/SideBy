# Security Policy

## Supported versions

SideBy does not publish tagged releases. The `main` branch is the supported line, and the live deployment follows it.

| Version | Supported |
| ------- | --------- |
| `main`  | :white_check_mark: |
| Other branches and forks | :x: |

## Reporting a vulnerability

Please do not open a public issue, pull request, or discussion for a security problem.

Email **snapsolvework@gmail.com** with `SECURITY` in the subject line, and include:

- A description of the issue and its impact
- Steps to reproduce, or a proof of concept
- The affected file, route, or commit, if you know it

We aim to acknowledge reports within 48 hours and will keep you updated while we work on a fix. Reporters are credited in release notes unless they prefer to stay anonymous. Please give us reasonable time to fix the issue before any public disclosure.

If you find a live credential (an API key, token, or password) in this repository or its history, report it through the same channel. Do not use it, and do not share it further.

## Scope

In scope: the code in this repository and the deployed SideBy application.

Out of scope: denial-of-service testing against third-party providers, social engineering, and issues that require a compromised user device.

## Security measures

- Authentication with Clerk; API routes require a verified session through `requireAuth()`
- Ownership checks on comparison, workspace, and team routes
- Rate limits and daily quotas on expensive endpoints, returning `429` with `Retry-After`
- Input validation with Zod
- Content Security Policy and other security headers in `frontend/vercel.json`
- CSRF protection for cookie sessions
- Clerk and Slack webhook signature verification
- Outbound webhook URLs must use HTTPS, and non-public network ranges are blocked
- API keys are stored hashed, scoped, and revocable
- Provider API keys are used only on the server

## Self-hosting checklist

- Set `NODE_ENV=production`
- Configure every variable listed in `frontend/.env.example`, and use production keys rather than development keys
- Keep `CLERK_AUTHORIZED_PARTIES` limited to your own origins
- Use TLS for database connections and authenticated connections to Redis
- Never commit `.env` files; only `*.example` templates belong in the repository
- Configure backups for your database
- Run `pnpm audit` regularly and update dependencies that have known issues
