# ResponsePilot

ResponsePilot is a lead-response operations MVP for B2B service businesses.

## Run

```bash
npm start
```

Open `http://localhost:3000`.

## Production configuration

Copy `.env.example` to `.env` and configure:

- `ADMIN_API_KEY` protects lead-list access.
- `AI_API_URL` and `AI_API_KEY` enable optional OpenAI-compatible draft improvement.
- `AI_MODEL` selects the model.

Without AI credentials, ResponsePilot uses local deterministic drafts.

## Test

```bash
npm test
```
