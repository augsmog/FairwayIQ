/**
 * AI Caddy Chat Proxy — POST /api/chat
 * PRD Section 4.
 *
 * Receives context + player question, assembles system prompt,
 * calls Claude Haiku, streams response back.
 */

import { Router } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { buildSystemPrompt } from './build-system-prompt.js';
import type { FairwayContext } from '@shared-types/context';
import type { Club } from '@shared-types/player';

const router = Router();

const anthropic = new Anthropic();

interface ChatRequest {
  context: FairwayContext;
  playerBag: Club[];
  message: string;
  conversationHistory: Array<{ role: 'user' | 'assistant'; content: string }>;
}

router.post('/', async (req, res) => {
  try {
    const { context, playerBag, message, conversationHistory } = req.body as ChatRequest;

    if (!context || !message) {
      res.status(400).json({ error: 'Missing context or message' });
      return;
    }

    const systemPrompt = buildSystemPrompt(context, playerBag ?? []);

    // Build message history + new message
    const messages: Anthropic.MessageParam[] = [
      ...(conversationHistory ?? []).map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: m.content,
      })),
      { role: 'user', content: message },
    ];

    // Stream response from Claude Haiku
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    const stream = await anthropic.messages.stream({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 500,
      system: systemPrompt,
      messages,
    });

    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    const finalMessage = await stream.finalMessage();
    res.write(
      `data: ${JSON.stringify({ done: true, usage: finalMessage.usage })}\n\n`,
    );
    res.end();
  } catch (error) {
    console.error('AI chat error:', error);
    if (!res.headersSent) {
      res.status(500).json({ error: 'AI caddy is unavailable. Try again shortly.' });
    } else {
      res.write(`data: ${JSON.stringify({ error: 'Stream interrupted' })}\n\n`);
      res.end();
    }
  }
});

export default router;
