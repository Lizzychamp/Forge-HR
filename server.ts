import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function getGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function formatGeminiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('400')) {
    return {
      status: 400,
      message:
        'Gemini API key appears invalid. Please verify GEMINI_API_KEY in the Settings > Secrets panel.',
    };
  }
  if (raw.includes('PERMISSION_DENIED') || raw.includes('403')) {
    return {
      status: 403,
      message:
        'Gemini API access was denied. Please check your API key permissions in the Settings > Secrets panel.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API rate limit or quota reached. Please retry shortly or check quota in Settings > Secrets.',
    };
  }
  return {
    status: 502,
    message: `Unable to generate AI analysis right now: ${raw}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Executive Dashboard AI Summary endpoint
  app.post('/api/insights/executive', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI executive insights.',
        });
        return;
      }

      const payload = req.body;
      if (!payload || typeof payload !== 'object') {
        res.status(400).json({ error: 'Invalid request payload.' });
        return;
      }

      const prompt = `Analyze the following real workforce analytics snapshot for Forge Oil and Gas (headquartered in Calgary, Alberta, Canada) as of ${payload.referenceDate}.
Return a concise, executive-ready JSON summary grounded strictly in the provided figures.

Context & Active Filters:
${JSON.stringify(payload.filters)}

Key Metrics:
- Active Employees (Current Filtered): ${payload.activeEmployees}
- Recent Exits (Last Month): ${payload.recentExits}
- Eligible Historical Cohort Size: ${payload.historicalCohortSize}
- Historical 90-Day Attrition Rate: ${(payload.historicalAttritionRate * 100).toFixed(1)}%
- Current Average Job Satisfaction (1-5): ${Number(payload.avgSatisfaction).toFixed(2)}
- Current Average Monthly Overtime (hours): ${Number(payload.avgOvertime).toFixed(1)}
- Model-Expected 90-Day Departures: ${Number(payload.expectedDepartures90).toFixed(1)} (95% range: ${Number(payload.ciLow90).toFixed(1)}–${Number(payload.ciHigh90).toFixed(1)})
- Estimated 90-Day Replacement Cost Exposure: $${Math.round(payload.expectedCostCAD90).toLocaleString('en-CA')} CAD

Highest Historical Attrition Departments:
${JSON.stringify(payload.topDepartments)}

Strongest Statistical Associations with Historical 90-Day Attrition (Pearson r):
${JSON.stringify(payload.topCorrelations)}

Requirements:
1. Reference the exact numbers provided above. Never invent statistics.
2. Explicitly distinguish statistical association from proven causation.
3. Recommend practical, supportive, non-punitive workforce retention improvements tailored to an Alberta oil and gas employer (field & office operations).
4. Keep prose crisp and scannable for executives.`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are a senior workforce analytics advisor for Forge Oil and Gas in Calgary, Alberta. Write concise, accurate, evidence-based executive briefings. Always distinguish association from causation and focus exclusively on supportive workforce improvements.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              headline: {
                type: Type.STRING,
                description: 'One-sentence executive headline summarizing the current workforce risk outlook.',
              },
              keyFindings: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 4 concise bullet points citing the exact dataset figures and departmental patterns.',
              },
              recommendations: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 4 practical, supportive retention initiatives for management.',
              },
              methodologyNote: {
                type: Type.STRING,
                description:
                  'A 1-2 sentence caveat distinguishing correlation/association from causation and noting synthetic demonstration data.',
              },
            },
            required: ['headline', 'keyFindings', 'recommendations', 'methodologyNote'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text);
      res.json(parsed);
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // Employee Attrition Simulator Plain-Language Explanation endpoint
  app.post('/api/insights/simulator', async (req, res) => {
    try {
      const ai = getGeminiClient();
      if (!ai) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI scenario explanations.',
        });
        return;
      }

      const payload = req.body;
      if (!payload || typeof payload !== 'object' || !payload.profile || !payload.prediction) {
        res.status(400).json({ error: 'Profile and prediction payload are required.' });
        return;
      }

      const prompt = `Explain the following hypothetical employee attrition simulation result for Forge Oil and Gas (Calgary, Alberta) in clear, plain business language.

Hypothetical Profile:
${JSON.stringify(payload.profile)}

Trained Model Output (Consistent Cumulative Probabilities):
- 30-Day Resignation Probability: ${payload.prediction.p30 !== null ? (payload.prediction.p30 * 100).toFixed(1) + '%' : 'Not supported'}
- 60-Day Resignation Probability: ${payload.prediction.p60 !== null ? (payload.prediction.p60 * 100).toFixed(1) + '%' : 'Not supported'}
- 90-Day Resignation Probability: ${(payload.prediction.p90 * 100).toFixed(1)}%
- 90-Day Probability of Remaining Employed: ${(payload.prediction.stayProbability90 * 100).toFixed(1)}%
- Estimated Retention Outlook: ${payload.prediction.outlookTier} Risk
- Most Likely Resignation Window: ${payload.prediction.mostLikelyWindow.label} (${payload.prediction.mostLikelyWindow.note})
- Estimated Replacement Cost if Departing: $${Math.round(payload.prediction.estimatedReplacementCostCAD).toLocaleString('en-CA')} CAD

Top Model Feature Contributions (Log-Odds Push):
${JSON.stringify(payload.prediction.contributions.slice(0, 6))}

Requirements:
1. Explain why the model estimated this probability in plain language without jargon.
2. Highlight both risk-elevating workplace pressures and protective retention factors.
3. Recommend 3 supportive, constructive workplace actions management could explore for similar roles.
4. Emphasize that this simulation applies strictly to a hypothetical profile for educational planning—not predicting an exact date, ranking named employees, or making adverse employment decisions.`;

      const response = await ai.models.generateContent({
        model: GEMINI_MODEL,
        contents: prompt,
        config: {
          systemInstruction:
            'You are an ethical HR analytics advisor explaining hypothetical scenario simulations in plain business language. Never recommend punitive actions or ranking individuals. Never invent exact resignation dates.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: '2-3 sentence plain-language explanation of the simulated retention outlook.',
              },
              primaryDrivers: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2-3 clear sentences explaining the main workplace drivers pushing risk up or down.',
              },
              supportiveActions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 constructive, supportive retention ideas for similar workforce scenarios.',
              },
              ethicalDisclaimer: {
                type: Type.STRING,
                description:
                  'One clear sentence stating this is a hypothetical model estimate for supportive planning only.',
              },
            },
            required: ['summary', 'primaryDrivers', 'supportiveActions', 'ethicalDisclaimer'],
          },
        },
      });

      const text = (response.text ?? '{}').trim();
      const parsed = JSON.parse(text);
      res.json(parsed);
    } catch (err) {
      const mapped = formatGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Forge Workforce Intelligence server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
