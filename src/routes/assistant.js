import { Router } from 'express';
import { GoogleGenAI } from '@google/genai';
import { db } from '../config/database.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();
const ai = process.env.GEMINI_API_KEY ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }) : null;

router.post('/', authenticate, async (req, res, next) => {
  try {
    const message = String(req.body.message || '').trim().slice(0, 1200);
    const history = Array.isArray(req.body.history) ? req.body.history.slice(-8).map((item) => ({ role: item.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(item.content || '').slice(0, 800) }] })) : [];
    if (!message) return res.status(400).json({ message: 'Write a question for CaterPro Assistant.' });
    const packages = await db.collection('packages').find({ status: 'published' }).project({ name: 1, description: 1, categoryName: 1, pricePerPerson: 1, minGuests: 1, menuItems: 1 }).limit(100).toArray();
    const catalogue = packages.map((pkg) => ({
      id: String(pkg._id), name: pkg.name, category: pkg.categoryName,
      pricePerPersonBDT: pkg.pricePerPerson, minimumGuests: pkg.minGuests,
      description: pkg.description, menu: (pkg.menuItems || []).map((item) => `${item.name} (${item.category})`),
    }));
    if (!ai) {
      const lower = message.toLowerCase();
      const budget = Number(lower.match(/(?:budget|under|within|tk|৳|bdt)[^\d]{0,24}([\d,]+)/i)?.[1]?.replace(/,/g, ''));
      const guestCount = Number(lower.match(/(\d+)\s*(?:guests|people|persons|attendees)/i)?.[1]);
      const matches = catalogue.filter((item) => (!guestCount || guestCount >= item.minimumGuests) && (!budget || item.pricePerPersonBDT * (guestCount || item.minimumGuests) <= budget));
      return res.json({ reply: matches.length
        ? `I can help you compare these current packages: ${matches.slice(0, 3).map((item) => `${item.name} — ৳${item.pricePerPersonBDT.toLocaleString('en-BD')} per person (minimum ${item.minimumGuests} guests)`).join('; ')}. Share your event date and food preferences to narrow it down. This basic catalogue matcher is active until a Gemini key is configured.`
        : 'I could not find a published package that matches those requirements in the current catalogue. Try adjusting the guest count or budget, or browse all packages to see the available options.', suggestions: matches.slice(0, 3).map((x) => ({ id: x.id, name: x.name, pricePerPerson: x.pricePerPersonBDT })) });
    }
    const prompt = `You are CaterPro Assistant, a helpful catering planner for Bangladesh. Answer in a concise, warm, practical tone. Use only the package catalogue below for specific package names, menu contents, minimum guests and prices. Never invent availability, discounts, prices or menu items. Price is BDT per person; estimated total = price × guest count. If no current package fits, say so honestly and suggest browsing or adjusting requirements. You may explain the platform workflow: request booking, manager confirms, service is delivered, then the customer pays the full amount. Do not promise booking acceptance.\n\nCURRENT PUBLISHED CATALOGUE (source of truth):\n${JSON.stringify(catalogue)}\n\nCustomer conversation:\n${history.map((item) => `${item.role}: ${item.parts[0].text}`).join('\n')}\nuser: ${message}`;
    const response = await ai.models.generateContent({ model: process.env.GEMINI_MODEL || 'gemini-2.5-flash', contents: prompt });
    const reply = response.text?.trim() || 'I could not generate a response right now. Please try again.';
    const mentioned = catalogue.filter((item) => reply.toLowerCase().includes(item.name.toLowerCase())).map((item) => ({ id: item.id, name: item.name, pricePerPerson: item.pricePerPersonBDT }));
    res.json({ reply, suggestions: mentioned.slice(0, 4) });
  } catch (error) { next(error); }
});

export default router;
