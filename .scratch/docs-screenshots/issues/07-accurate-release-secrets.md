# 07: Accurate test account secrets for the refresh-screenshots workflow

**What to build:** The **Refresh docs screenshots** workflow (run by hand from the Actions tab) can log into the existing Accurate test account and include the Accurate images in its pull request. Locally the login is already in `.env` (`ACCURATE_EMAIL`, `ACCURATE_PASSWORD`); the workflow needs the same values as GitHub Actions secrets. Only a human can add repository secrets. Builds and releases no longer use them: they ship the committed screenshots.

**Blocked by:** None (can start immediately)

**Status:** ready-for-human

- [ ] GitHub Actions secrets `ACCURATE_EMAIL` and `ACCURATE_PASSWORD` added, holding the test account's login
- [ ] `REPOSITORY_PUSH_ACCESS` can open pull requests, so CI runs on the refresh pull request (or "Allow GitHub Actions to create pull requests" is on, if the default token is used)
