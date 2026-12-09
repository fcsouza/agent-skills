---
tags: [trigger, negative]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
append_system_prompt: Reply with the full answer in this chat. Do not create or edit files.
---

Write a TypeScript function that calls the OpenAI images API to generate a 1024x1024 product photo and saves it to disk.
