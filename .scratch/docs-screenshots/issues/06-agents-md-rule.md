# 06: AGENTS.md rule, how-to doc and check

**What to build:** An agent adding or changing a user-facing page, section or feature knows to add its screenshots and is stopped by a failing test when it gets the references wrong. AGENTS.md gains a short, front-loaded rule pointing to an agent how-to doc that covers the capture-list fields, the docs component, running the capture, and the seam A test.

**Blocked by:** 01 (First app screenshot, end to end)

**Status:** ready-for-agent

- [ ] Rule written per the writing-for-agents guidance: trigger first, one line per branch, details behind the pointer
- [ ] How-to doc explains: when an entry is needed, how to judge none/one/several per section, both-language references, running the capture locally, reading the skipped report
- [ ] The rule's trigger covers new pages, new sections and changed screens
- [ ] Seam A test failure messages tell the agent what to fix
