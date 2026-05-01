import express from "express";
import fetch from "node-fetch";
import OpenAI from "openai";

const app = express();
app.use(express.json());
app.use(express.static("public"));

const client = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

app.get("/health", (req, res) => res.send("OK"));

app.post("/analyze", async (req, res) => {
  try {
    const { ticker } = req.body;

    const r = await fetch(`https://api.twelvedata.com/time_series?symbol=${ticker}&interval=1day&outputsize=100&apikey=${process.env.MARKET_API_KEY}`);
    const d = await r.json();

    if (!d.values) return res.json({ error: "Bad ticker/API limit" });

    const prices = d.values.map(v => parseFloat(v.close)).reverse();
    const current = prices.at(-1);

    const sma = (arr, n) => arr.slice(-n).reduce((a,b)=>a+b,0)/n;
    const SMA20 = sma(prices, 20);
    const SMA50 = sma(prices, 50);

    let gains=0, losses=0;
    for (let i=prices.length-14;i<prices.length-1;i++){
      let diff=prices[i+1]-prices[i];
      if(diff>=0) gains+=diff; else losses-=diff;
    }
    const RSI = 100-(100/(1+(gains/(losses||1))));

    const prompt = `
Stock ${ticker}
Price ${current}
SMA20 ${SMA20}
SMA50 ${SMA50}
RSI ${RSI}

Return ONLY JSON:
{
 decision:"BUY/SELL/HOLD",
 confidence:0-100,
 reasoning:"",
 entry:number,
 stopLoss:number,
 takeProfit:number
}`;

    const ai = await client.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [{ role:"user", content: prompt }]
    });

    let out;
    try {
      out = JSON.parse(ai.choices[0].message.content);
    } catch {
      return res.json({ error:"AI parse failed" });
    }

    res.json({ ...out, price: current });

  } catch {
    res.json({ error:"Server error" });
  }
});

app.listen(process.env.PORT || 3000);
