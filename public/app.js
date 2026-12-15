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
    result.textContent = error.message;
  }
});

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = value;
  return span.innerHTML;
}
