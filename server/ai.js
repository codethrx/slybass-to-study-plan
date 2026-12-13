// Talks to Google Gemini. The API key only lives here on the server.
import { GoogleGenAI } from '@google/genai';

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
// Google retires old models from time to time. If you get a 404 "model not available"
// error, put a newer model name in GEMINI_MODEL in your .env file.
const MODEL = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';

// The JSON shape every plan uses (the React app knows how to show it)
const PLAN_SHAPE = `{
  "summary": "string",
  "weeks": [
    { "week": 1, "goal": "string",
      "tasks": [ { "topic": "string", "activity": "string", "hours": 2 } ] }
  ],
  "tips": ["string"]
}`;

// Free models are sometimes overloaded (error 503). If one is busy, we try the next.
const MODELS = [...new Set([MODEL, 'gemini-3.1-flash-lite', 'gemini-3.6-flash'])];

// Sends a prompt to Gemini and returns the parsed JSON plan
async function askGemini(prompt) {
  let lastError;
  for (const model of MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: { responseMimeType: 'application/json' }
      });
      const plan = JSON.parse(response.text);
      if (!Array.isArray(plan.weeks)) throw new Error('AI returned an unexpected format');
      return plan;
    } catch (err) {
      lastError = err;
      // 503 = busy, 500 = Google error, 404 = model retired, "fetch failed" = internet hiccup
      // → try the next model. Anything else (wrong API key, quota used up…) won't be fixed by switching.
      const worthRetrying = [500, 503, 404].includes(err.status) || err.message === 'fetch failed';
      if (!worthRetrying) throw err;
      console.warn(`Gemini model ${model} failed (${err.status}), trying the next one…`);
    }
  }
  throw lastError;
}

function courseInfo(curriculum) {
  return `Course: ${curriculum.title} (${curriculum.subject})
Description: ${curriculum.description || '-'}
Topics (one per line, in teaching order):
${curriculum.topics}`;
}

// TEACHER: creates the official plan for a curriculum (standard difficulty)
export function generateStudyPlan(curriculum, { weeks, hoursPerWeek, notes }) {
  return askGemini(`
You are an expert teacher's assistant. Create the official study plan for this course.
It is for an average student with standard difficulty.

${courseInfo(curriculum)}

Number of weeks: ${weeks}
Study hours per week: ${hoursPerWeek}
Notes from the teacher: ${notes || '-'}

Rules:
- Cover every topic, in a sensible learning order.
- Create exactly ${weeks} weeks.
- The total hours of tasks in each week must not exceed ${hoursPerWeek}.
- Include practice and revision, not only reading.

Return ONLY JSON in exactly this shape:
${PLAN_SHAPE}`);
}

// STUDENT: rewrites the teacher's plan to be easier or harder
export function adaptPlan(curriculum, teacherPlan, level) {
  const style =
    level === 'easier'
      ? 'EASIER: start from the fundamentals, use smaller steps, worked examples, guided beginner exercises and extra revision. Use simple language.'
      : 'HARDER: go deeper, use challenging problems, mini-projects and extension ideas, with less hand-holding.';

  return askGemini(`
You are a study coach. A teacher made the study plan below for an average student.
Rewrite it for a student who wants it ${level.toUpperCase()}.

${courseInfo(curriculum)}

Rules:
- Keep exactly ${curriculum.plan_weeks} weeks, with the same topics in the same weeks.
- The total hours of tasks in each week must not exceed ${curriculum.plan_hours}.
- ${style}
- Rewrite the summary, weekly goals, activities and tips to match the new difficulty.

Teacher's plan (JSON):
${JSON.stringify(teacherPlan)}

Return ONLY JSON in exactly this shape:
${PLAN_SHAPE}`);
}
