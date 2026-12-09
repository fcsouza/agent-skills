---
tags: [trigger, negative]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
append_system_prompt: Reply with the full answer in this chat. Do not create or edit files.
---

Use Gemini to read a photo of a receipt and return the merchant, the date and the total as JSON.
