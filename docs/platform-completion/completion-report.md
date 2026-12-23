# FinForge — External Credentials & Deployment Readiness

## External Credentials Checklist (`.env` only, never committed)
- **Local AI (Ollama):** `AI_PROVIDER=ollama`, `OLLAMA_BASE_URL=http://host.docker.internal:11434`, `OLLAMA_MODEL=<model>`
- **Cloud AI (Optional):** `AI_PROVIDER=gemini` (`GEMINI_API_KEY`, `GEMINI_MODEL`) or `groq` (`GROQ_API_KEY`, `GROQ_MODEL`) or `xai` (`XAI_API_KEY`, `XAI_MODEL`)
- **SMTP / Brevo Email:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USE_SSL`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_SENDER_EMAIL`
- **OAuth (Optional):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`

## Platform Completion & Deployment Notes
- Migrations `0001` through `0016_data_ecosystem` are backward-compatible and additive.
- Security controls (ownership isolation, path-containment, mass-assignment allowlists, JWT `token_version`, upload size limits, rate limiting) remain intact and verified.
