import { Router } from "express";
import rateLimit from "express-rate-limit";
import { GoogleGenAI } from "@google/genai";
import { db } from "../config/database.js";
import { authenticate } from "../middleware/auth.js";

const router = Router();
const assistantLimiter = rateLimit({
  windowMs: 60_000,
  limit: 20,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: {
    message: "Too many assistant requests. Please wait a minute and try again.",
  },
});

let cachedKey = "";
let cachedClient = null;
const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

function getAI() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) return null;
  if (!cachedClient || cachedKey !== apiKey) {
    cachedKey = apiKey;
    cachedClient = new GoogleGenAI({ apiKey });
  }
  return cachedClient;
}

function extractGuestCount(message) {
  const explicit = message.match(
    /(?:about|around|for)?\s*(\d{1,6})\s*(?:guests?|people|persons|attendees?|pax)\b/i,
  );
  if (explicit) return Number(explicit[1]);
  const bare = message.match(/\b(?:for|guest(?:s)?|people)\s+(\d{1,6})\b/i);
  return bare ? Number(bare[1]) : null;
}

function extractBudget(message) {
  const match = message.match(
    /(?:under|below|within|budget(?: of)?|max(?:imum)?|up to|৳|tk|bdt)\s*(?:is\s*)?(?:৳|tk|bdt)?\s*([\d,]+(?:\.\d+)?)\b/i,
  );
  return match ? Number(match[1].replace(/,/g, "")) : null;
}

function detectIntent(message) {
  const lower = message.toLowerCase();
  if (/\b(wedding|marriage|bride|groom|reception)\b/.test(lower))
    return "wedding";
  if (
    /\b(corporate|office|business|meeting|conference|seminar|boardroom)\b/.test(
      lower,
    )
  )
    return "corporate";
  if (/\b(birthday|party|celebration)\b/.test(lower)) return "birthday";
  if (/\b(outdoor|garden|riverside|picnic|lawn)\b/.test(lower))
    return "outdoor";
  if (/\b(family|family dinner|reunion|homecoming|anniversary)\b/.test(lower))
    return "family";
  return "general";
}

function intentText(item) {
  return `${item.name} ${item.category} ${item.description} ${item.menu.map((dish) => dish).join(" ")}`.toLowerCase();
}

function rankFallbackCatalog(message, catalogue) {
  const intent = detectIntent(message);
  const guestCount = extractGuestCount(message);
  const budget = extractBudget(message);

  const intentTerms = {
    wedding: [
      "wedding",
      "reception",
      "bride",
      "marriage",
      "rezala",
      "bir yani",
      "biriyani",
    ],
    corporate: [
      "corporate",
      "boardroom",
      "meeting",
      "office",
      "sandwich",
      "business",
    ],
    birthday: ["birthday", "little moments", "cupcake", "party"],
    outdoor: ["outdoor", "riverside", "garden", "picnic", "lawn", "bbq"],
    family: [
      "family",
      "homecoming",
      "reunion",
      "roast",
      "khichuri",
      "garden",
      "comfort",
    ],
    general: [],
  };

  const ranked = catalogue
    .map((item) => {
      const text = intentText(item);
      let score = 0;
      for (const term of intentTerms[intent] || []) {
        if (text.includes(term)) score += term.length > 7 ? 4 : 2;
      }
      if (item.category?.toLowerCase().includes(intent)) score += 5;
      const intentRelevant = intent === "general" || score > 0;

      const meetsGuests = !guestCount || guestCount >= item.minimumGuests;
      const estimatedTotal = guestCount
        ? item.pricePerPersonBDT * guestCount
        : null;
      const meetsBudget =
        !budget ||
        (!guestCount
          ? item.pricePerPersonBDT <= budget
          : estimatedTotal <= budget);

      if (meetsGuests) score += 3;
      if (meetsBudget) score += 2;

      return {
        item,
        score,
        intentRelevant,
        meetsGuests,
        meetsBudget,
        estimatedTotal,
      };
    })
    .sort((a, b) => {
      if (a.meetsGuests !== b.meetsGuests) return a.meetsGuests ? -1 : 1;
      if (a.meetsBudget !== b.meetsBudget) return a.meetsBudget ? -1 : 1;
      return b.score - a.score;
    });

  return { intent, guestCount, budget, ranked };
}

