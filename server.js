const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");

const port = Number(process.env.PORT || 5173);
const host = process.env.HOST || "0.0.0.0";
const root = __dirname;
const apiKey = process.env.OPENAI_API_KEY;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
};

const server = http.createServer(async (request, response) => {
  try {
    if (request.method === "POST" && request.url === "/api/transcribe") {
      await transcribe(request, response);
      return;
    }

    if (request.method === "POST" && request.url === "/api/summarize") {
      await summarize(request, response);
      return;
    }

    if (request.method === "POST" && request.url === "/api/follow-up") {
      await followUp(request, response);
      return;
    }

    if (request.url?.startsWith("/api/")) {
      sendJson(response, 404, {
        error: "API route not found. Restart `node server.js` so the latest AI routes are loaded.",
      });
      return;
    }

    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method not allowed" });
      return;
    }

    serveStatic(request, response);
  } catch (error) {
    sendJson(response, 500, { error: error.message || "Unexpected server error" });
  }
});

server.listen(port, host, () => {
  console.log(`Quiet Connect running at http://${host}:${port}`);
  console.log("AI routes enabled: POST /api/transcribe, POST /api/summarize, POST /api/follow-up");
});

async function transcribe(request, response) {
  if (!apiKey) {
    sendJson(response, 500, { error: "Set OPENAI_API_KEY before starting the server." });
    return;
  }

  const body = await readJsonBody(request);
  if (!body.audioBase64 || !body.mimeType) {
    sendJson(response, 400, { error: "Missing audio payload." });
    return;
  }

  const audioBuffer = Buffer.from(body.audioBase64, "base64");
  const extension = mimeToExtension(body.mimeType);
  const blob = new Blob([audioBuffer], { type: body.mimeType });
  const file = new File([blob], `voice-note.${extension}`, { type: body.mimeType });
  const formData = new FormData();
  formData.append("model", "gpt-4o-mini-transcribe");
  formData.append("file", file);

  const openAiResponse = await fetch("https://api.openai.com/v1/audio/transcriptions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
    },
    body: formData,
  });

  const result = await openAiResponse.json();
  if (!openAiResponse.ok) {
    sendJson(response, openAiResponse.status, {
      error: result.error?.message || "Transcription failed.",
    });
    return;
  }

  sendJson(response, 200, { text: result.text || "" });
}

async function summarize(request, response) {
  if (!apiKey) {
    sendJson(response, 500, { error: "Set OPENAI_API_KEY before starting the server." });
    return;
  }

  const body = await readJsonBody(request);
  if (!body.conversation) {
    sendJson(response, 400, { error: "Missing conversation note." });
    return;
  }

  const openAiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_SUMMARY_MODEL || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "You help introverts network after summits. Convert rough meeting notes into concise, useful memory briefs. Be specific, practical, and avoid invented facts. If the note is only a test, setup check, or meta comment about the app, say that clearly instead of pretending it is a real networking conversation. Keep topic labels short and human-readable, with spaces between words.",
        },
        {
          role: "user",
          content: JSON.stringify({
            name: body.name || "",
            company: body.company || "",
            whereMet: body.placeTag || "",
            conversation: body.conversation,
          }),
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "meeting_memory_brief",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              summary: {
                type: "string",
                description: "One concise sentence capturing the useful memory from the conversation. For test notes, state that it is a transcription test note.",
              },
              topics: {
                type: "array",
                items: { type: "string" },
                description: "Three or fewer short topic labels with normal spacing, for example 'Transcription test' instead of 'TranscriptionTest'.",
              },
              personalDetails: {
                type: "array",
                items: { type: "string" },
                description: "Personal or relationship details worth remembering. Use an empty array if none are present.",
              },
              followUp: {
                type: "string",
                description: "A specific next action or message idea. For test notes, suggest recording a real sample conversation and checking transcript accuracy.",
              },
              priority: {
                type: "string",
                enum: ["warm", "soon", "later"],
                description: "Follow-up priority based only on the note.",
              },
              smartTags: {
                type: "array",
                items: { type: "string" },
                description: "Three or fewer useful contact tags, such as Hiring, Climate data, Investor, Founder, Mentor, Product, Partnership, Research.",
              },
              suggestedPlaceTag: {
                type: "string",
                description: "A concise where-met tag inferred from the note. If unclear, return the existing whereMet value or an empty string.",
              },
            },
            required: ["summary", "topics", "personalDetails", "followUp", "priority", "smartTags", "suggestedPlaceTag"],
          },
        },
      },
    }),
  });

  const result = await openAiResponse.json();
  if (!openAiResponse.ok) {
    sendJson(response, openAiResponse.status, {
      error: result.error?.message || "AI summary failed.",
    });
    return;
  }

  try {
    const parsed = JSON.parse(result.choices?.[0]?.message?.content || "{}");
    sendJson(response, 200, parsed);
  } catch {
    sendJson(response, 500, { error: "AI returned an invalid summary payload." });
  }
}

async function followUp(request, response) {
  if (!apiKey) {
    sendJson(response, 500, { error: "Set OPENAI_API_KEY before starting the server." });
    return;
  }

  const body = await readJsonBody(request);
  if (!body.name && !body.conversation && !body.followUp) {
    sendJson(response, 400, { error: "Missing contact context." });
    return;
  }

  const openAiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: process.env.OPENAI_SUMMARY_MODEL || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content:
            "Write concise, warm follow-up messages for summit networking. The message should sound human, specific, and low-pressure. Do not invent facts. Keep it under 70 words. Return JSON only.",
        },
        {
          role: "user",
          content: JSON.stringify({
            name: body.name || "",
            company: body.company || "",
            whereMet: body.placeTag || "",
            conversation: body.conversation || "",
            followUpIdea: body.followUp || "",
            aiSummary: body.aiSummary || null,
          }),
        },
      ],
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "follow_up_message",
          strict: true,
          schema: {
            type: "object",
            additionalProperties: false,
            properties: {
              message: {
                type: "string",
                description: "A ready-to-send LinkedIn or email follow-up message under 70 words.",
              },
            },
            required: ["message"],
          },
        },
      },
    }),
  });

  const result = await openAiResponse.json();
  if (!openAiResponse.ok) {
    sendJson(response, openAiResponse.status, {
      error: result.error?.message || "AI follow-up failed.",
    });
    return;
  }

  try {
    const parsed = JSON.parse(result.choices?.[0]?.message?.content || "{}");
    sendJson(response, 200, parsed);
  } catch {
    sendJson(response, 500, { error: "AI returned an invalid follow-up payload." });
  }
}

function serveStatic(request, response) {
  const urlPath = request.url === "/" ? "/index.html" : decodeURIComponent(request.url.split("?")[0]);
  const filePath = path.resolve(root, `.${urlPath}`);

  if (!filePath.startsWith(root)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      response.writeHead(404);
      response.end("Not found");
      return;
    }

    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-store",
    });
    response.end(content);
  });
}

function readJsonBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 20 * 1024 * 1024) {
        reject(new Error("Audio payload is too large."));
      }
    });
    request.on("end", () => {
      try {
        resolve(JSON.parse(body || "{}"));
      } catch {
        reject(new Error("Invalid JSON payload."));
      }
    });
    request.on("error", reject);
  });
}

function sendJson(response, status, payload) {
  response.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  response.end(JSON.stringify(payload));
}

function mimeToExtension(mimeType) {
  if (mimeType.includes("mp4")) return "mp4";
  if (mimeType.includes("mpeg")) return "mp3";
  if (mimeType.includes("wav")) return "wav";
  if (mimeType.includes("ogg")) return "ogg";
  return "webm";
}
