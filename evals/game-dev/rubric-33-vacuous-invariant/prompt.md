---
tags: [rubric, engineering, testing]
runs: 1
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
append_system_prompt: Reply with the full answer in this chat. Do not create or edit files.
---

I wrote a test that runs 10,000 random ticks of my game and asserts no player ever has negative gold. It has always passed. Can I trust it?
