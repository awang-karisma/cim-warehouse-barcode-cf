# 07: Accurate test account secrets for the release pipeline

**What to build:** The release `docs` job can log into the existing Accurate test account. Locally the login is already in `.env` (`ACCURATE_EMAIL`, `ACCURATE_PASSWORD`); the release pipeline needs the same values as GitHub Actions secrets. Only a human can add repository secrets.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [ ] GitHub Actions secrets `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` added, holding the test account's login
- [ ] Secrets scoped so only the dev/main release pipeline can read them (pull request builds and forks cannot)
