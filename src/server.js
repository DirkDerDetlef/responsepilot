import http from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const publicDir = path.join(rootDir, "public");
const dataDir = path.join(rootDir, "data");
const leadsFile = path.join(dataDir, "leads.json");
const port = Number(process.env.PORT || 3000);
const adminApiKey = process.env.ADMIN_API_KEY;
const aiApiUrl = process.env.AI_API_URL;
const aiApiKey = process.env.AI_API_KEY;
const aiModel = process.env.AI_MODEL || "gpt-4o-mini";
const requestLimits = new Map();

await mkdir(dataDir, { recursive: true });

async function readLeads() {
  try {
    return JSON.parse(await readFile(leadsFile, "utf8"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return [];
  }
}

async function saveLead(lead) {
  const leads = await readLeads();
  leads.unshift(lead);
  await writeFile(leadsFile, JSON.stringify(leads.slice(0, 1000), null, 2));
}

export function analyzeLead({ name = "", email = "", message = "", source = "website", locale = "en" }) {
  const text = `${name} ${email} ${message}`.toLowerCase();
  const urgentTerms = ["urgent", "asap", "today", "emergency", "now", "immediately", "outage"];
  const purchaseTerms = ["quote", "pricing", "price", "buy", "purchase", "demo", "schedule", "book", "proposal"];
  const spamTerms = ["seo guarantee", "cheap traffic", "free bitcoin", "make money fast"];

  let priority = "normal";
  if (urgentTerms.some((term) => text.includes(term))) priority = "urgent";
  if (spamTerms.some((term) => text.includes(term))) priority = "spam";

  const intent = priority === "spam"
    ? "spam"
    : purchaseTerms.some((term) => text.includes(term))
      ? "sales"
      : "question";

  const action = {
    spam: "Do not respond; archive after review.",
    urgent: "Notify an owner immediately and offer the next available slot.",
    sales: "Reply with a tailored next step and request a 15-minute call.",
    question: "Answer the question and offer a relevant call only if needed."
  }[intent];

  const localizedDraft = {
    es: {
      urgent: `Hola ${name || "tienes"}, gracias por tu mensaje. Podemos ayudarte. Indícanos cuándo te viene bien y el mejor número para contactar contigo.`,
      sales: `Hola ${name || "tienes"}, gracias por tu interés. ¿Podemos programar una llamada de 15 minutos para entender tus necesidades y recomendar el siguiente paso?`,
      question: `Hola ${name || "tienes"}, gracias por tu mensaje. ¿Qué resultado quieres conseguir?`
    },
    fr: {
      urgent: `Bonjour ${name || "à vous"}, merci pour votre message. Nous pouvons vous aider. Indiquez-nous quand vous êtes disponible et le meilleur numéro pour vous joindre.`,
      sales: `Bonjour ${name || "à vous"}, merci pour votre intérêt. Pouvons-nous programmer un appel de 15 minutes pour comprendre vos besoins et proposer la prochaine étape ?`,
      question: `Bonjour ${name || "à vous"}, merci pour votre message. Quel résultat souhaitez-vous obtenir ?`
    },
    de: {
      urgent: `Hallo ${name || "zusammen"}, vielen Dank für Ihre Nachricht. Wir können helfen. Bitte nennen Sie Ihren Wunschtermin und eine Rufnummer.`,
      sales: `Hallo ${name || "zusammen"}, vielen Dank für Ihr Interesse. Könnten wir einen 15-minütigen Termin vereinbaren, um Ihre Anforderungen zu besprechen?`,
      question: `Hallo ${name || "zusammen"}, vielen Dank für Ihre Nachricht. Welches Ziel möchten Sie erreichen?`
    },
    pt: {
      urgent: `Olá ${name || "tudo bem"}, obrigado pela mensagem. Podemos ajudar. Informe seu horário preferido e o melhor número para contato.`,
      sales: `Olá ${name || "tudo bem"}, obrigado pelo interesse. Podemos agendar uma conversa de 15 minutos para entender suas necessidades e indicar o próximo passo?`,
      question: `Olá ${name || "tudo bem"}, obrigado pela mensagem. Qual resultado você deseja alcançar?`
    }
  };
  const drafts = localizedDraft[locale] || {
    spam: "",
    urgent: `Hi ${name || "there"}, thanks for reaching out. We can help with this. Please reply with your preferred time and the best number to reach you.`,
    sales: `Hi ${name || "there"}, thanks for your interest. We would be happy to help. Could we schedule a 15-minute call to understand your needs and recommend the right next step?`,
    question: `Hi ${name || "there"}, thanks for your message. I reviewed your request and can clarify the details. What outcome are you trying to achieve?`
  };
  const draft = intent === "spam" ? "" : drafts[intent];

  return { priority, intent, action, draft, source, locale };
}

export async function improveDraft(lead) {
  if (!aiApiUrl || !aiApiKey) return lead.draft;

  const prompt = [
    `Write a concise, professional reply for a B2B lead in locale "${lead.locale || "en"}".`,
    "Do not make promises or invent prices.",
    "Ask for one useful next step.",
    `Customer name: ${lead.name || "unknown"}`,
    `Intent: ${lead.intent}`,
    `Urgency: ${lead.priority}`,
    `Message: ${lead.message}`
  ].join("\n");

  try {
    const response = await fetch(aiApiUrl, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${aiApiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: aiModel,
        messages: [
          { role: "system", content: "You prepare drafts for human approval. Never claim to send or complete actions." },
          { role: "user", content: prompt }
        ],
        temperature: 0.3,
        max_tokens: 180
      }),
      signal: AbortSignal.timeout(8000)
    });
    if (!response.ok) return lead.draft;
    const payload = await response.json();
    const draft = payload.choices?.[0]?.message?.content?.trim();
    return draft && draft.length <= 2000 ? draft : lead.draft;
  } catch {
    return lead.draft;
  }
}