function formatFallbackResponse(message, catalogue) {
  const { intent, guestCount, budget, ranked } = rankFallbackCatalog(
    message,
    catalogue,
  );
  const suitable = ranked.filter(
    (entry) => entry.intentRelevant && entry.meetsGuests && entry.meetsBudget,
  );
  const alternatives = ranked
    .filter(
      (entry) =>
        entry.intentRelevant && (!entry.meetsGuests || !entry.meetsBudget),
    )
    .slice(0, 3);

  if (
    !guestCount &&
    ["wedding", "corporate", "birthday", "outdoor", "family"].includes(intent)
  ) {
    const first = suitable[0]?.item;
    let reply = `How many guests are you planning for? Guest count helps me confirm the minimum guest requirement and calculate the estimated total.`;
    if (first) {
      reply += ` A live option worth considering is ${first.name} at ৳${first.pricePerPersonBDT.toLocaleString("en-BD")} per person (minimum ${first.minimumGuests} guests).`;
    }
    return {
      reply,
      suggestions: first
        ? [
            {
              id: first.id,
              name: first.name,
              pricePerPerson: first.pricePerPersonBDT,
            },
          ]
        : [],
      fallback: true,
    };
  }

  if (!suitable.length) {
    let reply = "I could not find a suitable published package that meets";
    reply += guestCount ? ` ${guestCount} guests` : " the stated requirements";
    reply += budget
      ? ` within a ${guestCount ? "total" : "per-person"} budget of ৳${budget.toLocaleString("en-BD")}`
      : "";
    reply += ".";
    if (alternatives.length) {
      reply += ` Closest alternatives: ${alternatives
        .map((entry) => {
          const reasons = [];
          if (!entry.meetsGuests)
            reasons.push(`minimum ${entry.item.minimumGuests} guests`);
          if (!entry.meetsBudget) reasons.push("above the stated budget");
          return `${entry.item.name} (requires ${reasons.join(" and ")})`;
        })
        .join("; ")}.`;
    }
    return { reply, suggestions: [], fallback: true };
  }

  let reply = "Here are suitable live catalogue matches";
  if (intent !== "general")
    reply += ` for ${intent === "corporate" ? "a corporate event" : `a ${intent} event`}`;
  reply += ": ";
  reply += suitable
    .slice(0, 3)
    .map((entry) => {
      const total = entry.estimatedTotal
        ? `; estimated total ৳${entry.estimatedTotal.toLocaleString("en-BD")}`
        : "";
      return `${entry.item.name} — ৳${entry.item.pricePerPersonBDT.toLocaleString("en-BD")} per person (minimum ${entry.item.minimumGuests} guests${total})`;
    })
    .join("; ");
  reply += ".";

  if (alternatives.length) {
    reply += ` Alternatives outside the requirements: ${alternatives
      .map((entry) => {
        const reasons = [];
        if (!entry.meetsGuests)
          reasons.push(`minimum ${entry.item.minimumGuests} guests`);
        if (!entry.meetsBudget) reasons.push("above the stated budget");
        return `${entry.item.name} (${reasons.join(", ")})`;
      })
      .join("; ")}.`;
  }

  return {
    reply,
    suggestions: suitable.slice(0, 3).map((entry) => ({
      id: entry.item.id,
      name: entry.item.name,
      pricePerPerson: entry.item.pricePerPersonBDT,
    })),
    fallback: true,
  };
}

router.post("/", authenticate, assistantLimiter, async (req, res, next) => {
  try {
    const message = String(req.body.message || "")
      .trim()
      .slice(0, 1200);
    const history = Array.isArray(req.body.history)
      ? req.body.history.slice(-8).map((item) => ({
          role: item.role === "assistant" ? "model" : "user",
          parts: [{ text: String(item.content || "").slice(0, 800) }],
        }))
      : [];
    if (!message)
      return res
        .status(400)
        .json({ message: "Write a question for CaterPro Assistant." });
    const packages = await db
      .collection("packages")
      .find({ status: "published" })
      .project({
        name: 1,
        description: 1,
        categoryName: 1,
        pricePerPerson: 1,
        minGuests: 1,
        menuItems: 1,
      })
      .limit(100)
      .toArray();
    const catalogue = packages.map((pkg) => ({
      id: String(pkg._id),
      name: pkg.name,
      category: pkg.categoryName,
      pricePerPersonBDT: pkg.pricePerPerson,
      minimumGuests: pkg.minGuests,
      description: pkg.description,
      menu: (pkg.menuItems || []).map(
        (item) => `${item.name} (${item.category})`,
      ),
    }));

    const ai = getAI();
    if (!ai) {
      return res.json(formatFallbackResponse(message, catalogue));
    }

    const prompt = `You are CaterPro Assistant, a helpful catering planner for Bangladesh. Answer in a concise, warm, practical tone. Use only the package catalogue below for specific package names, menu contents, minimum guests and prices. Never invent availability, discounts, prices or menu items. Price is BDT per person; estimated total = price × guest count.\n\nRecommendation rules:\n1. Identify the user's event intent (family, wedding, corporate, birthday, outdoor, or general).\n2. Do not recommend a package whose name, category, description or menu is irrelevant to that intent.\n3. If a guest count is provided, only present packages whose minimum guest requirement is met and separately label alternatives that do not meet it.\n4. If a budget is provided, calculate whether the guest-count total or per-person price fits, and distinguish matches from alternatives.\n5. If guest count is unknown and it materially affects the recommendation, ask one natural follow-up question instead of presenting a personalized list.\n6. If no suitable package exists, say so clearly and only show genuinely relevant alternatives with a reason.\n\nCURRENT PUBLISHED CATALOGUE (source of truth):\n${JSON.stringify(catalogue)}\n\nCustomer conversation:\n${history.map((item) => `${item.role}: ${item.parts[0].text}`).join("\n")}\nuser: ${message}`;
    let response;
    try {
      const configuredModel = (process.env.GEMINI_MODEL || "").trim();
      const model =
        configuredModel && configuredModel !== "gemini-2.5-flash"
          ? configuredModel
          : DEFAULT_GEMINI_MODEL;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 20_000);
      try {
        response = await ai.models.generateContent({
          model,
          contents: prompt,
          abortSignal: controller.signal,
          config: { maxOutputTokens: 500, httpOptions: { timeout: 20_000 } },
        });
      } finally {
        clearTimeout(timeout);
      }
    } catch (aiError) {
      console.error(
        "Gemini API error:",
        aiError?.status || aiError?.code || aiError?.message,
      );
      return res.json(formatFallbackResponse(message, catalogue));
    }
    const reply =
      response.text?.trim() ||
      "I could not generate a response right now. Please try again.";
    const mentioned = catalogue
      .filter((item) => reply.toLowerCase().includes(item.name.toLowerCase()))
      .map((item) => ({
        id: item.id,
        name: item.name,
        pricePerPerson: item.pricePerPersonBDT,
      }));
    res.json({ reply, suggestions: mentioned.slice(0, 4) });
  } catch (error) {
    next(error);
  }
});

export default router;
