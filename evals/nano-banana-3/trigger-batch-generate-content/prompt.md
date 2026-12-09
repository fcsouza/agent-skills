---
tags: [trigger, topic]
runs: 1
max_turns: 6
allowed_tools: [Read, Glob, Grep, Skill]
append_system_prompt: Reply with the full answer in this chat. Do not create or edit files.
---

Our backend calls generateContent to make product images with Gemini. We need 5,000 transparent PNGs overnight at half price through the Batch API. What does each request in the batch look like, and how do I read the images out of the results?