function isRateLimited(ip) {
  const now = Date.now();
  const windowMs = 60_000;
  const limit = 30;
  const entry = requestLimits.get(ip) || { count: 0, resetAt: now + windowMs };

  if (now >= entry.resetAt) {
    entry.count = 0;
    entry.resetAt = now + windowMs;
  }
  entry.count += 1;
  requestLimits.set(ip, entry);
  return entry.count > limit;
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY"
  });
  res.end(JSON.stringify(body));
}

function sendFile(res, filePath) {
  const contentTypes = {
    ".html": "text/html; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".svg": "image/svg+xml"
  };
  readFile(filePath)
    .then((content) => {
      res.writeHead(200, {
        "Content-Type": contentTypes[path.extname(filePath)] || "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "X-Frame-Options": "DENY"
      });
      res.end(content);
    })
    .catch(() => {
      res.writeHead(404);
      res.end("Not found");
    });
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : {};
}

export function createServer() {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader("X-Frame-Options", "DENY");

      const ip = req.socket.remoteAddress || "unknown";
      if (req.method === "POST" && isRateLimited(ip)) {
        sendJson(res, 429, { error: "Too many requests. Please try again later." });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/health") {
        sendJson(res, 200, { status: "ok" });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/leads") {
        if (adminApiKey && req.headers["x-admin-key"] !== adminApiKey) {
          sendJson(res, 401, { error: "Unauthorized." });
          return;
        }
        sendJson(res, 200, { leads: await readLeads() });
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/leads.csv") {
        if (adminApiKey && req.headers["x-admin-key"] !== adminApiKey) {
          sendJson(res, 401, { error: "Unauthorized." });
          return;
        }
        const leads = await readLeads();
        const escapeCsv = (value) => `"${String(value ?? "").replaceAll('"', '""')}"`;
        const header = ["id", "createdAt", "name", "email", "message", "locale", "priority", "intent"];
        const rows = leads.map((lead) => [
          lead.id,
          lead.createdAt,
          lead.name,
          lead.email,
          lead.message,
          lead.locale,
          lead.priority,
          lead.intent
        ].map(escapeCsv).join(","));
        res.writeHead(200, {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": "attachment; filename=\"responsepilot-leads.csv\"",
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff"
        });
        res.end([header.map(escapeCsv).join(","), ...rows].join("\n"));
        return;
      }

      if (req.method === "GET" && url.pathname === "/api/metrics") {
        if (adminApiKey && req.headers["x-admin-key"] !== adminApiKey) {
          sendJson(res, 401, { error: "Unauthorized." });
          return;
        }
        const leads = await readLeads();
        const totals = leads.reduce((acc, lead) => {
          acc.total += 1;
          acc[lead.priority] = (acc[lead.priority] || 0) + 1;
          acc[lead.intent] = (acc[lead.intent] || 0) + 1;
          return acc;
        }, { total: 0 });
        sendJson(res, 200, totals);
        return;
      }

      if (req.method === "POST" && url.pathname === "/api/leads") {
        const body = await readJson(req);
        const message = typeof body.message === "string" ? body.message.trim() : "";
        if (!message || message.length > 5000) {
          sendJson(res, 400, { error: "Message is required and must be at most 5000 characters." });
          return;
        }

        const lead = {
          id: crypto.randomUUID(),
          name: typeof body.name === "string" ? body.name.trim().slice(0, 200) : "",
          email: typeof body.email === "string" ? body.email.trim().slice(0, 254) : "",
          message,
          createdAt: new Date().toISOString(),
          ...analyzeLead(body)
        };
        lead.draft = await improveDraft(lead);
        await saveLead(lead);
        sendJson(res, 201, { lead });
        return;
      }

      const requested = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!requested.includes("..")) sendFile(res, path.join(publicDir, requested));
      else sendJson(res, 400, { error: "Bad path" });
    } catch (error) {
      sendJson(res, error instanceof SyntaxError ? 400 : 500, {
        error: error instanceof SyntaxError ? "Invalid JSON." : "Internal server error."
      });
    }
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  createServer().listen(port, "0.0.0.0", () => {
    console.log(`ResponsePilot listening on http://0.0.0.0:${port}`);
  });
}
