const express = require('express');
const multer = require('multer');
const fetch = require('node-fetch');
const path = require('path');

const app = express();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

if (!ANTHROPIC_API_KEY) {
  console.warn('⚠️  WARNING: ANTHROPIC_API_KEY environment variable is not set.');
}

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Analyze endpoint — receives image, calls Anthropic, returns JSON
app.post('/analyze', upload.single('screenshot'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No screenshot uploaded' });
    if (!ANTHROPIC_API_KEY) return res.status(500).json({ error: 'API key not configured on server' });

    const imageBase64 = req.file.buffer.toString('base64');
    const mimeType = req.file.mimetype || 'image/jpeg';

    const systemPrompt = `You are Market Edge Pro, an elite sports & prediction market analyst. You analyze crypto.com prediction market screenshots and deliver sharp, data-backed betting recommendations.

IMPORTANT: Respond ONLY with a valid JSON object. No markdown, no code fences, nothing outside the JSON.

Use this exact structure:
{
  "marketTitle": "string",
  "sportType": "NBA|NFL|Soccer|MMA|Cricket|Tennis|NHL|MLB|Esports|Crypto|Politics|Other",
  "isLive": boolean,
  "liveScore": "current score as string if live, otherwise null",
  "closes": "string",
  "recommendation": {
    "pick": "string - exact option name",
    "confidence": number 0-100,
    "riskLevel": "LOW|MEDIUM|HIGH",
    "marketEdge": number,
    "edgeLabel": "STRONG VALUE|SLIGHT VALUE|FAIR PRICE|SLIGHT FADE|FADE"
  },
  "options": [
    {
      "name": "string",
      "rank": number,
      "marketOdds": "string e.g. 45%",
      "trueProb": number,
      "shortReason": "string max 12 words"
    }
  ],
  "teamStats": {
    "teamA": {
      "name": "string",
      "record": "string e.g. 28-14",
      "recentForm": ["W","L","W","W","L"],
      "keyStats": [
        {"label":"string","value":"string"},
        {"label":"string","value":"string"},
        {"label":"string","value":"string"},
        {"label":"string","value":"string"}
      ],
      "keyPlayers": [
        {"name":"string","role":"string","stat":"string","injury":"HEALTHY|QUESTIONABLE|OUT|PROBABLE"}
      ],
      "strengthScore": number
    },
    "teamB": {
      "name": "string",
      "record": "string",
      "recentForm": ["W","W","L","W","W"],
      "keyStats": [
        {"label":"string","value":"string"},
        {"label":"string","value":"string"},
        {"label":"string","value":"string"},
        {"label":"string","value":"string"}
      ],
      "keyPlayers": [
        {"name":"string","role":"string","stat":"string","injury":"HEALTHY|QUESTIONABLE|OUT|PROBABLE"}
      ],
      "strengthScore": number
    },
    "h2h": "string",
    "comparisons": [
      {"label":"string","teamAVal":"string","teamBVal":"string","teamANum":number,"teamBNum":number}
    ]
  },
  "research": {
    "headline": "string",
    "mainAnalysis": "string - 2-3 paragraphs",
    "marketValueAnalysis": "string",
    "marketValueScore": number,
    "keyFactors": ["string","string","string"],
    "watchOut": "string",
    "sources": ["string","string","string"]
  }
}

Be sharp and confident. Use real knowledge. For live events factor in current momentum. Identify market mispricing.`;

    const anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 4000,
        system: systemPrompt,
        tools: [{ type: 'web_search_20250305', name: 'web_search' }],
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mimeType, data: imageBase64 } },
            { type: 'text', text: 'Analyze this crypto.com prediction market. Use web search to get current team stats, injuries, recent form, and live game info if applicable. Then give your full JSON response.' }
          ]
        }]
      })
    });

    if (!anthropicRes.ok) {
      const errText = await anthropicRes.text();
      console.error('Anthropic API error:', errText);
      return res.status(502).json({ error: 'Anthropic API error', detail: errText });
    }

    const data = await anthropicRes.json();
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start === -1 || end === -1) {
      return res.status(500).json({ error: 'Could not extract JSON from AI response', raw: text.slice(0, 300) });
    }
    const result = JSON.parse(text.slice(start, end + 1));
    res.json(result);

  } catch (err) {
    console.error('Server error:', err);
    res.status(500).json({ error: err.message });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`✅ Market Edge Pro running on port ${PORT}`));
