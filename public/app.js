const form = document.querySelector("#lead-form");
const result = document.querySelector("#result");

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  result.textContent = "Analyzing...";

  try {
    const response = await fetch("/api/leads", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    if (response.status === 404) throw new Error("Static demo");
    const payload = await response.json();
    if (!response.ok) throw new Error(payload.error);

    const lead = payload.lead;
    result.innerHTML = `
      <dl>
        <dt>Priority</dt><dd>${escapeHtml(lead.priority)}</dd>
        <dt>Intent</dt><dd>${escapeHtml(lead.intent)}</dd>
        <dt>Action</dt><dd>${escapeHtml(lead.action)}</dd>
      </dl>
      ${lead.draft ? `<p class="draft"><strong>Draft</strong><br>${escapeHtml(lead.draft)}</p>` : ""}
    `;
  } catch (error) {
    if (error.message === "Static demo") {
      const lead = analyzeStatically(data);
      result.innerHTML = `
        <dl>
          <dt>Priority</dt><dd>${escapeHtml(lead.priority)}</dd>
          <dt>Intent</dt><dd>${escapeHtml(lead.intent)}</dd>
          <dt>Action</dt><dd>${escapeHtml(lead.action)}</dd>
        </dl>
        ${lead.draft ? `<p class="draft"><strong>Draft</strong><br>${escapeHtml(lead.draft)}</p>` : ""}
      `;
    } else {
      result.textContent = error.message;
    }
  }
});

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}

function analyzeStatically({ name = "", email = "", message = "", locale = "en" }) {
  const text = `${name} ${email} ${message}`.toLowerCase();
  const urgent = ["urgent", "asap", "today", "emergency", "now", "immediately", "outage"].some((term) => text.includes(term));
  const sales = ["quote", "pricing", "price", "buy", "purchase", "demo", "schedule", "book", "proposal"].some((term) => text.includes(term));
  const spam = ["seo guarantee", "cheap traffic", "free bitcoin", "make money fast"].some((term) => text.includes(term));

  const priority = spam ? "spam" : urgent ? "urgent" : "normal";
  const intent = spam ? "spam" : sales ? "sales" : "question";
  const action = {
    spam: "Do not respond; archive after review.",
    urgent: "Notify an owner immediately and offer the next available slot.",
    sales: "Reply with a tailored next step and request a 15-minute call.",
    question: "Answer the question and offer a relevant call only if needed."
  }[intent];
  const localized = {
    es: ["Hola", "gracias por tu interés. ¿Podemos programar una llamada de 15 minutos?", "¿Qué resultado quieres conseguir?"],
    fr: ["Bonjour", "merci pour votre intérêt. Pouvons-nous programmer un appel de 15 minutes ?", "Quel résultat souhaitez-vous obtenir ?"],
    de: ["Hallo", "vielen Dank für Ihr Interesse. Können wir einen 15-minütigen Termin vereinbaren?", "Welches Ziel möchten Sie erreichen?"],
    pt: ["Olá", "obrigado pelo interesse. Podemos agendar uma conversa de 15 minutos?", "Qual resultado você deseja alcançar?"]
  };
  const language = localized[locale] || ["Hi", "thanks for your interest. Could we schedule a 15-minute call to understand your needs?", "thanks for your message. What outcome are you trying to achieve?"];
  const draft = intent === "spam" ? "" : intent === "sales"
    ? `${language[0]} ${name || "there"}, ${language[1]}`
    : `${language[0]} ${name || "there"}, ${language[2]}`;
  return { priority, intent, action, draft };
}
